// Fills the demo account with sample data. Run `pnpm db:migrate` first on a new database.
// Running it again replaces the demo user's wallets and categories.
// `--demo` creates one believable personal account; `--realistic` a year of a typical earner
// (same data every run, for judging the forecast); without either, bulk random data for load testing.
import crypto from "crypto";
import { eq, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import { auth } from "@/server/lib/auth";
import { rebuildDigests } from "../api/services/digest";
import db from "../db";
import { categories, recurring, transactions, transfers, user, wallets } from "../db/schema";
import { realisticYear, OPENING, type Place } from "./realistic-year";

const REALISTIC = process.argv.includes("--realistic");
const EMAIL = REALISTIC ? "realistic@demo.com" : "demo@demo.com";
const MAIN_CURRENCY = REALISTIC ? "USD" : "USD";
const PASSWORD = "Tr0ub4dor&3-Correct-Horse-Battery-Staple";
const DEMO = process.argv.includes("--demo");
const DEMO_MONTHS = 24;
const PAYDAY = 1;

const WALLET_COUNT = Number(process.env.SEED_WALLETS ?? 250);
const TRANSACTION_COUNT = Number(process.env.SEED_TRANSACTIONS ?? 1_000_000);
const TRANSFER_COUNT = Number(process.env.SEED_TRANSFERS ?? 25_000);
const DAYS = Number(process.env.SEED_DAYS_SPREAD ?? 365 * 3);
const BATCH_SIZE = Number(process.env.SEED_BATCH_SIZE ?? 5_000);

// Units of each currency per USD
const PER_USD: Record<string, number> = { USD: 1, EUR: 0.92, GBP: 0.79, PLN: 4, JPY: 150 };
// Share of wallets in each currency
const CURRENCY_WEIGHTS: [string, number][] = [["USD", 0.4], ["USD", 0.25], ["GBP", 0.12], ["PLN", 0.13], ["JPY", 0.1]];

type Category = {
  name: string;
  type: "income" | "expense";
  icon: string;
  min: number;
  max: number;
  /** How often it is picked, relative to the others */
  weight: number;
  descriptions: string[];
};

const CATEGORIES: Category[] = [
  { name: "Salary", type: "income", icon: "banknote", min: 2800, max: 6200, weight: 4, descriptions: ["Salary", "Payroll"] },
  { name: "Investment", type: "income", icon: "trending-up", min: 80, max: 900, weight: 2, descriptions: ["Dividends", "Interest"] },
  { name: "Gifts", type: "income", icon: "gift", min: 20, max: 300, weight: 2, descriptions: ["Gift", "Cashback"] },
  { name: "Bonus", type: "income", icon: "sparkles", min: 400, max: 3500, weight: 1, descriptions: ["Quarterly bonus", "Performance bonus"] },
  { name: "Side Hustle", type: "income", icon: "briefcase", min: 60, max: 800, weight: 2, descriptions: ["Freelance", "Consulting"] },
  { name: "Groceries", type: "expense", icon: "shopping-cart", min: 18, max: 140, weight: 30, descriptions: ["Lidl", "Carrefour", "Biedronka", "Aldi"] },
  { name: "Housing", type: "expense", icon: "home", min: 850, max: 2400, weight: 2, descriptions: ["Rent", "Mortgage", "Utilities"] },
  { name: "Transport", type: "expense", icon: "car", min: 12, max: 180, weight: 15, descriptions: ["Uber", "Fuel", "Metro pass", "Train"] },
  { name: "Entertainment", type: "expense", icon: "gamepad-2", min: 10, max: 120, weight: 9, descriptions: ["Cinema", "Concert", "Games"] },
  { name: "Health", type: "expense", icon: "heart-pulse", min: 15, max: 400, weight: 3, descriptions: ["Pharmacy", "Doctor", "Gym"] },
  { name: "Shopping", type: "expense", icon: "shopping-bag", min: 20, max: 350, weight: 7, descriptions: ["Zara", "Amazon", "Allegro"] },
  { name: "Dining", type: "expense", icon: "utensils", min: 14, max: 75, weight: 14, descriptions: ["Restaurant", "Cafe", "Delivery"] },
  { name: "Subscriptions", type: "expense", icon: "receipt", min: 6, max: 45, weight: 5, descriptions: ["Spotify", "Netflix", "iCloud"] },
  { name: "Travel", type: "expense", icon: "plane", min: 120, max: 1800, weight: 2, descriptions: ["Booking.com", "Airbnb", "Ryanair"] },
  { name: "Education", type: "expense", icon: "graduation-cap", min: 30, max: 600, weight: 1, descriptions: ["Course", "Books"] },
];

const random = (min: number, max: number) => min + Math.random() * (max - min);
const randomInt = (min: number, max: number) => Math.floor(random(min, max + 1));
const pick = <T,>(items: T[]) => items[randomInt(0, items.length - 1)]!;
const money = (value: number) => value.toFixed(2);

function pickWeighted<T>(items: T[], weight: (item: T) => number): T {
  let remaining = Math.random() * items.reduce((sum, item) => sum + weight(item), 0);
  return items.find((item) => (remaining -= weight(item)) <= 0) ?? items[items.length - 1]!;
}

/** A moment during waking hours, `daysAgo` days before today. */
const timeOn = (daysAgo: number) =>
  DateTime.now().minus({ days: daysAgo }).set({ hour: randomInt(7, 22), minute: randomInt(0, 59) }).toJSDate();

async function insertInBatches<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += BATCH_SIZE) await insert(rows.slice(i, i + BATCH_SIZE));
}

async function getDemoUser() {
  const find = () => db.select().from(user).where(eq(user.email, EMAIL)).then((rows) => rows[0]);
  if (!(await find())) {
    await auth.api.signUpEmail({ body: { email: EMAIL, password: PASSWORD, name: "Demo User" } });
  }
  await db.update(user).set({ emailVerified: true, currency: MAIN_CURRENCY }).where(eq(user.email, EMAIL));
  const demo = await find();
  if (!demo) throw new Error("Could not create the demo user");
  return demo;
}

async function createWallets(userId: string) {
  const rows = Array.from({ length: WALLET_COUNT }, (_, i) => {
    const isSavingAccount = Math.random() < 0.18;
    const [currency] = pickWeighted(CURRENCY_WEIGHTS, ([, weight]) => weight);
    const opening = isSavingAccount ? randomInt(3000, 45000) : randomInt(400, 8000);
    return {
      id: crypto.randomUUID(),
      userId,
      name: `${isSavingAccount ? "Savings" : pick(["Daily", "Cash", "Travel", "Home"])} ${currency} ${i + 1}`,
      currency,
      isSavingAccount,
      savingAccountGoal: String(isSavingAccount ? opening + randomInt(2000, 25000) : 0),
      opening: opening * (currency === "JPY" ? PER_USD.JPY! : 1),
    };
  });
  await db.insert(wallets).values(rows.map(({ opening: _, ...wallet }) => wallet));

  await insertInBatches(rows, (batch) => db.insert(transactions).values(batch.map((wallet) => ({
    userId,
    walletId: wallet.id,
    amount: money(wallet.opening),
    type: "adjustment",
    transaction_date: timeOn(DAYS),
    description: "Initial balance",
  }))));

  return rows;
}

type SeedWallet = Awaited<ReturnType<typeof createWallets>>[number];

async function createCategories(userId: string) {
  const inserted = await db.insert(categories)
    .values(CATEGORIES.map(({ name, type, icon }) => ({ name, type, iconName: icon, createdBy: userId })))
    .returning();
  return new Map(inserted.map((category) => [category.name, category.id]));
}

async function createTransactions(userId: string, seedWallets: SeedWallet[]) {
  const categoryIds = await createCategories(userId);

  for (let done = 0; done < TRANSACTION_COUNT; done += BATCH_SIZE) {
    const batch = Array.from({ length: Math.min(BATCH_SIZE, TRANSACTION_COUNT - done) }, () => {
      const wallet = pick(seedWallets);
      const category = pickWeighted(CATEGORIES, (c) => c.weight);
      const scale = wallet.currency === "JPY" ? PER_USD.JPY! : 1;
      return {
        userId,
        walletId: wallet.id,
        categoryId: categoryIds.get(category.name),
        type: category.type,
        amount: money(random(category.min, category.max) * scale),
        transaction_date: timeOn(randomInt(0, DAYS)),
        description: pick(category.descriptions),
      };
    });
    await db.insert(transactions).values(batch);
    if ((done + batch.length) % 100_000 === 0) console.log(`  ${(done + batch.length).toLocaleString()} transactions`);
  }
}

async function createTransfers(userId: string, seedWallets: SeedWallet[]) {
  if (seedWallets.length < 2) return;
  const rows = Array.from({ length: TRANSFER_COUNT }, () => {
    const from = pick(seedWallets);
    const to = pick(seedWallets.filter((wallet) => wallet.id !== from.id));
    const rate = from.currency === to.currency
      ? 1
      : (PER_USD[to.currency]! / PER_USD[from.currency]!) * random(0.97, 1.03);
    const sent = randomInt(30, 1500) * (from.currency === "JPY" ? PER_USD.JPY! : 1);
    return { id: crypto.randomUUID(), from, to, rate, sent, date: timeOn(randomInt(0, DAYS)) };
  });

  await insertInBatches(rows, async (batch) => {
    await db.insert(transactions).values(batch.map((row) => ({
      id: row.id,
      userId,
      walletId: row.from.id,
      amount: money(row.sent),
      type: "transfer",
      transaction_date: row.date,
      description: row.to.isSavingAccount ? "Savings" : "Transfer",
    })));
    await db.insert(transfers).values(batch.map((row) => ({
      userId,
      transactionId: row.id,
      fromWalletId: row.from.id,
      toWalletId: row.to.id,
      amountSent: money(row.sent),
      amountReceived: money(row.sent * row.rate),
      exchangeRate: String(row.rate),
    })));
  });
}

/** Salary and rent on fixed days, everyday spending around them, summer and December trips, monthly savings. */
async function createDemoAccount(userId: string) {
  const [checking, savings, travel, cash] = [
    { name: "Everyday", currency: "USD", opening: 900, goal: 0 },
    { name: "Savings", currency: "USD", opening: 1500, goal: 15000 },
    { name: "Travel", currency: "USD", opening: 600, goal: 0 },
    { name: "Cash", currency: "PLN", opening: 800, goal: 0 },
  ].map((wallet) => ({ ...wallet, id: crypto.randomUUID() }));

  await db.insert(wallets).values([checking!, savings!, travel!, cash!].map(({ id, name, currency, goal }) => ({
    id, userId, name, currency, isSavingAccount: goal > 0, savingAccountGoal: String(goal),
  })));
  const categoryIds = await createCategories(userId);

  const now = DateTime.now();
  const firstMonth = now.startOf("month").minus({ months: DEMO_MONTHS });
  const rows: (typeof transactions.$inferInsert)[] = [];
  const moves: (typeof transfers.$inferInsert)[] = [];

  const at = (month: DateTime, day: number, hour = randomInt(9, 20)) =>
    month.set({ day: Math.min(day, month.daysInMonth!), hour, minute: randomInt(0, 59) });
  const record = (wallet: { id: string }, category: string, date: DateTime, amount: number, description?: string) => {
    if (date > now) return;
    const { type, descriptions } = CATEGORIES.find((c) => c.name === category)!;
    rows.push({
      userId, walletId: wallet.id, categoryId: categoryIds.get(category), type,
      amount: money(amount), transaction_date: date.toJSDate(), description: description ?? pick(descriptions),
    });
  };
  const move = (from: typeof checking, to: typeof checking, date: DateTime, sent: number, description: string) => {
    if (date > now) return;
    const id = crypto.randomUUID();
    const rate = PER_USD[to!.currency]! / PER_USD[from!.currency]!;
    rows.push({ id, userId, walletId: from!.id, type: "transfer", amount: money(sent), transaction_date: date.toJSDate(), description });
    moves.push({
      userId, transactionId: id, fromWalletId: from!.id, toWalletId: to!.id,
      amountSent: money(sent), amountReceived: money(sent * rate), exchangeRate: String(rate),
    });
  };
  /** `times` purchases on random days of the month */
  const often = (month: DateTime, times: number, wallet: { id: string }, category: string, min: number, max: number, hours: [number, number] = [9, 20]) => {
    for (let i = 0; i < times; i++) record(wallet, category, at(month, randomInt(1, 28), randomInt(...hours)), random(min, max));
  };

  for (const wallet of [checking!, savings!, travel!, cash!]) {
    rows.push({
      userId, walletId: wallet.id, type: "adjustment", amount: money(wallet.opening),
      transaction_date: firstMonth.toJSDate(), description: "Initial balance",
    });
  }

  for (let i = 0; i <= DEMO_MONTHS; i++) {
    const month = firstMonth.plus({ months: i });
    // A raise after the first year
    record(checking!, "Salary", at(month, PAYDAY, 9), i < 12 ? 3100 : 3300, "Salary");
    record(checking!, "Housing", at(month, 3, 10), 1350, "Rent");
    record(checking!, "Housing", at(month, 10), random(90, 160), "Utilities");
    record(checking!, "Subscriptions", at(month, 5), 11.99, "Spotify");
    record(checking!, "Subscriptions", at(month, 12), 15.49, "Netflix");
    // A treat on payday
    record(checking!, "Dining", at(month, PAYDAY, 20), random(40, 90));
    often(month, randomInt(7, 9), checking!, "Groceries", 40, 95);
    often(month, randomInt(5, 8), checking!, "Dining", 18, 55, [12, 22]);
    often(month, randomInt(6, 10), checking!, "Transport", 8, 32, [7, 19]);
    often(month, randomInt(2, 4), checking!, "Entertainment", 15, 60, [17, 23]);
    often(month, randomInt(1, 3), checking!, "Shopping", 35, 160);
    often(month, randomInt(0, 1), checking!, "Health", 25, 90);
    often(month, randomInt(3, 5), cash!, "Groceries", 20, 70);
    if (month.month % 3 === 0) record(checking!, "Side Hustle", at(month, 20), random(250, 600));

    move(checking, savings, at(month, 2, 11), 250, "Savings");
    if (i % 2 === 0) move(checking, cash, at(month, 4, 12), 110, "Cash");

    // Trips: July and December
    if (month.month === 6 || month.month === 11) move(checking, travel, at(month, 15, 12), 500, "Trip fund");
    if (month.month === 7 || month.month === 12) {
      record(travel!, "Travel", at(month, 8), random(250, 400), "Flights");
      often(month, 3, travel!, "Dining", 25, 60, [18, 22]);
      often(month, 1, checking!, "Shopping", 150, 350);
    }
  }

  await db.insert(transactions).values(rows);
  await db.insert(transfers).values(moves);
  await db.update(user).set({ payday: PAYDAY }).where(eq(user.id, userId));

  // What repeats from here on, so the timeline has something to look forward to
  const nextOn = (day: number) => {
    const thisMonth = now.set({ day });
    return (thisMonth > now ? thisMonth : thisMonth.plus({ months: 1 })).toISODate();
  };
  const rule = (type: "income" | "expense" | "transfer", description: string, amount: number, day: number, category?: string, toWalletId?: string) => ({
    userId, walletId: checking!.id, type, description, amount: money(amount), frequency: "monthly" as const,
    startDate: nextOn(day), nextDate: nextOn(day), autoPost: false, toWalletId,
    categoryId: category ? categoryIds.get(category) : undefined,
  });
  await db.insert(recurring).values([
    rule("income", "Salary", 3300, PAYDAY, "Salary"),
    rule("expense", "Rent", 1350, 3, "Housing"),
    rule("expense", "Spotify", 11.99, 5, "Subscriptions"),
    rule("expense", "Netflix", 15.49, 12, "Subscriptions"),
    rule("transfer", "Savings", 250, 2, undefined, savings!.id),
  ]);
  console.log(`Created ${rows.length} transactions over ${DEMO_MONTHS} months`);
}

/** Transfers keep their own pair; everything else gets wallet currency to the main currency. */
async function createRates(userId: string) {
  await db.execute(sql`
    with per_usd(code, value) as (select key, value::numeric from json_each_text(${JSON.stringify(PER_USD)}::json))
    insert into transaction_rate (transaction_id, "from", "to", rate)
    select t.id, w.currency, coalesce(dest.currency, ${MAIN_CURRENCY}), coalesce(f.exchange_rate, ${PER_USD[MAIN_CURRENCY]!} / p.value)
    from "transaction" t
    join wallet w on w.id = t.wallet_id
    join per_usd p on p.code = w.currency
    left join transfer f on f.transaction_id = t.id
    left join wallet dest on dest.id = f.to_wallet_id
    where t.user_id = ${userId}`);
}

async function createRealisticAccount(userId: string) {
  const places: Record<Place, { id: string; name: string; goal: number }> = {
    current: { id: crypto.randomUUID(), name: "Current account", goal: 0 },
    savings: { id: crypto.randomUUID(), name: "Savings", goal: 4500 },
    cash: { id: crypto.randomUUID(), name: "Cash", goal: 0 },
  };
  await db.insert(wallets).values(Object.values(places).map(({ id, name, goal }) => ({
    id, userId, name, currency: "USD", isSavingAccount: goal > 0, savingAccountGoal: String(goal),
  })));
  const categoryIds = await createCategories(userId);

  const { entries, rules } = realisticYear(DateTime.now());
  const ruleIds = new Map(rules.map((r) => [r.key, crypto.randomUUID()]));
  await db.insert(recurring).values(rules.map((r) => ({
    id: ruleIds.get(r.key)!, userId, walletId: places[r.place].id, toWalletId: r.to ? places[r.to].id : undefined,
    type: r.type, description: r.description, amount: money(r.amount), frequency: r.frequency, variable: r.variable,
    startDate: r.startDate, nextDate: r.nextDate, occurrences: r.occurrences, autoPost: false,
    categoryId: r.category ? categoryIds.get(r.category) : undefined, createdAt: DateTime.fromISO(r.createdOn).set({ hour: 12 }).toJSDate(),
  })));

  const rows: (typeof transactions.$inferInsert)[] = [];
  const moves: (typeof transfers.$inferInsert)[] = [];
  for (const e of entries) {
    const id = crypto.randomUUID();
    rows.push({
      id, userId, walletId: places[e.place].id, type: e.type, amount: money(e.amount), description: e.description,
      transaction_date: e.at.toJSDate(), categoryId: e.category ? categoryIds.get(e.category) : undefined,
      recurringId: e.rule ? ruleIds.get(e.rule) : undefined,
    });
    if (e.type === "transfer") {
      moves.push({ userId, transactionId: id, fromWalletId: places[e.place].id, toWalletId: places[e.to!].id, amountSent: money(e.amount), amountReceived: money(e.amount), exchangeRate: "1" });
    }
  }
  await db.insert(transactions).values(rows);
  await db.insert(transfers).values(moves);
  await db.update(user).set({ payday: 28 }).where(eq(user.id, userId));
  console.log(`Created ${rows.length} transactions and ${rules.length} recurring items over a year (opening ${Object.values(OPENING).join("/")})`);
}

async function seed() {
  const demo = await getDemoUser();
  await db.delete(wallets).where(eq(wallets.userId, demo.id));
  await db.delete(categories).where(eq(categories.createdBy, demo.id));

  if (REALISTIC) {
    await createRealisticAccount(demo.id);
  } else if (DEMO) {
    await createDemoAccount(demo.id);
  } else {
    console.log(`Creating ${WALLET_COUNT} wallets`);
    const seedWallets = await createWallets(demo.id);
    console.log(`Creating ${TRANSACTION_COUNT.toLocaleString()} transactions`);
    await createTransactions(demo.id, seedWallets);
    console.log(`Creating ${TRANSFER_COUNT.toLocaleString()} transfers`);
    await createTransfers(demo.id, seedWallets);
  }
  console.log("Saving exchange rates");
  await createRates(demo.id);
  console.log("Building daily summaries");
  await db.transaction((tx) => rebuildDigests(tx, demo.id));
  console.log(`Done. Sign in as ${EMAIL} (password is in src/server/scripts/seed.ts)`);
}

seed().then(() => process.exit(0)).catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
