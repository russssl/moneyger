import db from "@/server/db";
import { walletDigest } from "@/server/db/digest";
import { wallets } from "@/server/db/wallet";
import { user } from "@/server/db/user";
import { and, eq, gte, lt, lte, sql, type SQL } from "drizzle-orm";
import { DateTime } from "luxon";
import { getConverter, rateInto, savedAmount } from "./rates";
import { localTime, wallClock } from "./timezone";

export type Period = "day" | "week" | "month";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

type TxLike = {
  walletId: string;
  userId: string;
  amount: string | number;
  type: string | null | undefined;
  transaction_date: Date | string | null | undefined;
  id: string;
};

type Column = "income" | "expense" | "adjustment" | "transferIn" | "transferOut" | "incomeMain" | "expenseMain" | "adjustmentMain";
type Deltas = Partial<Record<Column, string | SQL>> & { count?: number };

// A day is a calendar date in the user's zone, held as UTC midnight. Weeks are ISO (Monday).
export function getPeriodBounds(date: Date, period: Period): { start: Date; end: Date } {
  const dt = DateTime.fromJSDate(date, { zone: "utc" });
  const start = period === "week" ? dt.minus({ days: dt.weekday - 1 }).startOf("day") : dt.startOf(period);
  const end = start.plus({ [`${period}s`]: 1 }).minus({ milliseconds: 1 });
  return { start: start.toJSDate(), end: end.toJSDate() };
}

/** Serializes one user's ledger writes, so concurrent edits can't interleave or deadlock. */
export async function lockLedger(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
}

export async function getTimeZone(userId: string, on: Tx | typeof db = db): Promise<string> {
  const [row] = await on.select({ timezone: user.timezone }).from(user).where(eq(user.id, userId));
  return row?.timezone ?? "UTC";
}

/** The calendar day an instant falls on for this user. */
export const dayOf = (date: Date, zone: string) => getPeriodBounds(wallClock(date, zone), "day").start;

async function addToDay(tx: Tx, userId: string, walletId: string, date: Date, deltas: Deltas) {
  const { count = 0, ...amounts } = deltas;
  const set: Record<string, unknown> = { count: sql`${walletDigest.count} + ${count}` };
  for (const [key, value] of Object.entries(amounts)) {
    set[key] = sql`${walletDigest[key as keyof typeof amounts]} + ${value}::numeric`;
  }
  await tx
    .insert(walletDigest)
    .values({ userId, walletId, day: dayOf(date, (await tx.select({ zone: user.timezone }).from(user).where(eq(user.id, userId)))[0]?.zone ?? "UTC"), count, ...amounts })
    .onConflictDoUpdate({ target: [walletDigest.walletId, walletDigest.day], set });
}

// Negates the decimal text, so no amount passes through floating point
const signed = (amount: string | number, delta: 1 | -1) => {
  const text = String(amount);
  if (delta === 1) return text;
  return text.startsWith("-") ? text.slice(1) : `-${text}`;
};

export async function incrementDigest(tx: Tx, txData: TxLike, delta: 1 | -1) {
  const { type } = txData;
  if (type !== "income" && type !== "expense" && type !== "adjustment") return;
  const [owner] = await tx.select({ currency: user.currency }).from(user).where(eq(user.id, txData.userId));
  const amount = signed(txData.amount, delta);
  // Same arithmetic as savedAmount, so a rebuild matches to the last digit
  const main = sql`round(${amount}::numeric * (select rate from transaction_rate
    where transaction_id = ${txData.id} and "to" = ${owner?.currency ?? "USD"}), 10)`;

  await addToDay(tx, txData.userId, txData.walletId, new Date(txData.transaction_date ?? new Date()), {
    [type]: amount,
    [`${type}Main`]: main,
    count: delta,
  });
}

export async function incrementDigestForTransfer(
  tx: Tx,
  transfer: { fromWalletId: string; toWalletId: string; amountSent: string; amountReceived: string },
  userId: string,
  date: Date,
  delta: 1 | -1,
) {
  // Only the source wallet counts the transaction, so a transfer isn't counted twice
  await addToDay(tx, userId, transfer.fromWalletId, date, { transferOut: signed(transfer.amountSent, delta), count: delta });
  await addToDay(tx, userId, transfer.toWalletId, date, { transferIn: signed(transfer.amountReceived, delta) });
}

/**
 * Recreates a user's daily rows from the ledger and returns how many rows had drifted.
 */
export async function rebuildDigests(tx: Tx, userId: string): Promise<number> {
  await lockLedger(tx, userId);
  const [owner] = await tx.select({ currency: user.currency, timezone: user.timezone }).from(user).where(eq(user.id, userId));
  const zone = owner?.timezone ?? "UTC";
  const currency = owner?.currency ?? "USD";
  const columns = sql.raw("wallet_id, user_id, day, income, expense, adjustment, transfer_in, transfer_out, income_main, expense_main, adjustment_main, count");
  await tx.execute(sql`create temp table expected_digest on commit drop as
    with entries as (
      select wallet_id, "transaction".user_id, date_trunc('day', ${localTime(sql.raw("coalesce(transaction_date, \"transaction\".created_at)"), zone)}) as day,
        case when type = 'income' then amount else 0 end as income,
        case when type = 'expense' then amount else 0 end as expense,
        case when type = 'adjustment' then amount else 0 end as adjustment,
        0 as transfer_in, 0 as transfer_out,
        case when type = 'income' then ${savedAmount} else 0 end as income_main,
        case when type = 'expense' then ${savedAmount} else 0 end as expense_main,
        case when type = 'adjustment' then ${savedAmount} else 0 end as adjustment_main,
        1 as count
      from "transaction" left join transaction_rate on ${rateInto(currency)}
      where "transaction".user_id = ${userId}
      union all
      select side.wallet_id, f.user_id, date_trunc('day', ${localTime(sql.raw("coalesce(t.transaction_date, t.created_at)"), zone)}),
        0, 0, 0, side.transfer_in, side.transfer_out, 0, 0, 0, 0
      from transfer f
      join "transaction" t on t.id = f.transaction_id
      cross join lateral (values (f.from_wallet_id, 0, f.amount_sent), (f.to_wallet_id, f.amount_received, 0))
        as side(wallet_id, transfer_in, transfer_out)
      where f.user_id = ${userId}
    )
    select wallet_id, user_id, day, sum(income) as income, sum(expense) as expense, sum(adjustment) as adjustment,
      sum(transfer_in) as transfer_in, sum(transfer_out) as transfer_out, sum(income_main) as income_main, sum(expense_main) as expense_main,
      sum(adjustment_main) as adjustment_main, sum(count)::int as count
    from entries group by wallet_id, user_id, day`);

  // A stored row of all zeros (left by a delete) is not drift
  const drift = await tx.execute(sql`
    with stored as (
      select ${columns} from wallet_digest
      where user_id = ${userId} and (income, expense, adjustment, transfer_in, transfer_out, income_main, expense_main, adjustment_main, count) <> (0, 0, 0, 0, 0, 0, 0, 0, 0)
    )
    select count(*)::int as rows from (
      select distinct wallet_id, day from (
        (select * from stored except select ${columns} from expected_digest)
        union all
        (select ${columns} from expected_digest except select * from stored)
      ) as diff
    ) as changed`);

  await tx.delete(walletDigest).where(eq(walletDigest.userId, userId));
  await tx.execute(sql`insert into wallet_digest (${columns}) select ${columns} from expected_digest`);
  await tx.execute(sql`drop table expected_digest`);
  return Number((drift.rows[0] as { rows: number }).rows);
}

// ---------- Digest-backed stats (with currency conversion) ----------

const netSum = sql<string>`coalesce(sum(${walletDigest.income} - ${walletDigest.expense} + ${walletDigest.adjustment} + ${walletDigest.transferIn} - ${walletDigest.transferOut}), 0)`;

/** Balance of each wallet in its own currency, counting days before `before`. */
export async function getWalletBalances(userId: string, before?: Date, on: Tx | typeof db = db): Promise<Map<string, string>> {
  const rows = await on
    .select({ walletId: walletDigest.walletId, net: netSum })
    .from(walletDigest)
    .where(and(eq(walletDigest.userId, userId), before ? lt(walletDigest.day, before) : undefined))
    .groupBy(walletDigest.walletId);
  return new Map(rows.map((r) => [r.walletId, r.net]));
}

export async function getTomorrow(userId: string, on: Tx | typeof db = db) {
  const endOfToday = getPeriodBounds(dayOf(new Date(), await getTimeZone(userId, on)), "day").end;
  return new Date(endOfToday.getTime() + 1);
}

export async function getBalancesToday(userId: string) {
  return getWalletBalances(userId, await getTomorrow(userId));
}

async function getNetBefore(userId: string, before: Date, mainCurrency: string, isSavingAccount?: boolean, walletId?: string) {
  const grouped = await db
    .select({ currency: wallets.currency, net: netSum })
    .from(walletDigest)
    .innerJoin(wallets, eq(walletDigest.walletId, wallets.id))
    .where(
      and(
        eq(walletDigest.userId, userId),
        lt(walletDigest.day, before),
        walletId ? eq(walletDigest.walletId, walletId) : undefined,
        isSavingAccount === undefined ? undefined : eq(wallets.isSavingAccount, isSavingAccount),
      ),
    )
    .groupBy(wallets.currency);
  const convert = await getConverter(mainCurrency);
  const total = grouped.reduce((sum, row) => sum + convert(Number(row.net), row.currency), 0);
  return Number(total.toFixed(2));
}

export async function getNetWorthForMonthFromDigest(userId: string, month: number, year: number, mainCurrency: string): Promise<number> {
  const tomorrow = await getTomorrow(userId);
  return getNetBefore(userId, new Date(Math.min(Date.UTC(year, month + 1, 1), tomorrow.getTime())), mainCurrency);
}

/** Total balance at the end of the cutoff's day. */
export async function getBalanceAtDateFromDigest(
  userId: string,
  cutoff: Date,
  mainCurrency: string,
  isSavingAccount?: boolean,
  walletId?: string,
): Promise<number> {
  const endOfDay = getPeriodBounds(dayOf(cutoff, await getTimeZone(userId)), "day").end;
  return getNetBefore(userId, new Date(endOfDay.getTime() + 1), mainCurrency, isSavingAccount, walletId);
}

export type PeriodSeriesPoint = {
  periodStart: Date;
  periodEnd: Date;
  income: number;
  expense: number;
  adjustment: number;
  net: number;
  count: number;
  incomeConverted?: number;
  expenseConverted?: number;
  netConverted?: number;
};

/**
 * Income/expense series between from..to for a given period.
 * With mainCurrency, each day is converted at its own rate before being summed into the period.
 */
export async function getIncomeExpenseSeriesFromDigest(
  userId: string,
  period: Period,
  from: Date,
  to: Date,
  mainCurrency?: string,
  walletId?: string,
): Promise<PeriodSeriesPoint[]> {
  const zone = await getTimeZone(userId);
  const rows = await db
    .select({
      day: sql<string>`to_char(${walletDigest.day}, 'YYYY-MM-DD')`,
      income: sql<string>`sum(${walletDigest.income})`,
      expense: sql<string>`sum(${walletDigest.expense})`,
      adjustment: sql<string>`sum(${walletDigest.adjustment})`,
      incomeMain: sql<string>`sum(${walletDigest.incomeMain})`,
      expenseMain: sql<string>`sum(${walletDigest.expenseMain})`,
      adjustmentMain: sql<string>`sum(${walletDigest.adjustmentMain})`,
      count: sql<number>`sum(${walletDigest.count})::int`,
    })
    .from(walletDigest)
    .where(
      and(
        eq(walletDigest.userId, userId),
        gte(walletDigest.day, dayOf(from, zone)),
        lte(walletDigest.day, dayOf(to, zone)),
        walletId ? eq(walletDigest.walletId, walletId) : undefined,
      ),
    )
    .groupBy(walletDigest.day)
    .orderBy(walletDigest.day);

  const convert = !!mainCurrency;
  const byPeriod = new Map<number, PeriodSeriesPoint>();

  for (const r of rows) {
    const { start, end } = getPeriodBounds(new Date(`${r.day}T00:00:00Z`), period);
    let point = byPeriod.get(start.getTime());
    if (!point) {
      point = {
        periodStart: start, periodEnd: end, income: 0, expense: 0, adjustment: 0, net: 0, count: 0,
        ...(convert && { incomeConverted: 0, expenseConverted: 0, netConverted: 0 }),
      };
      byPeriod.set(start.getTime(), point);
    }
    const income = Number(r.income), expense = Number(r.expense), adjustment = Number(r.adjustment);
    point.income += income;
    point.expense += expense;
    point.adjustment += adjustment;
    // Adjustments (opening and closing balances) move the balance but are not cash flow
    point.net += income - expense;
    point.count += r.count;
    if (convert) {
      point.incomeConverted! += Number(r.incomeMain);
      point.expenseConverted! += Number(r.expenseMain);
      point.netConverted! += Number(r.incomeMain) - Number(r.expenseMain);
    }
  }

  const round = (v: number) => Number(v.toFixed(2));
  return [...byPeriod.values()].map((p) => ({
    ...p,
    income: round(p.income),
    expense: round(p.expense),
    adjustment: round(p.adjustment),
    net: round(p.net),
    ...(convert && {
      incomeConverted: round(p.incomeConverted!),
      expenseConverted: round(p.expenseConverted!),
      netConverted: round(p.netConverted!),
    }),
  }));
}

/** Each wallet's balance at the end of each month (given as UTC month starts), valued at today's rate. */
export async function getMonthlyWalletValues(userId: string, months: Date[], mainCurrency: string) {
  const rows = await db
    .select({ walletId: walletDigest.walletId, currency: wallets.currency, day: walletDigest.day, net: netSum })
    .from(walletDigest)
    .innerJoin(wallets, eq(walletDigest.walletId, wallets.id))
    .where(and(eq(walletDigest.userId, userId), lt(walletDigest.day, await getTomorrow(userId))))
    .groupBy(walletDigest.walletId, wallets.currency, walletDigest.day);
  const convert = await getConverter(mainCurrency);

  return months.map((month) => {
    const end = Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1);
    const balances = new Map<string, { currency: string; net: number }>();
    for (const row of rows) {
      if (row.day.getTime() >= end) continue;
      const entry = balances.get(row.walletId) ?? { currency: row.currency, net: 0 };
      entry.net += Number(row.net);
      balances.set(row.walletId, entry);
    }
    return Object.fromEntries([...balances].map(([id, b]) => [id, Number(convert(b.net, b.currency).toFixed(2))]));
  });
}
