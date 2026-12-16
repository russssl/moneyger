import { Hono } from "hono";
import { partAmount, partCategory, splitsOf } from "../services/splits";
import { transactionSplits } from "@/server/db/transactionSplit";
import { type AuthVariables } from "../authenticate";
import { authenticated, getUserData } from "../authenticate";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { transactions } from "@/server/db/transaction";
import { categories } from "@/server/db/category";
import { wallets } from "@/server/db/wallet";
import { user as userTable } from "@/server/db/user";
import { and, eq, sql, gte, inArray, lte } from "drizzle-orm";
import db from "@/server/db";
import { getNetWorthForMonth } from "../services/spendingsService";
import { calculateWalletTrends } from "../services/wallets";
import * as Analytics from "../services/analyticsService";
import { getMonthlyWalletValues, getTimeZone } from "../services/digest";
import { localTime, wallClock } from "../services/timezone";
import { getConverter, rateInto, savedAmount } from "../services/rates";
import { scheduledSet, type PastExpense, type Rule } from "../services/forecast";
import { recurring } from "@/server/db/recurring";
import { isNull } from "drizzle-orm";
import { transactionRates } from "@/server/db/transactionRate";

const statsRouter = new Hono<AuthVariables>();

statsRouter.get("/net-worth", authenticated, async (c) => {
  const { user } = await getUserData(c);

  // Return net worth for the last 12 months (UTC to avoid timezone off-by-one)
  const now = wallClock(new Date(), await getTimeZone(user.id));
  const months: Date[] = [];
  for (let i = 11; i >= 0; i--) {
    months.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)));
  }
  const currency = user.currency ?? "USD";
  const byWallet = await getMonthlyWalletValues(user.id, months, currency);
  const points = await Promise.all(
    months.map(async (d, i) => {
      const netWorth = await getNetWorthForMonth(
        user.id,
        d.getUTCMonth(),
        d.getUTCFullYear(),
        currency,
      );
      return { month: d.toISOString().slice(0, 7), netWorth, wallets: byWallet[i]! };
    }),
  );

  return c.json(points);
});

// Money in and out of each wallet by category, for the flow graph
statsRouter.get(
  "/flows",
  authenticated,
  zValidator("query", z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), walletId: z.string().optional() })),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";

    const rows = await db
      .select({
        walletId: wallets.id,
        walletName: wallets.name,
        type: transactions.type,
        category: categories.name,
        amount: sql<string>`sum(${partAmount})`,
      })
      .from(transactions)
      .innerJoin(wallets, eq(transactions.walletId, wallets.id))
      .leftJoin(transactionSplits, splitsOf)
      .leftJoin(categories, eq(categories.id, partCategory))
      .leftJoin(transactionRates, rateInto(currency))
      .where(and(
        eq(transactions.userId, user.id),
        inArray(transactions.type, ["income", "expense"]),
        gte(transactions.transaction_date, from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)),
        lte(transactions.transaction_date, to ?? new Date()),
        walletId ? eq(transactions.walletId, walletId) : undefined,
      ))
      .groupBy(wallets.id, wallets.name, transactions.type, categories.name);

    return c.json({
      currency,
      wallets: [...new Map(rows.map((r) => [r.walletId, { id: r.walletId, name: r.walletName }])).values()],
      flows: rows.map((r) => ({ walletId: r.walletId, type: r.type, category: r.category ?? "Uncategorized", amount: Number(Number(r.amount).toFixed(2)) })),
    });
  },
);

statsRouter.get(
  "/spendings",
  authenticated,
  zValidator(
    "query",
    z.object({
      startDate: z.coerce.date().optional(),
      endDate: z.coerce.date().optional(),
      walletId: z.string().optional(),
      category: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { startDate, endDate, walletId, category } = c.req.valid("query");
    const mainCurrency = user.currency ?? "USD";

    // Group by category AND wallet currency so we can convert totals to the user's main currency
    const spendingData = await db
      .select({
        category: categories.name,
        currency: wallets.currency,
        totalSpent: sql<number>`sum(${partAmount})`.as("totalSpent"),
      })
      .from(transactions)
      .leftJoin(transactionRates, rateInto(mainCurrency))
      .leftJoin(transactionSplits, splitsOf)
      .leftJoin(categories, eq(categories.id, partCategory))
      .leftJoin(wallets, eq(transactions.walletId, wallets.id))
      .where(
        and(
          eq(transactions.userId, user.id),
          eq(transactions.type, "expense"),
          startDate
            ? gte(transactions.transaction_date, new Date(startDate))
            : undefined,
          endDate
            ? lte(transactions.transaction_date, new Date(endDate))
            : undefined,
          walletId ? eq(transactions.walletId, walletId) : undefined,
          category ? sql`${partCategory} = ${category}` : undefined,
        ),
      )
      .groupBy(categories.id, categories.name, wallets.currency);

    // Convert each per-currency total into main currency, then aggregate back per category
    const converted = new Map<string, number>();
    for (const row of spendingData) {
      const cat = row.category ?? "Uncategorized";
      converted.set(
        cat,
        (converted.get(cat) ?? 0) + Number(row.totalSpent ?? 0),
      );
    }

    const result = Array.from(converted, ([category, totalSpent]) => ({
      category,
      totalSpent: Number(totalSpent.toFixed(2)),
    }));
    return c.json(result);
  },
);

statsRouter.get(
  "/trends",
  authenticated,
  zValidator(
    "query",
    z.object({ days: z.coerce.number().min(1).max(365).default(30) }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { days } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const trends = await calculateWalletTrends(user.id, currency, days);
    return c.json(trends);
  },
);

// 2.1 Global Financial Snapshot
statsRouter.get(
  "/snapshot",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    const data = await Analytics.getGlobalSnapshot(user.id, currency, f, t, walletId);
    return c.json(data);
  },
);

// 2.2 Wallet Overview
statsRouter.get("/wallets", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const currency = user.currency ?? "USD";
  return c.json(await Analytics.getWalletOverview(user.id, currency));
});

// 2.3 Category Overview
statsRouter.get(
  "/categories",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    return c.json(
      await Analytics.getCategoryOverview(user.id, f, t, walletId, currency),
    );
  },
);

// 2.4 Time Overview
statsRouter.get(
  "/time",
  authenticated,
  zValidator(
    "query",
    z.object({
      period: z.enum(["day", "week", "month"]).default("month"),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { period, from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    return c.json(
      await Analytics.getTimeOverview(
        user.id,
        period as never,
        f,
        t,
        currency,
        walletId,
      ),
    );
  },
);

// 3.1-3.5 Advanced Analytics
statsRouter.get(
  "/analytics/spending",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    return c.json(
      await Analytics.getSpendingAnalytics(user.id, f, t, currency, walletId),
    );
  },
);
statsRouter.get(
  "/analytics/income",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    return c.json(
      await Analytics.getIncomeAnalytics(user.id, f, t, currency, walletId),
    );
  },
);
statsRouter.get(
  "/analytics/cashflow",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    return c.json(
      await Analytics.getCashFlowAnalytics(user.id, f, t, currency, walletId),
    );
  },
);
statsRouter.get(
  "/analytics/behavioral",
  authenticated,
  zValidator(
    "query",
    z.object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const f = from ?? new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const t = to ?? new Date();
    const dbUser = await db.query.user.findFirst({
      where: eq(userTable.id, user.id),
      columns: { payday: true },
    });
    return c.json(
      await Analytics.getBehavioralAnalytics(
        user.id,
        f,
        t,
        walletId,
        dbUser?.payday ?? null,
        currency,
      ),
    );
  },
);
statsRouter.get(
  "/analytics/health",
  authenticated,
  zValidator("query", z.object({ walletId: z.string().optional() })),
  async (c) => {
    const { user } = await getUserData(c);
    const { walletId } = c.req.valid("query");
    return c.json(await Analytics.getFinancialHealthIndicators(user.id, user.currency ?? "USD", walletId));
  },
);

// Recurring expenses as a monthly figure, and their share of past spending
statsRouter.get(
  "/recurring",
  authenticated,
  zValidator("query", z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), walletId: z.string().optional() })),
  async (c) => {
    const { user } = await getUserData(c);
    const { from, to, walletId } = c.req.valid("query");
    const currency = user.currency ?? "USD";
    const zone = await getTimeZone(user.id);

    const [found, past, convert] = await Promise.all([
      db.select({ rule: recurring, currency: wallets.currency })
        .from(recurring)
        .innerJoin(wallets, eq(recurring.walletId, wallets.id))
        .where(and(
          eq(recurring.userId, user.id),
          eq(recurring.type, "expense"),
          isNull(wallets.archivedAt),
          walletId ? eq(recurring.walletId, walletId) : undefined,
        )),
      db.select({
        walletId: transactions.walletId,
        categoryId: transactions.categoryId,
        date: sql<string>`to_char(${localTime(transactions.transaction_date, zone)}, 'YYYY-MM-DD')`,
        amount: transactions.amount,
        converted: sql<string | null>`${savedAmount}`,
        recurringId: transactions.recurringId,
      })
        .from(transactions)
        .leftJoin(transactionRates, rateInto(currency))
        .where(and(
          eq(transactions.userId, user.id),
          eq(transactions.type, "expense"),
          gte(transactions.transaction_date, from ?? new Date(Date.now() - 180 * 24 * 60 * 60 * 1000)),
          lte(transactions.transaction_date, to ?? new Date()),
          walletId ? eq(transactions.walletId, walletId) : undefined,
        )),
      getConverter(currency),
    ]);

    const rules: Rule[] = found.map(({ rule }) => ({ ...rule, amount: Number(rule.amount), received: Number(rule.amount) }));
    const perMonth = { weekly: 52 / 12, monthly: 1, yearly: 1 / 12 };
    const items = found
      .map(({ rule, currency: from }) => ({ id: rule.id, name: rule.description, monthly: convert(Number(rule.amount) * perMonth[rule.frequency], from) }))
      .sort((a, b) => b.monthly - a.monthly);

    const months = new Map<string, { recurring: number; other: number }>();
    const movements = past.map((p): PastExpense & { converted: number } => ({
      walletId: p.walletId, categoryId: p.categoryId, date: p.date, amount: Number(p.amount), recurring: p.recurringId !== null, converted: Number(p.converted ?? 0),
    }));
    const covered = scheduledSet(movements, rules);
    for (const p of movements) {
      const month = p.date.slice(0, 7);
      const total = months.get(month) ?? { recurring: 0, other: 0 };
      total[covered.has(p) ? "recurring" : "other"] += p.converted;
      months.set(month, total);
    }

    return c.json({
      currency,
      monthly: items.reduce((sum, item) => sum + item.monthly, 0),
      items,
      months: [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, total]) => ({ month, ...total })),
    });
  },
);

export default statsRouter;
