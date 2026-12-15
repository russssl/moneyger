import { zValidator } from "@hono/zod-validator";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { DateTime } from "luxon";
import { z } from "zod";
import db from "@/server/db";
import { walletDigest } from "@/server/db/digest";
import { recurring } from "@/server/db/recurring";
import { transactions } from "@/server/db/transaction";
import { transfers } from "@/server/db/transfer";
import { user as users } from "@/server/db/user";
import { wishlist } from "@/server/db/wishlist";
import { wallets } from "@/server/db/wallet";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { getTimeZone, getWalletBalances } from "../services/digest";
import { enoughHistory, everydayWeeks, nextPayday, replay, scheduledEvents, simulate, type Event, type PastExpense, type Rule } from "../services/forecast";
import { getConverter } from "../services/rates";
import { average, recentAmounts } from "../services/recurring";
import { localTime } from "../services/timezone";

const forecastRouter = new Hono<AuthVariables>();

const PAST_DAYS = 45;
// Twelve monthly replays, each needing 16 weeks of spending before it
const REPLAY_HISTORY_DAYS = 12 * 30 + 113;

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
  const [owned, balances, rules, past, [first], digests, [profile], convert, priced] = await Promise.all([
    db.select().from(wallets).where(and(eq(wallets.userId, user.id), isNull(wallets.archivedAt))),
    getWalletBalances(user.id),
    db.select().from(recurring).where(eq(recurring.userId, user.id)),
    db.select({
      walletId: transactions.walletId,
      categoryId: transactions.categoryId,
      type: transactions.type,
      date: localDay,
      amount: transactions.amount,
      recurringId: transactions.recurringId,
      toWalletId: transfers.toWalletId,
      received: transfers.amountReceived,
    })
      .from(transactions)
      .leftJoin(transfers, eq(transfers.transactionId, transactions.id))
      .where(and(
        eq(transactions.userId, user.id),
        inArray(transactions.type, ["income", "expense", "transfer"]),
        gte(transactions.transaction_date, now.minus({ days: REPLAY_HISTORY_DAYS }).toJSDate()),
      )),
    db.select({ day: sql<string | null>`to_char(min(${walletDigest.day}), 'YYYY-MM-DD')` }).from(walletDigest)
      .where(and(eq(walletDigest.userId, user.id), sql`${walletDigest.count} <> 0`)),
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
  const recent = await recentAmounts(user.id, rules.filter((r) => r.variable).map((r) => r.id));
  const active: Rule[] = await Promise.all(rules.filter((r) => byId.has(r.walletId)).map(async (r) => {
    const history = recent.get(r.id);
    const amount = history ? average(history) : Number(r.amount);
    const samples = history && history.length > 1 ? history : undefined;
    let received = amount;
    const from = byId.get(r.walletId)!;
    const to = r.toWalletId ? byId.get(r.toWalletId) : undefined;
    if (to && to.currency !== from.currency) received = (await getConverter(to.currency))(amount, from.currency);
    return { ...r, amount, received, samples };
  }));

  const historyDays = first?.day ? Math.round(DateTime.fromISO(today).diff(DateTime.fromISO(first.day), "days").days) : 0;
  // Money out is positive; a transfer is out of one wallet and into the other
  const movements = past.flatMap((p): PastExpense[] => {
    const base = { walletId: p.walletId, categoryId: p.categoryId, date: p.date, recurring: p.recurringId !== null };
    const amount = Number(p.amount);
    if (p.type === "expense") return [{ ...base, amount, flow: "expense" }];
    if (p.type === "income") return [{ ...base, amount: -amount, flow: "income" }];
    const out: PastExpense = { ...base, amount, flow: "transferOut" };
    return p.toWalletId ? [out, { ...base, walletId: p.toWalletId, amount: -Number(p.received), flow: "transferIn" }] : [out];
  });
  const expenses = movements.filter((m) => m.flow === "expense");
  const weeks = new Map(owned.map((w) => [
    w.id,
    enoughHistory(historyDays) ? everydayWeeks(movements.filter((e) => e.walletId === w.id), active, today, historyDays) : [],
  ]));

  const walletInput = owned.map((w) => ({
    id: w.id,
    balance: Number(balances.get(w.id) ?? 0),
    isSaving: !!w.isSavingAccount,
    goal: Number(w.savingAccountGoal ?? 0),
  }));
  const scheduled = scheduledEvents(active, today, end);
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
  const checked = new Map(owned.map((wallet) => [
    wallet.id,
    first?.day
      ? replay(wallet.id, (date) => actuals.get(wallet.id)!.get(date) ?? 0, active, movements, today, first.day)
      : { line: [], checkpoints: [], spread: 1 },
  ]));
  const spread = new Map([...checked].map(([id, result]) => [id, result.spread]));

  const forecasts = simulate(walletInput, [...scheduled, ...extra], weeks, today, horizon, spread);
  const baseline = extra.length ? simulate(walletInput, scheduled, weeks, today, horizon, spread) : null;

  // Safe to spend: spendable money, minus what is already committed before payday, minus usual spending until then
  const payday = nextPayday(today, profile?.payday ?? null, scheduled);
  let available = 0;
  let committed = 0;
  let usual = 0;
  const untilPayday = Math.max(0, Math.round(DateTime.fromISO(payday).diff(DateTime.fromISO(today), "days").days) - 1);
  for (const wallet of walletInput.filter((w) => !w.isSaving)) {
    const own = byId.get(wallet.id)!.currency;
    available += convert(wallet.balance, own);
    for (const e of [...scheduled, ...extra]) {
      if (e.walletId === wallet.id && e.date < payday && e.kind !== "income") committed -= convert(e.amount, own);
    }
    // Spending only: irregular income isn't counted on for what is safe to spend
    const history = enoughHistory(historyDays) ? everydayWeeks(expenses.filter((e) => e.walletId === wallet.id), active, today, historyDays).flat() : [];
    const daily = history.length ? history.reduce((a, b) => a + b, 0) / history.length : 0;
    usual += convert(daily * untilPayday, own);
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
    hasIncome: active.some((r) => r.type === "income"),
    safeToSpend: { amount: round(available - committed - usual), available: round(available), committed: round(committed), usual: round(usual), payday },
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
        baseline: baseline?.find((b) => b.walletId === wallet.id)?.points.map((p) => p.expected) ?? null,
      };
    }),
  });
});

export default forecastRouter;
