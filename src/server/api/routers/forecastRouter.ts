import { createHash } from "crypto";
import { zValidator } from "@hono/zod-validator";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { DateTime } from "luxon";
import { z } from "zod";
import { redis } from "@/server/api/cache/cache";
import db from "@/server/db";
import { walletDigest } from "@/server/db/digest";
import { recurring } from "@/server/db/recurring";
import { transactions } from "@/server/db/transaction";
import { transfers } from "@/server/db/transfer";
import { user as users } from "@/server/db/user";
import { wishlist } from "@/server/db/wishlist";
import { wallets } from "@/server/db/wallet";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { getBalancesToday, getTimeZone } from "../services/digest";
import { dailyExpected, detectRepeats, enoughHistory, everydayAll, nextPayday, replay, REPLAY_VERSION, scheduledEvents, simulate, type Event, type PastExpense, type Replay, type Rule } from "../services/forecast";
import { getConverter } from "../services/rates";
import { confirmedAmounts } from "../services/recurring";
import { localTime } from "../services/timezone";

const forecastRouter = new Hono<AuthVariables>();

const PAST_DAYS = 45;
// Replays start up to about a year back, each needing up to a year of history before it
const REPLAY_HISTORY_DAYS = 30 + 14 * 24 + 372;

const REPLAY_CACHE_SECONDS = 2 * 24 * 60 * 60;

/**
 * The replay is the slow part and only changes with the data it reads, so it is kept under a hash of exactly that.
 * Any new transaction, rule or balance gives a new key; a missing cache just means computing it.
 */
async function cachedReplay(userId: string, inputs: unknown, compute: () => Map<string, Replay>) {
  const key = `forecast:replay:${REPLAY_VERSION}:${userId}:${createHash("sha1").update(JSON.stringify(inputs)).digest("hex")}`;
  try {
    const hit = await (await redis()).get(key);
    if (hit) return new Map(JSON.parse(hit) as [string, Replay][]);
  } catch { /* without the cache it is only slower */ }
  const result = compute();
  try {
    await (await redis()).setEx(key, REPLAY_CACHE_SECONDS, JSON.stringify([...result]));
  } catch { /* as above */ }
  return result;
}

const whatIf = z.object({
  walletId: z.string(),
  date: z.string().date(),
  /** Negative is spending, in the wallet's currency */
  amount: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
  label: z.string().max(100),
});

// A POST only so the what-if list can be sent; nothing is saved
forecastRouter.post("/", authenticated, zValidator("json", z.object({
  months: z.union([z.literal(1), z.literal(3), z.literal(6)]).default(3),
  whatIf: z.array(whatIf).max(20).default([]),
})), async (c) => {
  const { user } = await getUserData(c);
  const input = c.req.valid("json");
  const currency = user.currency ?? "USD";
  const zone = await getTimeZone(user.id);
  const now = DateTime.now().setZone(zone);
  const today = now.toISODate()!;
  const end = now.plus({ months: input.months }).toISODate()!;
  const horizon = Math.round(DateTime.fromISO(end).diff(DateTime.fromISO(today), "days").days);

  const localDay = sql<string>`to_char(${localTime(transactions.transaction_date, zone)}, 'YYYY-MM-DD')`;
  const [owned, balances, rules, entries, starts, digests, [profile], convert, priced] = await Promise.all([
    db.select().from(wallets).where(and(eq(wallets.userId, user.id), isNull(wallets.archivedAt))),
    getBalancesToday(user.id),
    db.select().from(recurring).where(eq(recurring.userId, user.id)),
    db.select({
      walletId: transactions.walletId,
      categoryId: transactions.categoryId,
      type: transactions.type,
      date: localDay,
      amount: transactions.amount,
      description: transactions.description,
      recurringId: transactions.recurringId,
      toWalletId: transfers.toWalletId,
      received: transfers.amountReceived,
    })
      .from(transactions)
      .leftJoin(transfers, eq(transfers.transactionId, transactions.id))
      .where(and(
        eq(transactions.userId, user.id),
        inArray(transactions.type, ["income", "expense", "transfer", "adjustment"]),
        gte(transactions.transaction_date, now.minus({ days: REPLAY_HISTORY_DAYS }).toJSDate()),
      )),
    db.select({ walletId: walletDigest.walletId, day: sql<string>`to_char(min(${walletDigest.day}), 'YYYY-MM-DD')` }).from(walletDigest)
      .where(and(eq(walletDigest.userId, user.id), sql`${walletDigest.count} <> 0`, sql`${walletDigest.day} <= ${today}::date`))
      .groupBy(walletDigest.walletId),
    db.select({
      walletId: walletDigest.walletId,
      day: sql<string>`to_char(${walletDigest.day}, 'YYYY-MM-DD')`,
      net: sql<string>`${walletDigest.income} - ${walletDigest.expense} + ${walletDigest.adjustment} + ${walletDigest.transferIn} - ${walletDigest.transferOut}`,
    }).from(walletDigest).where(and(eq(walletDigest.userId, user.id), gte(walletDigest.day, now.minus({ days: REPLAY_HISTORY_DAYS }).toJSDate()))),
    db.select({ payday: users.payday }).from(users).where(eq(users.id, user.id)),
    getConverter(currency),
    db.selectDistinct({ currency: wishlist.currency }).from(wishlist).where(eq(wishlist.userId, user.id)),
  ]);

  const byId = new Map(owned.map((w) => [w.id, w]));
  const past = entries.filter((e) => e.date <= today);
  const dated = entries.filter((e) => e.date > today && e.date <= end).flatMap((e): Event[] => {
    const amount = Number(e.amount);
    const base = { date: e.date, label: e.description || e.type || "" };
    if (e.type === "income" || e.type === "expense") return [{ ...base, walletId: e.walletId, amount: e.type === "income" ? amount : -amount, kind: e.type }];
    if (e.type === "adjustment") return [{ ...base, walletId: e.walletId, amount, kind: "transfer" }];
    const sent: Event = { ...base, walletId: e.walletId, amount: -amount, kind: "transfer" };
    return e.toWalletId ? [sent, { ...base, walletId: e.toWalletId, amount: Number(e.received), kind: "transfer" }] : [sent];
  }).filter((e) => byId.has(e.walletId));
  const recent = await confirmedAmounts(user.id, rules.filter((r) => r.variable).map((r) => r.id));
  const active: Rule[] = await Promise.all(rules.filter((r) => byId.has(r.walletId)).map(async (r) => {
    const history = recent.get(r.id);
    const amount = Number(r.amount);
    let received = amount;
    const from = byId.get(r.walletId)!;
    const to = r.toWalletId ? byId.get(r.toWalletId) : undefined;
    if (to && to.currency !== from.currency) received = (await getConverter(to.currency))(amount, from.currency);
    return { ...r, amount, received, history, createdOn: DateTime.fromJSDate(r.createdAt).setZone(zone).toISODate()! };
  }));

  // Each wallet is judged by its own history, so a new wallet in an old account isn't padded with empty months
  const firstDays = new Map(starts.filter((s) => byId.has(s.walletId)).map((s) => [s.walletId, s.day]));
  const daysSince = (first: string) => Math.round(DateTime.fromISO(today).diff(DateTime.fromISO(first), "days").days);
  const firstDay = [...firstDays.values()].sort()[0];
  const historyDays = firstDay ? daysSince(firstDay) : 0;
  const walletHistory = new Map([...firstDays].map(([id, first]) => [id, daysSince(first)]));

  // A wallet's first correction, on its first day, is its opening balance rather than money that moved
  const openings = new Map<string, string>();
  for (const p of past) if (p.type === "adjustment" && !(openings.get(p.walletId)! <= p.date)) openings.set(p.walletId, p.date);
  const isOpening = (walletId: string, date: string) => {
    const first = firstDays.get(walletId);
    return openings.get(walletId) === date && !!first && Math.abs(daysSince(first) - daysSince(date)) <= 1;
  };

  // Money out is positive; a transfer is out of one wallet and into the other
  const movements = past.flatMap((p): PastExpense[] => {
    const base = { walletId: p.walletId, categoryId: p.categoryId, date: p.date, recurring: p.recurringId !== null, description: p.description };
    const amount = Number(p.amount);
    if (p.type === "expense") return [{ ...base, amount, flow: "expense" }];
    if (p.type === "income") return [{ ...base, amount: -amount, flow: "income" }];
    if (p.type === "adjustment") return isOpening(p.walletId, p.date) ? [] : [{ ...base, amount: -amount, flow: "adjustment" }];
    const out: PastExpense = { ...base, amount, flow: "transferOut", counterpart: p.toWalletId };
    return p.toWalletId ? [out, { ...base, walletId: p.toWalletId, amount: -Number(p.received), flow: "transferIn", counterpart: p.walletId }] : [out];
  });
  // Bills that keep coming back without being set up are scheduled like the ones that were
  const known = [...active, ...detectRepeats(movements, active, today)];
  const routine = everydayAll(movements, known, today, walletHistory);

  const walletInput = owned.map((w) => {
    let toMain: number | undefined;
    try { toMain = convert(1, w.currency); } catch { /* no rate for it */ }
    return { id: w.id, balance: Number(balances.get(w.id) ?? 0), isSaving: !!w.isSavingAccount, goal: Number(w.savingAccountGoal ?? 0), toMain };
  });
  const scheduled = [...scheduledEvents(known, today, end, movements), ...dated].sort((a, b) => a.date.localeCompare(b.date));
  const extra: Event[] = input.whatIf.filter((e) => byId.has(e.walletId) && e.date > today && e.date <= end).map((e) => ({ ...e, kind: "whatif" }));
  // Replay first: how wrong past predictions were decides how wide each wallet's range is
  const round = (value: number) => Math.round(value * 100) / 100;
  const pastStart = now.minus({ days: PAST_DAYS }).toISODate()!;
  const replayStart = now.minus({ days: REPLAY_HISTORY_DAYS }).toISODate()!;
  const actuals = new Map(owned.map((wallet) => {
    // Actual balances, walked back from today's
    let balance = Number(balances.get(wallet.id) ?? 0);
    const byDay = new Map<string, number>();
    const net = new Map(digests.filter((d) => d.walletId === wallet.id).map((d) => [d.day, Number(d.net)]));
    for (let date = DateTime.fromISO(today); date.toISODate()! >= replayStart; date = date.minus({ days: 1 })) {
      byDay.set(date.toISODate()!, round(balance));
      balance -= net.get(date.toISODate()!) ?? 0;
    }
    return [wallet.id, byDay];
  }));
  const replayed = await cachedReplay(user.id, { today, active, movements, firstDays: [...firstDays], actuals: [...actuals].map(([id, days]) => [id, [...days]]) },
    () => replay((walletId, date) => actuals.get(walletId)!.get(date) ?? 0, active, movements, today, firstDays));
  const none: Replay = { line: [], checkpoints: [], calibration: [] };
  const checked = new Map(owned.map((wallet) => [wallet.id, replayed.get(wallet.id) ?? none]));
  const calibration = new Map([...checked].map(([id, result]) => [id, result.calibration]));

  const result = simulate(walletInput, [...scheduled, ...extra], routine, today, horizon, calibration);
  const baseline = extra.length ? simulate(walletInput, scheduled, routine, today, horizon, calibration) : result;
  const forecasts = result.wallets;

  // Safe to spend: spendable money, minus what is already committed before payday, minus usual spending until then
  const payday = nextPayday(today, profile?.payday ?? null, scheduled);
  const savings = new Set(owned.filter((w) => w.isSavingAccount).map((w) => w.id));
  // Spending and money put away by hand; irregular income isn't counted on for what is safe to spend
  const outgoing = movements.filter((m) => m.flow === "expense" || (m.flow === "adjustment" && m.amount > 0) || (m.flow === "transferOut" && m.counterpart && savings.has(m.counterpart)));
  const spending = everydayAll(outgoing, known, today, walletHistory);
  let available = 0;
  let committed = 0;
  let usual = 0;
  const untilPayday = Math.max(0, Math.round(DateTime.fromISO(payday).diff(DateTime.fromISO(today), "days").days) - 1);
  for (const wallet of walletInput.filter((w) => !w.isSaving)) {
    const own = byId.get(wallet.id)!.currency;
    available += convert(wallet.balance, own);
    for (const e of [...scheduled, ...extra]) {
      if (e.walletId === wallet.id && e.date < payday && e.kind !== "income") committed -= convert(e.samples ? Math.min(e.amount, ...e.samples) : e.amount, own);
    }
    usual += convert(dailyExpected(spending, wallet.id) * untilPayday, own);
  }

  // Past predictions added up across wallets, in the main currency
  const totals = new Map<string, { predicted: number; actual: number }>();
  for (const wallet of owned) {
    for (const c of checked.get(wallet.id)!.checkpoints) {
      const total = totals.get(c.date) ?? { predicted: 0, actual: 0 };
      total.predicted += convert(c.predicted, wallet.currency);
      total.actual += convert(c.actual, wallet.currency);
      totals.set(c.date, total);
    }
  }
  const accuracy = [...totals].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, t]) => ({ date, predicted: round(t.predicted), actual: round(t.actual) }));

  // What one unit of each currency in use is worth in the main one, so the page can compare prices with balances
  const toMain: Record<string, number> = {};
  for (const code of new Set([currency, ...owned.map((w) => w.currency), ...priced.map((p) => p.currency)])) {
    try { toMain[code] = convert(1, code); } catch { /* no rate for it */ }
  }

  return c.json({
    toMain,
    accuracy,
    currency,
    today,
    historyDays,
    enoughHistory: enoughHistory(historyDays),
    hasIncome: known.some((r) => r.type === "income"),
    safeToSpend: { amount: round(available - committed - usual), available: round(available), committed: round(committed), usual: round(usual), payday },
    // Without what-ifs, so trying one doesn't change what the wishlist plans with
    spendable: baseline.total,
    wallets: forecasts.map((forecast) => {
      const wallet = byId.get(forecast.walletId)!;
      const history = [...actuals.get(wallet.id)!].filter(([date]) => date >= pastStart).reverse().map(([date, balance]) => ({ date, balance }));
      return {
        ...forecast,
        name: wallet.name,
        currency: wallet.currency,
        goal: Number(wallet.savingAccountGoal ?? 0),
        isSaving: !!wallet.isSavingAccount,
        history,
        replay: checked.get(wallet.id)!,
        baseline: extra.length ? baseline.wallets.find((b) => b.walletId === wallet.id)!.points.map((p) => p.expected) : null,
      };
    }),
  });
});

export default forecastRouter;
