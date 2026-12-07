import db from "@/server/db";
import { wallets } from "@/server/db/wallet";
import { transactions } from "@/server/db/transaction";
import { categories } from "@/server/db/category";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { getCurrentExchangeRate } from "./wallets";
import {
  getIncomeExpenseSeriesFromDigest,
  getBalanceAtDateFromDigest,
  type Period,
} from "./digest";

// Cached FX conversion helper for transaction-scan-based analytics.
// Resolves one rate per currency per request and converts a raw amount to mainCurrency.
const _rateCache = new Map<string, number>();
export async function getConversionRate(
  fromCurrency: string,
  toCurrency: string,
): Promise<number> {
  if (fromCurrency === toCurrency) return 1;
  const cacheKey = `${fromCurrency}->${toCurrency}`;
  const cached = _rateCache.get(cacheKey);
  if (cached !== undefined) return cached;
  try {
    const { rate } = await getCurrentExchangeRate(fromCurrency, toCurrency);
    _rateCache.set(cacheKey, rate);
    return rate;
  } catch {
    return 1;
  }
}

// 2.1 Global Financial Snapshot
export async function getGlobalSnapshot(
  userId: string,
  mainCurrency: string,
  from: Date,
  to: Date,
) {
  const netWorth = await getBalanceAtDateFromDigest(userId, to, mainCurrency);
  const series = await getIncomeExpenseSeriesFromDigest(
    userId,
    "month",
    from,
    to,
    mainCurrency,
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
    where: eq(wallets.userId, userId),
    orderBy: (w, { asc }) => [asc(w.name)],
  });
  const rateCache = new Map<string, number>();
  async function getRate(from: string): Promise<number> {
    if (from === mainCurrency) return 1;
    if (rateCache.has(from)) return rateCache.get(from)!;
    try {
      const { rate } = await getCurrentExchangeRate(from, mainCurrency);
      rateCache.set(from, rate);
      return rate;
    } catch {
      return 1;
    }
  }
  let total = 0;
  const withConverted = await Promise.all(
    allWallets.map(async (w) => {
      const rate = await getRate(w.currency);
      const conv = Number(w.balance) * rate;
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
      balance: Number(w.balance),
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
  const baseWhere = and(
    eq(transactions.userId, userId),
    eq(transactions.type, "expense"),
    gte(transactions.transaction_date, from),
    lte(transactions.transaction_date, to),
    walletId ? eq(transactions.walletId, walletId) : undefined,
  );
  // Fetch per-category, per-currency totals so we can convert each into the user's main currency.
  // NOTE: we deliberately do NOT limit() in SQL here. Grouping is per (category, currency)
  // and a category may span several wallet currencies. Limiting rows before aggregation
  // would drop legitimate top categories and rank by raw (unconverted) totals. Instead we
  // fetch all rows, convert per-currency subtotals to the user's main currency, aggregate
  // per category, then take the true top 10.
  const topRows = await db
    .select({
      category: categories.name,
      categoryId: categories.id,
      currency: wallets.currency,
      totalSpent: sql<string>`sum(${transactions.amount}::numeric)`.as(
        "totalSpent",
      ),
      cnt: sql<number>`count(*)`.as("cnt"),
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(baseWhere)
    .groupBy(categories.id, categories.name, wallets.currency);

  // Aggregate converted amounts per category (a single category may span multiple wallet currencies).
  const byCat = new Map<
    string,
    { categoryId: string | null; total: number; cnt: number }
  >();
  for (const r of topRows) {
    const cat = r.category ?? "Uncategorized";
    const rate = await getConversionRate(
      r.currency ?? mainCurrency,
      mainCurrency,
    );
    const entry = byCat.get(cat) ?? {
      categoryId: r.categoryId,
      total: 0,
      cnt: 0,
    };
    entry.total += Number(r.totalSpent ?? 0) * rate;
    entry.cnt += Number(r.cnt ?? 0);
    byCat.set(cat, entry);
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

  // Fastest growing: split the SELECTED window in half — current = second half, previous = first half.
  // This mirrors the MoM logic in getTimeOverview and avoids the old hardcoded 30-day split that
  // inverted/emptied the "previous" window for ranges shorter than 30 days.
  const spanMs = to.getTime() - from.getTime();
  const mid = new Date(from.getTime() + spanMs / 2);
  const currWhere = and(
    eq(transactions.userId, userId),
    eq(transactions.type, "expense"),
    gte(transactions.transaction_date, mid),
    lte(transactions.transaction_date, to),
    walletId ? eq(transactions.walletId, walletId) : undefined,
  );
  const prevWhere = and(
    eq(transactions.userId, userId),
    eq(transactions.type, "expense"),
    gte(transactions.transaction_date, from),
    lte(transactions.transaction_date, mid),
    walletId ? eq(transactions.walletId, walletId) : undefined,
  );
  const currRows = await db
    .select({
      category: categories.name,
      currency: wallets.currency,
      total: sql<string>`sum(${transactions.amount}::numeric)`.as("total"),
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(currWhere)
    .groupBy(categories.name, wallets.currency);
  const prevRows = await db
    .select({
      category: categories.name,
      currency: wallets.currency,
      total: sql<string>`sum(${transactions.amount}::numeric)`.as("total"),
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(prevWhere)
    .groupBy(categories.name, wallets.currency);

  const sumConverted = async (rows: typeof currRows) => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const cat = r.category ?? "Uncategorized";
      const rate = await getConversionRate(
        r.currency ?? mainCurrency,
        mainCurrency,
      );
      map.set(cat, (map.get(cat) ?? 0) + Number(r.total ?? 0) * rate);
    }
    return map;
  };
  const [currMap, prevMap] = await Promise.all([
    sumConverted(currRows),
    sumConverted(prevRows),
  ]);

  const growth = [...currMap.entries()]
    .map(([cat, curr]) => {
      const prev = prevMap.get(cat) ?? 0;
      const pct = prev > 0 ? ((curr - prev) / prev) * 100 : curr > 0 ? 100 : 0;
      return {
        category: cat,
        current: Number(curr.toFixed(2)),
        previous: Number(prev.toFixed(2)),
        growth: Number(pct.toFixed(1)),
      };
    })
    .sort((a, b) => b.growth - a.growth)
    .slice(0, 5);

  // Most volatile: std dev per category over the selected window bucketed by month.
  const monthly = await db
    .select({
      category: categories.name,
      month:
        sql<string>`to_char(${transactions.transaction_date}, 'YYYY-MM')`.as(
          "month",
        ),
      currency: wallets.currency,
      total: sql<string>`sum(${transactions.amount}::numeric)`.as("total"),
    })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, "expense"),
        gte(transactions.transaction_date, from),
        lte(transactions.transaction_date, to),
        walletId ? eq(transactions.walletId, walletId) : undefined,
      ),
    )
    .groupBy(
      categories.name,
      wallets.currency,
      sql`to_char(${transactions.transaction_date}, 'YYYY-MM')`,
    );
  const volByCat = new Map<string, Map<string, number>>(); // category -> (month -> converted total)
  for (const r of monthly) {
    const c = r.category ?? "Uncategorized";
    const rate = await getConversionRate(
      r.currency ?? mainCurrency,
      mainCurrency,
    );
    const monthMap = volByCat.get(c) ?? new Map<string, number>();
    monthMap.set(
      r.month,
      (monthMap.get(r.month) ?? 0) + Number(r.total ?? 0) * rate,
    );
    volByCat.set(c, monthMap);
  }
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
  const mom =
    prevNet !== 0
      ? ((currNet - prevNet) / Math.abs(prevNet)) * 100
      : currNet > 0
        ? 100
        : currNet < 0
          ? -100
          : 0;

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
  const yoy = yoyNet !== 0 ? ((currNet - yoyNet) / Math.abs(yoyNet)) * 100 : 0;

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
    mom: Number(mom.toFixed(1)),
    yoy: Number(yoy.toFixed(1)),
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

  // Distribution — fetch amounts WITH wallet currency and convert to main currency,
  // so multi-currency users get meaningful means/medians/stddev instead of raw-currency sums.
  const rawAmounts = await db
    .select({
      id: transactions.id,
      amount: transactions.amount,
      transaction_date: transactions.transaction_date,
      description: transactions.description,
      currency: wallets.currency,
    })
    .from(transactions)
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, "expense"),
        gte(transactions.transaction_date, from),
        lte(transactions.transaction_date, to),
        walletId ? eq(transactions.walletId, walletId) : undefined,
      ),
    );

  const convertedRows = await Promise.all(
    rawAmounts.map(async (r) => {
      const fromCurrency = r.currency ?? mainCurrency;
      const rate = await getConversionRate(fromCurrency, mainCurrency);
      return { ...r, amount: Number(r.amount ?? 0) * rate };
    }),
  );

  const sorted = [...convertedRows].map((r) => r.amount).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : 0;
  const mean = sorted.length
    ? sorted.reduce((a, b) => a + b, 0) / sorted.length
    : 0;

  // Spikes: expense > mean + 2*std
  const variance = sorted.length
    ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length
    : 0;
  const std = Math.sqrt(variance);
  const threshold = mean + 2 * std;
  const spikes = convertedRows
    .filter((r) => r.amount > threshold)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10)
    .map((r) => ({
      id: r.id,
      amount: r.amount,
      transaction_date: r.transaction_date,
      description: r.description,
    }));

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
      min: sorted[0] ?? 0,
      max: sorted[sorted.length - 1] ?? 0,
      median,
      mean: Number(mean.toFixed(2)),
      std: Number(std.toFixed(2)),
    },
    spikes: spikes.map((s) => ({ ...s, amount: Number(s.amount.toFixed(2)) })),
    irregular: irregular.map((s) => ({
      ...s,
      amount: Number(s.amount.toFixed(2)),
    })),
    count: convertedRows.length,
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
  const rawIncomes = await db
    .select({
      amount: transactions.amount,
      transaction_date: transactions.transaction_date,
      currency: wallets.currency,
    })
    .from(transactions)
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, "income"),
        gte(transactions.transaction_date, from),
        lte(transactions.transaction_date, to),
        walletId ? eq(transactions.walletId, walletId) : undefined,
      ),
    )
    .orderBy(transactions.transaction_date);
  const incomes = await Promise.all(
    rawIncomes.map(async (r) => {
      const fromCurrency = r.currency ?? mainCurrency;
      const rate = await getConversionRate(fromCurrency, mainCurrency);
      return { ...r, amount: Number(r.amount ?? 0) * rate };
    }),
  );
  const amounts = incomes.map((r) => Number(r.amount));
  const totalIncome = amounts.reduce((a, b) => a + b, 0);
  const avg = amounts.length ? totalIncome / amounts.length : 0;
  const days = Math.max(
    1,
    Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)),
  );
  const frequency = amounts.length > 0 ? days / amounts.length : 0; // days per income

  // Salary detection: recurring monthly income on same calendar day with stable amount.
  // Groups by exact day, requires income on that day in at least 2 distinct months and low variance (<25% CV).
  const byDay = new Map<number, { amounts: number[]; months: Set<string> }>();
  for (const r of incomes) {
    if (!r.transaction_date) continue;
    const d = new Date(r.transaction_date);
    const day = d.getDate();
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const entry = byDay.get(day) ?? { amounts: [], months: new Set<string>() };
    entry.amounts.push(Number(r.amount));
    entry.months.add(monthKey);
    byDay.set(day, entry);
  }
  const candidates = [...byDay.entries()]
    .filter(([, v]) => v.months.size >= 2 && v.amounts.length >= 2)
    .map(([day, v]) => {
      const mean = v.amounts.reduce((a, b) => a + b, 0) / v.amounts.length;
      const variance =
        v.amounts.reduce((acc, x) => acc + (x - mean) ** 2, 0) /
        v.amounts.length;
      const std = Math.sqrt(variance);
      const cv = mean > 0 ? std / mean : 1;
      return {
        day,
        distinctMonths: v.months.size,
        count: v.amounts.length,
        cv,
        mean,
      };
    })
    .filter((c) => c.cv < 0.25) // stable amount
    .sort(
      (a, b) =>
        b.distinctMonths - a.distinctMonths || a.cv - b.cv || a.day - b.day,
    )
    .slice(0, 3);
  const salaryDays = candidates.map((c) => c.day).sort((a, b) => a - b);
  const isSalaryDetected = salaryDays.length > 0;
  const salaryPattern = salaryDays;

  // Irregular: income that deviates >2 std
  const variance = amounts.length
    ? amounts.reduce((acc, v) => acc + (v - avg) ** 2, 0) / amounts.length
    : 0;
  const std = Math.sqrt(variance);
  const irregular = incomes
    .filter((r) => Math.abs(Number(r.amount) - avg) > 2 * std)
    .slice(0, 5);

  // Stability score: 100 - cv*? Lower cv = more stable
  const cv = avg > 0 ? (std / avg) * 100 : 100;
  const stabilityScore = Math.max(0, Math.min(100, 100 - cv));

  return {
    totalIncome: Number(totalIncome.toFixed(2)),
    count: amounts.length,
    avg: Number(avg.toFixed(2)),
    frequency: Number(frequency.toFixed(1)),
    salaryDetected: isSalaryDetected,
    salaryPattern,
    irregular: irregular.map((r) => ({
      amount: Number(Number(r.amount).toFixed(2)),
      date: r.transaction_date,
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
  // Burn rate: avg monthly expense
  const avgExpense = series.length
    ? series.reduce((acc, p) => acc + (p.expenseConverted ?? p.expense), 0) /
      series.length
    : 0;
  const currentNetWorth = await getBalanceAtDateFromDigest(
    userId,
    to,
    mainCurrency,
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
  const rawRows = await db
    .select({
      amount: transactions.amount,
      transaction_date: transactions.transaction_date,
      type: transactions.type,
      currency: wallets.currency,
    })
    .from(transactions)
    .leftJoin(wallets, eq(transactions.walletId, wallets.id))
    .where(
      and(
        eq(transactions.userId, userId),
        gte(transactions.transaction_date, from),
        lte(transactions.transaction_date, to),
        walletId ? eq(transactions.walletId, walletId) : undefined,
      ),
    );

  // Convert each row's amount into main currency so multi-wallet/multi-currency users
  // get meaningful hourly/weekday/payday aggregates instead of raw-currency sums.
  const rows = await Promise.all(
    rawRows.map(async (r) => {
      const fromCurrency = r.currency ?? mainCurrency;
      const rate = await getConversionRate(fromCurrency, mainCurrency);
      return { ...r, amount: Number(r.amount ?? 0) * rate };
    }),
  );

  const byHour = Array.from({ length: 24 }, () => 0);
  const byHourCount = Array.from({ length: 24 }, () => 0);
  const weekday = Array.from({ length: 7 }, () => 0); // 0 Sun
  const weekend = { count: 0, total: 0 };
  const weekdayT = { count: 0, total: 0 };
  let paydayCount = 0,
    paydayTotal = 0,
    nonPaydayCount = 0,
    nonPaydayTotal = 0;

  // Income-anchored payday: a calendar day is only considered "payday"
  // if you actually received income on that day that month. This fixes
  // "I got paid Jan 10 but not Feb 10" — Feb 10 won't be counted as payday.
  const paydayMonths = new Set<string>();
  if (payday != null) {
    for (const r of rows) {
      if (r.type !== "income" || !r.transaction_date) continue;
      const d = new Date(r.transaction_date);
      const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const isPaydayIncome = d.getDate() === payday || (payday > dim && d.getDate() === dim);
      if (isPaydayIncome) paydayMonths.add(`${d.getFullYear()}-${d.getMonth()}`);
    }
  }

  for (const r of rows) {
    if (!r.transaction_date) continue;
    const d = new Date(r.transaction_date);
    const h = d.getHours();
    const amount = Number(r.amount);
    byHour[h]! += amount;
    byHourCount[h]! += 1;
    const day = d.getDay();
    weekday[day]! += amount;
    const isWeekend = day === 0 || day === 6;
    if (isWeekend) {
      weekend.count += 1;
      weekend.total += amount;
    } else {
      weekdayT.count += 1;
      weekdayT.total += amount;
    }
    if (payday != null) {
      const daysInMonth = new Date(
        d.getFullYear(),
        d.getMonth() + 1,
        0,
      ).getDate();
      const matchesDay = d.getDate() === payday || (payday > daysInMonth && d.getDate() === daysInMonth);
      const isPayday = matchesDay && paydayMonths.has(`${d.getFullYear()}-${d.getMonth()}`);
      if (isPayday) {
        paydayCount += 1;
        paydayTotal += amount;
      } else {
        nonPaydayCount += 1;
        nonPaydayTotal += amount;
      }
    }
  }

  // Emotional spending: large spikes on Fri/Sat evening (18-23) or after payday
  const emotional = rows
    .filter((r) => {
      if (!r.transaction_date || r.type !== "expense") return false;
      const d = new Date(r.transaction_date);
      const h = d.getHours();
      const day = d.getDay();
      const amount = Number(r.amount);
      const isEveningWeekend = (day === 5 || day === 6) && h >= 18;
      return isEveningWeekend && amount > 100;
    })
    .slice(0, 10);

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
    emotionalSpending: emotional.map((r) => ({
      amount: Number(r.amount),
      date: r.transaction_date,
      type: r.type,
    })),
    totalTransactions: rows.length,
  };
}

// 3.5 Financial Health Indicators – parallelized to avoid 4x sequential DB round-trips
export async function getFinancialHealthIndicators(
  userId: string,
  from: Date,
  to: Date,
  mainCurrency: string,
  walletId?: string,
) {
  const [spending, income, cash, global] = await Promise.all([
    getSpendingAnalytics(userId, from, to, mainCurrency, walletId),
    getIncomeAnalytics(userId, from, to, mainCurrency, walletId),
    getCashFlowAnalytics(userId, from, to, mainCurrency, walletId),
    getGlobalSnapshot(userId, mainCurrency, from, to),
  ]);

  // Stability: inverse of expense volatility
  const stabilityScore = Math.max(
    0,
    Math.min(100, 100 - (spending.std / (spending.mean || 1)) * 50),
  );
  // Savings consistency: how many months were positive
  const savingsConsistency = cash.cycles.positiveRatio;
  // Expense volatility: cv
  const expenseVolatility = Math.min(
    100,
    (spending.std / (spending.mean || 1)) * 100,
  );
  const expenseVolatilityScore = 100 - Math.min(100, expenseVolatility);
  // Budget discipline: savingsRate + positive months
  const budgetDiscipline = (global.savingsRate + savingsConsistency) / 2;

  return {
    financialStabilityScore: Number(stabilityScore.toFixed(1)),
    savingsConsistencyScore: Number(savingsConsistency.toFixed(1)),
    expenseVolatilityScore: Number(expenseVolatilityScore.toFixed(1)),
    budgetDisciplineScore: Number(
      Math.max(0, Math.min(100, budgetDiscipline)).toFixed(1),
    ),
    overall: Number(
      (
        (stabilityScore +
          savingsConsistency +
          expenseVolatilityScore +
          budgetDiscipline) /
        4
      ).toFixed(1),
    ),
    details: { spending, income, cash, global },
  };
}
