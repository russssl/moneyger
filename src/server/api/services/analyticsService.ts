import db from "@/server/db";
import { transactionSplits } from "@/server/db/transactionSplit";
import { wallets } from "@/server/db/wallet";
import { transactions } from "@/server/db/transaction";
import { categories } from "@/server/db/category";
import { and, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { DateTime } from "luxon";
import { getConverter, rateInto, savedAmount } from "./rates";
import { transactionRates } from "@/server/db/transactionRate";
import { localTime } from "./timezone";
import {
  getIncomeExpenseSeriesFromDigest,
  getBalanceAtDateFromDigest,
  getWalletBalances,
  getTimeZone,
  dayOf,
  type Period,
} from "./digest";

type Filter = { userId: string; from: Date; to: Date; currency: string; zone: string; walletId?: string; type?: "income" | "expense" };

/**
 * The filtered transactions as `rows`, with the amount in the main currency and the user's local time.
 * Analytics aggregate over this in the database instead of loading every transaction.
 */
const rowsCte = ({ userId, from, to, currency, zone, walletId, type }: Filter) => sql`rows as (
  select ${transactions.id} as id, ${transactions.type} as type, ${transactions.transaction_date} as at,
    ${transactions.description} as description, ${transactions.categoryId} as category_id, ${transactions.recurringId} as recurring_id,
    coalesce(${savedAmount}, 0)::float8 as amount,
    ${localTime(transactions.transaction_date, zone)} as local
  from ${transactions}
  left join ${transactionRates} on ${rateInto(currency)}
  where ${and(
    eq(transactions.userId, userId),
    gte(transactions.transaction_date, from),
    lte(transactions.transaction_date, to),
    walletId ? eq(transactions.walletId, walletId) : undefined,
    type ? eq(transactions.type, type) : undefined,
  )}
)`;

async function query<T>(statement: SQL): Promise<T[]> {
  return (await db.execute(statement)).rows as T[];
}

// A UTC timestamp column as ISO text
const iso = (column: string) => sql.raw(`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

// 2.1 Global Financial Snapshot
export async function getGlobalSnapshot(
  userId: string,
  mainCurrency: string,
  from: Date,
  to: Date,
  walletId?: string,
) {
  const netWorth = await getBalanceAtDateFromDigest(userId, to, mainCurrency, undefined, walletId);
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    "month",
    from,
    to,
    mainCurrency,
    walletId,
  );
  let totalIncome = 0,
    totalExpense = 0;
  for (const p of series) {
    totalIncome += p.incomeConverted ?? p.income;
    totalExpense += p.expenseConverted ?? p.expense;
  }
  const netFlow = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (netFlow / totalIncome) * 100 : 0;
  return {
    totalNetWorth: Number(netWorth.toFixed(2)),
    totalIncome: Number(totalIncome.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    netFlow: Number(netFlow.toFixed(2)),
    savingsRate: Number(savingsRate.toFixed(1)),
    currency: mainCurrency,
    period: { from, to },
  };
}

// 2.2 Wallet Overview – reuses existing getCurrentExchangeRate with local rate cache (same pattern as wallets.ts/digest.ts)
export async function getWalletOverview(userId: string, mainCurrency: string) {
  const allWallets = await db.query.wallets.findMany({
    where: and(eq(wallets.userId, userId), isNull(wallets.archivedAt)),
    orderBy: (w, { asc }) => [asc(w.name)],
  });
  const balances = await getWalletBalances(userId);
  const convert = await getConverter(mainCurrency);
  let total = 0;
  const withConverted = await Promise.all(
    allWallets.map(async (w) => {
      const conv = convert(Number(balances.get(w.id) ?? 0), w.currency);
      total += conv;
      return { ...w, convertedBalance: conv };
    }),
  );
  const sorted = [...withConverted].sort(
    (a, b) => b.convertedBalance - a.convertedBalance,
  );
  // Most/least used by transaction count
  const counts = await db
    .select({
      walletId: transactions.walletId,
      cnt: sql<number>`count(*)`.as("cnt"),
    })
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .groupBy(transactions.walletId);
  const countMap = new Map(counts.map((r) => [r.walletId, Number(r.cnt)]));
  const mostUsed = [...allWallets]
    .sort((a, b) => (countMap.get(b.id) ?? 0) - (countMap.get(a.id) ?? 0))
    .slice(0, 3);
  const leastUsed = [...allWallets]
    .sort((a, b) => (countMap.get(a.id) ?? 0) - (countMap.get(b.id) ?? 0))
    .slice(0, 3);
  return {
    totalWealth: Number(total.toFixed(2)),
    currency: mainCurrency,
    wallets: withConverted.map((w) => ({
      id: w.id,
      name: w.name,
      currency: w.currency,
      balance: Number(balances.get(w.id) ?? 0),
      convertedBalance: Number(w.convertedBalance.toFixed(2)),
      contribution:
        total > 0 ? Number(((w.convertedBalance / total) * 100).toFixed(1)) : 0,
      transactionCount: countMap.get(w.id) ?? 0,
      isSavingAccount: w.isSavingAccount,
    })),
    ranking: sorted.map((w, idx) => ({
      rank: idx + 1,
      walletId: w.id,
      name: w.name,
      convertedBalance: Number(w.convertedBalance.toFixed(2)),
    })),
    mostUsed: mostUsed.map((w) => ({
      walletId: w.id,
      name: w.name,
      count: countMap.get(w.id) ?? 0,
    })),
    leastUsed: leastUsed.map((w) => ({
      walletId: w.id,
      name: w.name,
      count: countMap.get(w.id) ?? 0,
    })),
  };
}

// 2.3 Category Overview
export async function getCategoryOverview(
  userId: string,
  from: Date,
  to: Date,
  walletId?: string,
  mainCurrency = "USD",
) {
  const zone = await getTimeZone(userId);
  // One pass over the transactions: per category and month, with each half of the window summed separately
  const spanMs = to.getTime() - from.getTime();
  const mid = new Date(from.getTime() + spanMs / 2).toISOString();
  const cells = await query<{ category: string | null; categoryId: string | null; month: string; total: number; cnt: number; curr: number | null; prev: number | null }>(sql`
    with ${rowsCte({ userId, from, to, currency: mainCurrency, zone, walletId, type: "expense" })}
    , parts as (
      -- a split transaction counts under each of its categories
      select coalesce(s.category_id, rows.category_id) as category_id, rows.at, rows.local,
        rows.amount * coalesce((s.amount / nullif(t.amount, 0))::float8, 1) as amount
      from rows
      join ${transactions} t on t.id = rows.id
      left join ${transactionSplits} s on s.transaction_id = rows.id
    )
    select ${categories.name} as category, ${categories.id} as "categoryId", to_char(parts.local, 'YYYY-MM') as month,
      sum(amount) as total, count(*)::int as cnt,
      sum(amount) filter (where at >= ${mid}::timestamp) as curr,
      sum(amount) filter (where at <= ${mid}::timestamp) as prev
    from parts left join ${categories} on ${categories.id} = parts.category_id
    group by ${categories.id}, ${categories.name}, month`);

  const byCat = new Map<string, { categoryId: string | null; total: number; cnt: number }>();
  const currMap = new Map<string, number>();
  const prevMap = new Map<string, number>();
  const volByCat = new Map<string, Map<string, number>>(); // category -> (month -> total)
  for (const r of cells) {
    const cat = r.category ?? "Uncategorized";
    const entry = byCat.get(cat) ?? { categoryId: r.categoryId, total: 0, cnt: 0 };
    entry.total += r.total;
    entry.cnt += r.cnt;
    byCat.set(cat, entry);
    if (r.curr !== null) currMap.set(cat, (currMap.get(cat) ?? 0) + r.curr);
    if (r.prev !== null) prevMap.set(cat, (prevMap.get(cat) ?? 0) + r.prev);
    const months = volByCat.get(cat) ?? new Map<string, number>();
    months.set(r.month, (months.get(r.month) ?? 0) + r.total);
    volByCat.set(cat, months);
  }
  const topConverted = [...byCat.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 10)
    .map(([category, v]) => ({
      category,
      categoryId: v.categoryId,
      totalSpent: Number(v.total.toFixed(2)),
      count: v.cnt,
    }));
  // Grand total across ALL categories (not just the top 10) so `share` reflects each
  // category's true share of total spending rather than a share of the top-10 subset.
  const allTotal = [...byCat.values()].reduce((acc, v) => acc + v.total, 0);
  const total = allTotal;

  // A category with nothing in the first half has no growth rate
  const growth = [...currMap.entries()]
    .filter(([cat]) => (prevMap.get(cat) ?? 0) > 0)
    .map(([cat, curr]) => {
      const prev = prevMap.get(cat) ?? 0;
      const pct = ((curr - prev) / prev) * 100;
      return {
        category: cat,
        current: Number(curr.toFixed(2)),
        previous: Number(prev.toFixed(2)),
        growth: Number(pct.toFixed(1)),
      };
    })
    .sort((a, b) => b.growth - a.growth)
    .slice(0, 5);

  // Most volatile: std dev of each category's monthly totals
  const volatile = [...volByCat.entries()]
    .map(([cat, monthMap]) => {
      const vals = [...monthMap.values()];
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance =
        vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
      const std = Math.sqrt(variance);
      const cv = mean > 0 ? (std / mean) * 100 : 0;
      return {
        category: cat,
        std: Number(std.toFixed(2)),
        cv: Number(cv.toFixed(1)),
        mean: Number(mean.toFixed(2)),
      };
    })
    .sort((a, b) => b.cv - a.cv)
    .slice(0, 5);

  return {
    top: topConverted.map((r) => ({
      category: r.category,
      categoryId: r.categoryId,
      totalSpent: r.totalSpent,
      count: r.count,
      share: total > 0 ? Number(((r.totalSpent / total) * 100).toFixed(1)) : 0,
    })),
    total: Number(total.toFixed(2)),
    fastestGrowing: growth,
    mostVolatile: volatile,
    distribution: topConverted.map((r) => ({
      category: r.category,
      share: total > 0 ? Number(((r.totalSpent / total) * 100).toFixed(1)) : 0,
    })),
  };
}

// 2.4 Time Overview – MoM compares current window to the immediately preceding window of SAME length (fixes prior overlap bug)
export async function getTimeOverview(
  userId: string,
  period: Period,
  from: Date,
  to: Date,
  mainCurrency: string,
  walletId?: string,
) {
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    period,
    from,
    to,
    mainCurrency,
    walletId,
  );
  const windowMs = to.getTime() - from.getTime();
  // Previous window of identical duration, abutting current window (no overlap)
  const prevTo = new Date(from.getTime() - 1);
  const prevFrom = new Date(prevTo.getTime() - windowMs);
  const prevSeries = await getIncomeExpenseSeriesFromDigest(
    userId,
    period,
    prevFrom,
    prevTo,
    mainCurrency,
    walletId,
  );
  const sum = (arr: typeof series, key: "income" | "expense" | "net") =>
    arr.reduce(
      (acc, p) =>
        acc + ((p[`${key}Converted` as keyof typeof p] as number) ?? p[key]),
      0,
    );
  const currNet = sum(series, "net"),
    prevNet = sum(prevSeries, "net");
  const change = (previous: number) =>
    previous !== 0 ? Number((((currNet - previous) / Math.abs(previous)) * 100).toFixed(1)) : null;
  const mom = change(prevNet);

  // YoY – same window shifted by exactly 1 year
  const yoyFrom = DateTime.fromJSDate(from).minus({ years: 1 }).toJSDate();
  const yoyTo = DateTime.fromJSDate(to).minus({ years: 1 }).toJSDate();
  const yoySeries = await getIncomeExpenseSeriesFromDigest(
    userId,
    period,
    yoyFrom,
    yoyTo,
    mainCurrency,
    walletId,
  );
  const yoyNet = sum(yoySeries, "net");
  const yoy = change(yoyNet);

  return {
    summaries: series.map((p) => ({
      periodStart: p.periodStart,
      periodEnd: p.periodEnd,
      income: p.incomeConverted ?? p.income,
      expense: p.expenseConverted ?? p.expense,
      net: p.netConverted ?? p.net,
      count: p.count,
    })),
    timeline: series,
    mom,
    yoy,
    currentNet: Number(currNet.toFixed(2)),
    previousNet: Number(prevNet.toFixed(2)),
    yoyNet: Number(yoyNet.toFixed(2)),
  };
}

// 3.1 Spending Analytics
export async function getSpendingAnalytics(
  userId: string,
  from: Date,
  to: Date,
  mainCurrency: string,
  walletId?: string,
) {
  const days = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    "day",
    from,
    to,
    mainCurrency,
    walletId,
  );
  const totalExpense = series.reduce(
    (acc, p) => acc + (p.expenseConverted ?? p.expense),
    0,
  );
  const avgPerDay = totalExpense / days;
  const avgPerWeek = avgPerDay * 7;
  const avgPerMonth = avgPerDay * 30.44;

  const filter = { userId, from, to, currency: mainCurrency, zone: await getTimeZone(userId), walletId, type: "expense" as const };
  // One statement, so the rows are read once and reused. Spikes are expenses above mean + 2*std.
  const [stats] = await query<{
    count: number; mean: number; std: number; min: number; max: number; median: number;
    spikes: { id: string; amount: number; transaction_date: string; description: string | null }[];
  }>(sql`
    with ${rowsCte(filter)},
    summary as (
      select count(*)::int as count, coalesce(avg(amount), 0) as mean, coalesce(stddev_pop(amount), 0) as std,
        coalesce(min(amount), 0) as min, coalesce(max(amount), 0) as max,
        coalesce((array_agg(amount order by amount))[count(*) / 2 + 1], 0) as median
      from rows
    )
    select summary.*, coalesce((
      select json_agg(s) from (
        select id, amount, ${iso("at")} as transaction_date, description
        from rows where amount > summary.mean + 2 * summary.std
          -- rent and the like are large but not unusual
          and not exists (select 1 from rows other where other.id <> rows.id and other.description = rows.description
            and abs(other.amount - rows.amount) <= rows.amount * 0.06)
        order by amount desc limit 10
      ) s), '[]') as spikes
    from summary`);
  const { count, mean, std, min, max, median, spikes } = stats!;

  // Irregular: large gap or unusual category
  const irregular = spikes.slice(0, 5);

  return {
    avgPerDay: Number(avgPerDay.toFixed(2)),
    avgPerWeek: Number(avgPerWeek.toFixed(2)),
    avgPerMonth: Number(avgPerMonth.toFixed(2)),
    median: Number(median.toFixed(2)),
    mean: Number(mean.toFixed(2)),
    std: Number(std.toFixed(2)),
    totalExpense: Number(totalExpense.toFixed(2)),
    distribution: {
      min,
      max,
      median,
      mean: Number(mean.toFixed(2)),
      std: Number(std.toFixed(2)),
    },
    spikes: spikes.map((s) => ({ ...s, amount: Number(s.amount.toFixed(2)) })),
    irregular: irregular.map((s) => ({
      ...s,
      amount: Number(s.amount.toFixed(2)),
    })),
    count,
  };
}

// 3.2 Income Analytics
export async function getIncomeAnalytics(
  userId: string,
  from: Date,
  to: Date,
  mainCurrency: string,
  walletId?: string,
) {
  const zone = await getTimeZone(userId);
  const filter = { userId, from, to, currency: mainCurrency, zone, walletId, type: "income" as const };
  const [stats] = await query<{ count: number; total: number; avg: number; std: number }>(sql`
    with ${rowsCte(filter)}
    select count(*)::int as count, coalesce(sum(amount), 0) as total,
      coalesce(avg(amount), 0) as avg, coalesce(stddev_pop(amount), 0) as std
    from rows`);
  const { count, total: totalIncome, avg, std } = stats!;
  const days = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const frequency = count > 0 ? days / count : 0; // days per income

  // Irregular: income that deviates >2 std
  const irregular = await query<{ amount: number; date: string }>(sql`
    with ${rowsCte(filter)}
    select amount, ${iso("at")} as date from rows
    where abs(amount - ${avg}) > ${2 * std} order by at limit 5`);

  // Stability score: 100 - cv*? Lower cv = more stable
  const cv = avg > 0 ? (std / avg) * 100 : 100;
  const stabilityScore = Math.max(0, Math.min(100, 100 - cv));

  return {
    totalIncome: Number(totalIncome.toFixed(2)),
    count,
    avg: Number(avg.toFixed(2)),
    frequency: Number(frequency.toFixed(1)),
    irregular: irregular.map((r) => ({
      amount: Number(r.amount.toFixed(2)),
      date: r.date,
    })),
    stabilityScore: Number(stabilityScore.toFixed(1)),
    std: Number(std.toFixed(2)),
    cv: Number(cv.toFixed(1)),
  };
}

// 3.3 Cash Flow Analytics
export async function getCashFlowAnalytics(
  userId: string,
  from: Date,
  to: Date,
  mainCurrency: string,
  walletId?: string,
) {
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    "month",
    from,
    to,
    mainCurrency,
    walletId,
  );
  const netFlow = series.map((p) => ({
    periodStart: p.periodStart,
    net: p.netConverted ?? p.net,
  }));
  const avgNet = netFlow.length
    ? netFlow.reduce((acc, p) => acc + p.net, 0) / netFlow.length
    : 0;
  const variance = netFlow.length
    ? netFlow.reduce((acc, p) => acc + (p.net - avgNet) ** 2, 0) /
      netFlow.length
    : 0;
  const std = Math.sqrt(variance);
  // Burn rate: expense per month over the time actually covered (first activity to today at latest)
  const covered = series[0] ? Math.min(to.getTime(), Date.now()) - Math.max(from.getTime(), series[0].periodStart.getTime()) : 0;
  const coveredMonths = Math.max(1, covered / (30.44 * 24 * 60 * 60 * 1000));
  const avgExpense = series.reduce((acc, p) => acc + (p.expenseConverted ?? p.expense), 0) / coveredMonths;
  const currentNetWorth = await getBalanceAtDateFromDigest(
    userId,
    to,
    mainCurrency,
    undefined,
    walletId,
  );
  const monthsOfRunway = avgExpense > 0 ? currentNetWorth / avgExpense : null;

  // Cycles: detect positive/negative months
  const positiveMonths = netFlow.filter((p) => p.net > 0).length;
  const negativeMonths = netFlow.filter((p) => p.net < 0).length;

  return {
    netFlow: netFlow.map((p) => ({ ...p, net: Number(p.net.toFixed(2)) })),
    avgNet: Number(avgNet.toFixed(2)),
    std: Number(std.toFixed(2)),
    burnRate: Number(avgExpense.toFixed(2)),
    runwayMonths:
      monthsOfRunway !== null ? Number(monthsOfRunway.toFixed(1)) : null,
    cycles: {
      positiveMonths,
      negativeMonths,
      total: netFlow.length,
      positiveRatio: netFlow.length
        ? Number(((positiveMonths / netFlow.length) * 100).toFixed(1))
        : 0,
    },
    currentNetWorth: Number(currentNetWorth.toFixed(2)),
  };
}

// 3.4 Behavioral Analytics – payday is user-configurable; if not set, payday stats are not calculated
export async function getBehavioralAnalytics(
  userId: string,
  from: Date,
  to: Date,
  walletId?: string,
  payday?: number | null,
  mainCurrency = "USD",
) {
  const zone = await getTimeZone(userId);
  const filter = { userId, from, to, currency: mainCurrency, zone, walletId };

  // A day counts as payday only in months where income actually arrived on it.
  // A payday past the end of a short month falls on its last day.
  const buckets = await query<{ hour: number; day: number; isPayday: boolean; count: number; total: number }>(sql`
    with ${rowsCte(filter)},
    marked as (
      select *, to_char(local, 'YYYY-MM') as month,
        extract(day from local) = least(${payday ?? 0}::int, extract(day from date_trunc('month', local) + interval '1 month - 1 day')::int) as on_day
      from rows
    ),
    paid as (select distinct month from marked where on_day and type = 'income')
    select extract(hour from local)::int as hour, extract(dow from local)::int as day,
      (on_day and month in (select month from paid)) as "isPayday",
      count(*)::int as count, sum(amount) as total
    from marked where type = 'expense' group by 1, 2, 3`);

  const byHour = Array.from({ length: 24 }, () => 0);
  const byHourCount = Array.from({ length: 24 }, () => 0);
  const weekday = Array.from({ length: 7 }, () => 0); // 0 Sun
  const weekend = { count: 0, total: 0 };
  const weekdayT = { count: 0, total: 0 };
  let paydayCount = 0,
    paydayTotal = 0,
    nonPaydayCount = 0,
    nonPaydayTotal = 0,
    totalTransactions = 0;

  for (const b of buckets) {
    totalTransactions += b.count;
    byHour[b.hour]! += b.total;
    byHourCount[b.hour]! += b.count;
    weekday[b.day]! += b.total;
    const week = b.day === 0 || b.day === 6 ? weekend : weekdayT;
    week.count += b.count;
    week.total += b.total;
    if (b.isPayday) {
      paydayCount += b.count;
      paydayTotal += b.total;
    } else {
      nonPaydayCount += b.count;
      nonPaydayTotal += b.total;
    }
  }

  return {
    byHour: byHour.map((total, hour) => ({
      hour,
      total: Number(total.toFixed(2)),
      count: byHourCount[hour]!,
    })),
    byWeekday: weekday.map((total, day) => ({
      day,
      total: Number(total.toFixed(2)),
    })),
    weekdayVsWeekend: {
      weekday: {
        count: weekdayT.count,
        total: Number(weekdayT.total.toFixed(2)),
        avg: weekdayT.count
          ? Number((weekdayT.total / weekdayT.count).toFixed(2))
          : 0,
      },
      weekend: {
        count: weekend.count,
        total: Number(weekend.total.toFixed(2)),
        avg: weekend.count
          ? Number((weekend.total / weekend.count).toFixed(2))
          : 0,
      },
      ratio:
        weekdayT.total > 0
          ? Number(((weekend.total / weekdayT.total) * 100).toFixed(1))
          : 0,
    },
    payday:
      payday == null
        ? null
        : {
          payday: {
            count: paydayCount,
            total: Number(paydayTotal.toFixed(2)),
            avg: paydayCount
              ? Number((paydayTotal / paydayCount).toFixed(2))
              : 0,
          },
          nonPayday: {
            count: nonPaydayCount,
            total: Number(nonPaydayTotal.toFixed(2)),
            avg: nonPaydayCount
              ? Number((nonPaydayTotal / nonPaydayCount).toFixed(2))
              : 0,
          },
          day: payday,
        },
    totalTransactions,
    ...(await dayPatterns(filter, payday ?? null)),
  };
}

const AFTER_PAY_DAYS = 7;

/**
 * Patterns counted per day rather than per purchase, over the days of the period so far that came after the first entry:
 * days with no spending at all, a weekend day against a weekday, and the week after pay against the rest.
 * Bills paid by a recurring item are left out: they fall on fixed dates, so they say nothing about habits.
 * Payday is the chosen day of the month in months where income came then; without one, each month's biggest
 * income counts if it is at least half the biggest of the period, so a refund doesn't pass for pay.
 */
async function dayPatterns(filter: Filter, payday: number | null) {
  const rows = await query<{ day: string; spent: number | null; income: number | null }>(sql`
    with ${rowsCte(filter)}
    select to_char(local, 'YYYY-MM-DD') as day,
      sum(amount) filter (where type = 'expense' and recurring_id is null) as spent,
      max(amount) filter (where type = 'income') as income
    from rows group by 1`);
  const byDay = new Map(rows.map((r) => [r.day, r]));

  // Days before anything was entered aren't days without spending, so counting starts at the first entry ever
  const [started] = await query<{ first: string | null }>(sql`
    select to_char(min(${localTime(transactions.transaction_date, filter.zone)}), 'YYYY-MM-DD') as first from ${transactions}
    where ${and(eq(transactions.userId, filter.userId), filter.walletId ? eq(transactions.walletId, filter.walletId) : undefined)}`);
  if (!started?.first) return { noSpend: null, weekend: null, afterPay: null };
  const periodStart = DateTime.fromJSDate(filter.from, { zone: filter.zone }).startOf("day");
  const firstEntry = DateTime.fromISO(started.first, { zone: filter.zone });
  const first = firstEntry > periodStart ? firstEntry : periodStart;
  const last = DateTime.fromJSDate(new Date(Math.min(filter.to.getTime(), Date.now())), { zone: filter.zone }).startOf("day");
  const days: { date: DateTime; spent: number }[] = [];
  for (let date = first; date <= last; date = date.plus({ days: 1 })) days.push({ date, spent: byDay.get(date.toISODate()!)?.spent ?? 0 });
  if (!days.length) return { noSpend: null, weekend: null, afterPay: null };

  let streak = 0;
  let longest = 0;
  for (const d of days) {
    streak = d.spent > 0 ? 0 : streak + 1;
    longest = Math.max(longest, streak);
  }

  const perDay = (list: typeof days) => (list.length ? Number((list.reduce((sum, d) => sum + d.spent, 0) / list.length).toFixed(2)) : 0);
  const weekendDays = days.filter((d) => d.date.weekday >= 6);
  const weekDays = days.filter((d) => d.date.weekday <= 5);

  const incomes = rows.filter((r) => (r.income ?? 0) > 0);
  const biggest = Math.max(0, ...incomes.map((r) => r.income!));
  const payDays = new Map<string, string>();
  for (const r of incomes) {
    const month = r.day.slice(0, 7);
    const date = DateTime.fromISO(r.day);
    const onPayday = payday !== null && date.day === Math.min(payday, date.daysInMonth!);
    const looksLikePay = payday === null && r.income! >= biggest / 2 && (!payDays.has(month) || (byDay.get(payDays.get(month)!)!.income ?? 0) < r.income!);
    if (onPayday || looksLikePay) payDays.set(month, r.day);
  }
  const starts = [...payDays.values()].map((d) => DateTime.fromISO(d, { zone: filter.zone }));
  const afterPay = (date: DateTime) => starts.some((start) => date >= start && date < start.plus({ days: AFTER_PAY_DAYS }));
  const paid = days.filter((d) => afterPay(d.date));

  return {
    noSpend: { days: days.filter((d) => d.spent <= 0).length, of: days.length, longest },
    weekend: weekendDays.length && weekDays.length ? { perDay: perDay(weekendDays), weekdayPerDay: perDay(weekDays) } : null,
    afterPay: paid.length && paid.length < days.length ? { perDay: perDay(paid), restPerDay: perDay(days.filter((d) => !afterPay(d.date))), payDays: starts.length } : null,
  };
}

// 3.5 Financial health: plain measures over complete months, and a score that is their equal-weight average
const MIN_HEALTH_MONTHS = 3;

// The value of each measure that earns 0 points and the one that earns 100; linear in between
const SCORE_RANGES = {
  savingsRate: [0, 20], // percent of income kept
  cushionMonths: [0, 6],
  monthsInBlack: [0, 100], // percent of months
  spendingVariation: [60, 10], // percent; lower is better
} as const;

type Measure = keyof typeof SCORE_RANGES;

const points = (measure: Measure, value: number) => {
  const [worst, best] = SCORE_RANGES[measure];
  return Math.round(Math.max(0, Math.min(1, (value - worst) / (best - worst))) * 100);
};

/** The measures and score over some complete months, with the money held at the end of them. */
function measureHealth(months: { income: number; expense: number }[], balance: number) {
  const income = months.reduce((sum, m) => sum + m.income, 0);
  const expense = months.reduce((sum, m) => sum + m.expense, 0);
  const mean = expense / months.length;
  const std = Math.sqrt(months.reduce((sum, m) => sum + (m.expense - mean) ** 2, 0) / months.length);
  const sorted = months.map((m) => m.expense).sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  const typical = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  const round = (value: number) => Number(value.toFixed(1));

  const measures = {
    savingsRate: income > 0 ? round(((income - expense) / income) * 100) : null,
    cushionMonths: typical > 0 ? round(Math.max(0, balance) / typical) : null,
    monthsInBlack: months.filter((m) => m.income > m.expense).length,
    spendingVariation: mean > 0 ? round((std / mean) * 100) : null,
    typicalMonthlySpending: Number(typical.toFixed(2)),
  };

  // A measure that can't be calculated is left out, except that spending with no income saves nothing
  const scores: Record<Measure, number | null> = {
    savingsRate: measures.savingsRate !== null ? points("savingsRate", measures.savingsRate) : expense > 0 ? 0 : null,
    cushionMonths: measures.cushionMonths !== null ? points("cushionMonths", measures.cushionMonths) : null,
    monthsInBlack: points("monthsInBlack", (measures.monthsInBlack / months.length) * 100),
    spendingVariation: measures.spendingVariation !== null ? points("spendingVariation", measures.spendingVariation) : null,
  };
  const available = Object.values(scores).filter((value) => value !== null);
  const score = Math.round(available.reduce((sum, value) => sum + value, 0) / available.length);

  return { measures, scores, score };
}

// Each score looks at this many complete months, and this many scores are kept
const HEALTH_WINDOW = 6;
const HEALTH_HISTORY = 12;

export async function getFinancialHealthIndicators(userId: string, mainCurrency: string, walletId?: string) {
  const zone = await getTimeZone(userId);
  const [activity] = await query<{ first: string | null }>(sql`
    select to_char(min(day), 'YYYY-MM-DD') as first from wallet_digest
    where user_id = ${userId} and count <> 0 ${walletId ? sql`and wallet_id = ${walletId}` : sql``}`);

  // A month counts when it is over and starts no earlier than the first record
  const complete: DateTime[] = [];
  if (activity?.first) {
    const first = DateTime.fromISO(activity.first, { zone: "utc" });
    const thisMonth = DateTime.fromJSDate(dayOf(new Date(), zone), { zone: "utc" }).startOf("month");
    let month = DateTime.max(
      first.startOf("month") < first ? first.startOf("month").plus({ months: 1 }) : first,
      thisMonth.minus({ months: HEALTH_HISTORY + HEALTH_WINDOW - 1 }),
    );
    for (; month < thisMonth; month = month.plus({ months: 1 })) complete.push(month);
  }

  const base = { currency: mainCurrency, requiredMonths: MIN_HEALTH_MONTHS };
  if (complete.length < MIN_HEALTH_MONTHS) return { ...base, history: [] };

  // Midday in the user's own zone, so the instant reads back as that calendar day in every zone
  const localNoon = (month: DateTime, day: number) => DateTime.fromObject({ year: month.year, month: month.month, day, hour: 12 }, { zone }).toJSDate();
  const monthEnd = (month: DateTime) => localNoon(month, month.daysInMonth!);
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    "month",
    localNoon(complete[0]!, 1),
    monthEnd(complete[complete.length - 1]!),
    mainCurrency,
    walletId,
  );
  const byMonth = new Map(series.map((p) => [p.periodStart.toISOString().slice(0, 7), p]));
  const months = complete.map((month) => {
    const point = byMonth.get(month.toFormat("yyyy-MM"));
    return { income: point?.incomeConverted ?? 0, expense: point?.expenseConverted ?? 0 };
  });

  const ends = complete.map((_, i) => i).slice(MIN_HEALTH_MONTHS - 1).slice(-HEALTH_HISTORY);
  const history = await Promise.all(ends.map(async (i) => {
    const counted = months.slice(Math.max(0, i + 1 - HEALTH_WINDOW), i + 1);
    const balance = await getBalanceAtDateFromDigest(userId, monthEnd(complete[i]!), mainCurrency, undefined, walletId);
    return { month: complete[i]!.toFormat("yyyy-MM"), months: counted.length, ...measureHealth(counted, balance) };
  }));

  return { ...base, history };
}
