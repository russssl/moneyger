import { zValidator } from "@hono/zod-validator";
import { partAmount, partCategory, splitsOf } from "../services/splits";
import { transactionSplits } from "@/server/db/transactionSplit";
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { DateTime } from "luxon";
import { z } from "zod";
import db from "@/server/db";
import { budgets } from "@/server/db/budget";
import { categories } from "@/server/db/category";
import { transactions } from "@/server/db/transaction";
import { transactionRates } from "@/server/db/transactionRate";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { getTimeZone } from "../services/digest";
import { getConverter, rateInto } from "../services/rates";
import { localTime } from "../services/timezone";

const budgetsRouter = new Hono<AuthVariables>();

const HISTORY_MONTHS = 3;
const MAX_HISTORY_MONTHS = 24;

budgetsRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const currency = user.currency ?? "USD";
  const zone = await getTimeZone(user.id);
  const now = DateTime.now().setZone(zone);
  const month = now.toFormat("yyyy-MM");
  const since = now.startOf("month").minus({ months: HISTORY_MONTHS });

  // Expenses by category, wallet and local month, at each transaction's saved rate
  const spentMonth = sql<string>`to_char(${localTime(transactions.transaction_date, zone)}, 'YYYY-MM')`;
  const rows = await db
    .select({
      categoryId: partCategory,
      walletId: transactions.walletId,
      month: spentMonth,
      amount: sql<string>`sum(${partAmount})`,
      count: sql<number>`count(*)::int`,
    })
    .from(transactions)
    .leftJoin(transactionRates, rateInto(currency))
    .leftJoin(transactionSplits, splitsOf)
    .where(and(
      eq(transactions.userId, user.id),
      eq(transactions.type, "expense"),
      gte(transactions.transaction_date, since.toJSDate()),
    ))
    .groupBy(partCategory, transactions.walletId, spentMonth);

  const [owned, expenseCategories, convert] = await Promise.all([
    db.select().from(budgets).where(eq(budgets.userId, user.id)),
    db.select().from(categories).where(and(eq(categories.createdBy, user.id), inArray(categories.type, ["expense"]))),
    getConverter(currency),
  ]);

  const items = expenseCategories.map((category) => {
    const own = rows.filter((r) => r.categoryId === category.id);
    const current = own.filter((r) => r.month === month);
    const past = own.filter((r) => r.month < month);
    const pastMonths = new Set(past.map((r) => r.month)).size;
    const budget = owned.find((b) => b.categoryId === category.id);
    const round = (value: number) => Number(value.toFixed(2));

    return {
      categoryId: category.id,
      name: category.name,
      iconName: category.iconName,
      budgetId: budget?.id ?? null,
      amount: budget ? round(convert(Number(budget.amount), budget.currency)) : null,
      spent: round(current.reduce((sum, r) => sum + Number(r.amount), 0)),
      count: current.reduce((sum, r) => sum + r.count, 0),
      byWallet: current.map((r) => ({ walletId: r.walletId, amount: round(Number(r.amount)) })),
      // Typical month, to suggest a limit
      average: pastMonths ? round(past.reduce((sum, r) => sum + Number(r.amount), 0) / pastMonths) : null,
    };
  });

  const total = rows.filter((r) => r.month === month).reduce((sum, r) => sum + Number(r.amount), 0);

  return c.json({ currency, day: now.day, daysInMonth: now.daysInMonth, total: Number(total.toFixed(2)), items });
});

// Spending per budgeted category for each month of a range, against today's limits
budgetsRouter.get("/history", authenticated, zValidator("query", z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { from, to } = c.req.valid("query");
  const currency = user.currency ?? "USD";
  const zone = await getTimeZone(user.id);
  const now = DateTime.now().setZone(zone);

  const last = DateTime.min(to ? DateTime.fromJSDate(to).setZone(zone) : now, now).startOf("month");
  const earliest = last.minus({ months: MAX_HISTORY_MONTHS - 1 });
  const first = DateTime.max(from ? DateTime.fromJSDate(from).setZone(zone).startOf("month") : last.minus({ months: 5 }), earliest);
  const months: string[] = [];
  for (let month = first; month <= last; month = month.plus({ months: 1 })) months.push(month.toFormat("yyyy-MM"));

  const owned = await db
    .select({ categoryId: budgets.categoryId, name: categories.name, amount: budgets.amount, currency: budgets.currency })
    .from(budgets)
    .innerJoin(categories, eq(budgets.categoryId, categories.id))
    .where(eq(budgets.userId, user.id))
    .orderBy(categories.name);
  if (!owned.length || !months.length) return c.json({ currency, months, items: [] });

  const spentMonth = sql<string>`to_char(${localTime(transactions.transaction_date, zone)}, 'YYYY-MM')`;
  const rows = await db
    .select({ categoryId: partCategory, month: spentMonth, amount: sql<string>`sum(${partAmount})` })
    .from(transactions)
    .leftJoin(transactionRates, rateInto(currency))
    .leftJoin(transactionSplits, splitsOf)
    .where(and(
      eq(transactions.userId, user.id),
      eq(transactions.type, "expense"),
      gte(transactions.transaction_date, first.toJSDate()),
      lte(transactions.transaction_date, last.endOf("month").toJSDate()),
    ))
    .groupBy(partCategory, spentMonth);
  const spent = new Map(rows.map((r) => [`${r.categoryId}:${r.month}`, Number(r.amount)]));
  const convert = await getConverter(currency);

  return c.json({
    currency,
    months,
    items: owned.map((budget) => ({
      categoryId: budget.categoryId,
      name: budget.name,
      amount: Number(convert(Number(budget.amount), budget.currency).toFixed(2)),
      spent: months.map((month) => Number((spent.get(`${budget.categoryId}:${month}`) ?? 0).toFixed(2))),
    })),
  });
});

budgetsRouter.put("/", authenticated, zValidator("json", z.object({
  categoryId: z.string(),
  amount: z.number().positive("Amount must be positive").finite().multipleOf(0.01, "Use at most two decimals").max(1_000_000_000),
})), async (c) => {
  const { user } = await getUserData(c);
  const { categoryId, amount } = c.req.valid("json");
  const category = await db.query.categories.findFirst({
    where: and(eq(categories.id, categoryId), eq(categories.createdBy, user.id), eq(categories.type, "expense")),
  });
  if (!category) throw new HTTPException(404, { message: "We couldn't find that category." });

  const values = { amount: String(amount), currency: user.currency ?? "USD" };
  const [budget] = await db.insert(budgets)
    .values({ userId: user.id, categoryId, ...values })
    .onConflictDoUpdate({ target: [budgets.userId, budgets.categoryId], set: values })
    .returning();
  return c.json(budget);
});

budgetsRouter.delete("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const deleted = await db.delete(budgets)
    .where(and(eq(budgets.id, c.req.param("id")), eq(budgets.userId, user.id)))
    .returning({ id: budgets.id });
  if (!deleted.length) throw new HTTPException(404, { message: "We couldn't find that budget." });
  return c.json({ message: "Deleted" });
});

export default budgetsRouter;
