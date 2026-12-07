import db from "@/server/db";
import { walletDigest } from "@/server/db/digest";
import { wallets } from "@/server/db/wallet";
import { transactions } from "@/server/db/transaction";
import { transfers } from "@/server/db/transfer";
import { and, asc, eq, gte, lt, lte, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { getCurrentExchangeRate } from "./wallets";

export type Period = "day" | "week" | "month";

const PERIODS: Period[] = ["day", "week", "month"];

type TxLike = {
  walletId: string;
  userId: string;
  amount: string | number;
  type: string | null | undefined;
  transaction_date: Date | string | null | undefined;
};

export function getPeriodBounds(
  date: Date,
  period: Period,
): { start: Date; end: Date } {
  const dt = DateTime.fromJSDate(date);
  if (period === "day") {
    return {
      start: dt.startOf("day").toJSDate(),
      end: dt.endOf("day").toJSDate(),
    };
  }
  if (period === "week") {
    // ISO Monday start — explicit to avoid locale variance (luxon startOf('week') is locale-dependent)
    const start = dt.minus({ days: dt.weekday - 1 }).startOf("day");
    const end = start.plus({ days: 6 }).endOf("day");
    return { start: start.toJSDate(), end: end.toJSDate() };
  }
  return {
    start: dt.startOf("month").toJSDate(),
    end: dt.endOf("month").toJSDate(),
  };
}

export async function incrementDigest(tx: any, txData: TxLike, delta: 1 | -1) {
  const amount = Number(txData.amount) || 0;
  const raw = txData.transaction_date
    ? new Date(txData.transaction_date)
    : new Date();
  const date = isNaN(raw.getTime()) ? new Date() : raw;
  const type = txData.type;

  for (const period of PERIODS) {
    const { start, end } = getPeriodBounds(date, period);
    const incomeDelta = type === "income" ? amount * delta : 0;
    const expenseDelta = type === "expense" ? amount * delta : 0;
    const adjustmentDelta = type === "adjustment" ? amount * delta : 0;

    await tx
      .insert(walletDigest)
      .values({
        walletId: txData.walletId,
        userId: txData.userId,
        period,
        periodStart: start,
        periodEnd: end,
        income: String(Math.max(0, incomeDelta)),
        expense: String(Math.max(0, expenseDelta)),
        adjustment: String(Math.max(0, adjustmentDelta)),
        count: Math.max(0, delta),
      })
      .onConflictDoUpdate({
        target: [
          walletDigest.walletId,
          walletDigest.period,
          walletDigest.periodStart,
        ],
        set: {
          income: sql`GREATEST(0, CAST(${walletDigest.income} AS numeric) + ${incomeDelta})`,
          expense: sql`GREATEST(0, CAST(${walletDigest.expense} AS numeric) + ${expenseDelta})`,
          adjustment: sql`GREATEST(0, CAST(${walletDigest.adjustment} AS numeric) + ${adjustmentDelta})`,
          count: sql`GREATEST(0, ${walletDigest.count} + ${delta})`,
          updatedAt: new Date(),
        },
      });
  }
}

export async function incrementDigestForTransfer(
  tx: any,
  fromWalletId: string,
  toWalletId: string,
  userId: string,
  date: Date,
  delta: 1 | -1,
) {
  for (const period of PERIODS) {
    const { start, end } = getPeriodBounds(date, period);
    const values = (walletId: string) => ({
      walletId,
      userId,
      period,
      periodStart: start,
      periodEnd: end,
      income: "0",
      expense: "0",
      adjustment: "0",
      count: Math.max(0, delta),
    });

    // Transfers never affect income/expense/adjustment — only the transaction count.
    // To avoid double-counting a transfer in user-level aggregates (series/count charts),
    // only the SOURCE wallet's digest count is incremented. This keeps "transactions per
    // period" = number of transactions while net worth remains unaffected.
    await tx
      .insert(walletDigest)
      .values(values(fromWalletId))
      .onConflictDoUpdate({
        target: [
          walletDigest.walletId,
          walletDigest.period,
          walletDigest.periodStart,
        ],
        set: {
          count: sql`GREATEST(0, ${walletDigest.count} + ${delta})`,
          updatedAt: new Date(),
        },
      });
  }
}

export async function getWalletDigests(
  userId: string,
  walletId: string,
  period: Period,
  from: Date,
  to: Date,
) {
  return db.query.walletDigest.findMany({
    where: and(
      eq(walletDigest.userId, userId),
      eq(walletDigest.walletId, walletId),
      eq(walletDigest.period, period),
      gte(walletDigest.periodStart, from),
      lte(walletDigest.periodStart, to),
    ),
    orderBy: (t, { asc }) => [asc(t.periodStart)],
  });
}

export async function getUserDigests(
  userId: string,
  period: Period,
  from: Date,
  to: Date,
) {
  return db.query.walletDigest.findMany({
    where: and(
      eq(walletDigest.userId, userId),
      eq(walletDigest.period, period),
      gte(walletDigest.periodStart, from),
      lte(walletDigest.periodStart, to),
    ),
    orderBy: (t, { asc }) => [asc(t.periodStart)],
  });
}

// ---------- Digest-backed stats (with currency conversion) ----------

/**
 * Net effect of transfers on each wallet up to `before` (exclusive), in the wallet's own currency.
 * Digests don't hold transfer amounts, so every balance derived from them must add this.
 */
export async function getTransferNets(userId: string, before: Date) {
  const rows = await db
    .select({
      fromWalletId: transfers.fromWalletId,
      toWalletId: transfers.toWalletId,
      amountSent: transfers.amountSent,
      amountReceived: transfers.amountReceived,
    })
    .from(transfers)
    .innerJoin(transactions, eq(transfers.transactionId, transactions.id))
    .where(
      and(
        eq(transfers.userId, userId),
        lt(sql`coalesce(${transactions.transaction_date}, ${transactions.createdAt})`, sql`${before.toISOString()}`),
      ),
    );

  const nets = new Map<string, number>();
  for (const r of rows) {
    nets.set(r.fromWalletId, (nets.get(r.fromWalletId) ?? 0) - Number(r.amountSent));
    nets.set(r.toWalletId, (nets.get(r.toWalletId) ?? 0) + Number(r.amountReceived));
  }
  return nets;
}

async function getTransferNetsByCurrency(userId: string, before: Date, isSavingAccount?: boolean) {
  const nets = await getTransferNets(userId, before);
  const userWallets = await db.query.wallets.findMany({
    where: and(
      eq(wallets.userId, userId),
      isSavingAccount === undefined ? undefined : eq(wallets.isSavingAccount, isSavingAccount),
    ),
    columns: { id: true, currency: true },
  });
  return userWallets.map((w) => ({ currency: w.currency, net: nets.get(w.id) ?? 0 }));
}

async function convertGroupedNets(
  grouped: { currency: string | null; net: string | number | null }[],
  mainCurrency: string,
): Promise<number> {
  if (grouped.length === 0) return 0;
  const rateCache = new Map<string, number>();
  const conversions = await Promise.all(
    grouped.map(async (row) => {
      const fromCurrency = row.currency ?? mainCurrency;
      const net = Number(row.net ?? 0);
      if (fromCurrency === mainCurrency) return net;
      if (rateCache.has(fromCurrency))
        return net * rateCache.get(fromCurrency)!;
      try {
        const data = await getCurrentExchangeRate(fromCurrency, mainCurrency);
        rateCache.set(fromCurrency, data.rate);
        return net * data.rate;
      } catch {
        return net;
      }
    }),
  );
  return Number(conversions.reduce((a, v) => a + v, 0).toFixed(2));
}

/**
 * Digest-backed net worth for a month. Returns null if digests are empty (caller should fallback to tx scan).
 * Uses month-period digests for exact month-boundary cumulative sums.
 */
export async function getNetWorthForMonthFromDigest(
  userId: string,
  month: number,
  year: number,
  mainCurrency: string,
): Promise<number> {
  const endExclusive = new Date(Date.UTC(year, month + 1, 1));

  const grouped = await db
    .select({
      currency: wallets.currency,
      net: sql<string>`sum(CAST(${walletDigest.income} AS numeric) + CAST(${walletDigest.adjustment} AS numeric) - CAST(${walletDigest.expense} AS numeric))`,
    })
    .from(walletDigest)
    .leftJoin(wallets, eq(walletDigest.walletId, wallets.id))
    .where(
      and(
        eq(walletDigest.userId, userId),
        eq(walletDigest.period, "month"),
        lt(walletDigest.periodStart, endExclusive),
      ),
    )
    .groupBy(wallets.currency);

  const moved = await getTransferNetsByCurrency(userId, endExclusive);
  return convertGroupedNets([...grouped, ...moved], mainCurrency);
}

/**
 * Tot balance at an arbitrary cutoff (day-precision) via day digests.
 */
export async function getBalanceAtDateFromDigest(
  userId: string,
  cutoff: Date,
  mainCurrency: string,
  isSavingAccount?: boolean,
): Promise<number> {
  const endInclusive = DateTime.fromJSDate(cutoff).endOf("day").toJSDate();

  const moved = await getTransferNetsByCurrency(
    userId,
    new Date(endInclusive.getTime() + 1),
    isSavingAccount,
  );

  if (isSavingAccount !== undefined) {
    // Filter to saving accounts only via join condition
    const grouped = await db
      .select({
        currency: wallets.currency,
        net: sql<string>`sum(CAST(${walletDigest.income} AS numeric) + CAST(${walletDigest.adjustment} AS numeric) - CAST(${walletDigest.expense} AS numeric))`,
      })
      .from(walletDigest)
      .innerJoin(wallets, eq(walletDigest.walletId, wallets.id))
      .where(
        and(
          eq(walletDigest.userId, userId),
          eq(walletDigest.period, "day"),
          lte(walletDigest.periodStart, endInclusive),
          eq(wallets.isSavingAccount, isSavingAccount),
        ),
      )
      .groupBy(wallets.currency);
    return convertGroupedNets([...grouped, ...moved], mainCurrency);
  }

  const grouped = await db
    .select({
      currency: wallets.currency,
      net: sql<string>`sum(CAST(${walletDigest.income} AS numeric) + CAST(${walletDigest.adjustment} AS numeric) - CAST(${walletDigest.expense} AS numeric))`,
    })
    .from(walletDigest)
    .leftJoin(wallets, eq(walletDigest.walletId, wallets.id))
    .where(
      and(
        eq(walletDigest.userId, userId),
        eq(walletDigest.period, "day"),
        lte(walletDigest.periodStart, endInclusive),
      ),
    )
    .groupBy(wallets.currency);

  return convertGroupedNets([...grouped, ...moved], mainCurrency);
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
 * If mainCurrency provided, also returns converted totals (per-period sum across wallets with rates).
 * Raw income/expense are in wallet-native currencies summed without conversion — converted fields are authoritative for multi-currency users.
 */
export async function getIncomeExpenseSeriesFromDigest(
  userId: string,
  period: Period,
  from: Date,
  to: Date,
  mainCurrency?: string,
  walletId?: string,
): Promise<PeriodSeriesPoint[]> {
  const rows = await db
    .select({
      periodStart: walletDigest.periodStart,
      periodEnd: walletDigest.periodEnd,
      currency: wallets.currency,
      income: walletDigest.income,
      expense: walletDigest.expense,
      adjustment: walletDigest.adjustment,
      count: walletDigest.count,
    })
    .from(walletDigest)
    .leftJoin(wallets, eq(walletDigest.walletId, wallets.id))
    .where(
      and(
        eq(walletDigest.userId, userId),
        eq(walletDigest.period, period),
        gte(walletDigest.periodStart, from),
        lte(walletDigest.periodStart, to),
        walletId ? eq(walletDigest.walletId, walletId) : undefined,
      ),
    )
    .orderBy(asc(walletDigest.periodStart));

  // Group by periodStart (multiple wallets may share same periodStart)
  const byPeriod = new Map<
    string,
    PeriodSeriesPoint & {
      _byCurrency: Map<
        string,
        { income: number; expense: number; adjustment: number }
      >;
    }
  >();

  for (const r of rows) {
    const key = new Date(r.periodStart).toISOString();
    let entry = byPeriod.get(key);
    if (!entry) {
      entry = {
        periodStart: new Date(r.periodStart),
        periodEnd: new Date(r.periodEnd),
        income: 0,
        expense: 0,
        adjustment: 0,
        net: 0,
        count: 0,
        _byCurrency: new Map(),
      };
      byPeriod.set(key, entry);
    }
    entry.income += Number(r.income ?? 0);
    entry.expense += Number(r.expense ?? 0);
    entry.adjustment += Number(r.adjustment ?? 0);
    entry.count += Number(r.count ?? 0);
    entry.net = entry.income + entry.adjustment - entry.expense;

    if (mainCurrency) {
      const cur = r.currency ?? mainCurrency;
      const agg = entry._byCurrency.get(cur) ?? {
        income: 0,
        expense: 0,
        adjustment: 0,
      };
      agg.income += Number(r.income ?? 0);
      agg.expense += Number(r.expense ?? 0);
      agg.adjustment += Number(r.adjustment ?? 0);
      entry._byCurrency.set(cur, agg);
    }
  }

  const result: PeriodSeriesPoint[] = [];
  const rateCache = new Map<string, number>();

  for (const entry of byPeriod.values()) {
    if (mainCurrency && entry._byCurrency.size > 0) {
      let incConv = 0;
      let expConv = 0;
      let adjConv = 0;
      for (const [cur, vals] of entry._byCurrency.entries()) {
        let rate = 1;
        if (cur !== mainCurrency) {
          if (rateCache.has(cur)) rate = rateCache.get(cur)!;
          else {
            try {
              const data = await getCurrentExchangeRate(cur, mainCurrency);
              rate = data.rate;
              rateCache.set(cur, rate);
            } catch {
              rate = 1;
            }
          }
        }
        incConv += vals.income * rate;
        expConv += vals.expense * rate;
        adjConv += vals.adjustment * rate;
      }
      result.push({
        periodStart: entry.periodStart,
        periodEnd: entry.periodEnd,
        income: Number(entry.income.toFixed(2)),
        expense: Number(entry.expense.toFixed(2)),
        adjustment: Number(entry.adjustment.toFixed(2)),
        net: Number(entry.net.toFixed(2)),
        count: entry.count,
        incomeConverted: Number(incConv.toFixed(2)),
        expenseConverted: Number(expConv.toFixed(2)),
        netConverted: Number((incConv + adjConv - expConv).toFixed(2)),
      });
    } else {
      result.push({
        periodStart: entry.periodStart,
        periodEnd: entry.periodEnd,
        income: Number(entry.income.toFixed(2)),
        expense: Number(entry.expense.toFixed(2)),
        adjustment: Number(entry.adjustment.toFixed(2)),
        net: Number(entry.net.toFixed(2)),
        count: entry.count,
      });
    }
  }

  return result;
}
