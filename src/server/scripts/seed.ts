import { user, wallets, transactions, transfers, categories, walletDigest } from "../db/schema";
import db from "../db";
import { and, eq } from "drizzle-orm";
import { auth } from "@/server/lib/auth";
import crypto from "crypto";
import { execSync } from "child_process";
import { DateTime } from "luxon";

const runCommand = (command: string) => {
  try {
    execSync(command, { stdio: "inherit", cwd: process.cwd() });
  } catch (error) {
    console.error(`❌ Command failed: ${command}`);
    throw error;
  }
};

async function seedDemoUser() {
  console.log("🚀 Starting realistic seeding...");

  const SEED_WALLETS = Number(process.env.SEED_WALLETS ?? 250);
  const SEED_TRANSACTIONS = Number(process.env.SEED_TRANSACTIONS ?? 1_000_000);
  const SEED_TRANSFERS = Number(process.env.SEED_TRANSFERS ?? 25_000);
  const INSERT_BATCH_SIZE = Number(process.env.SEED_BATCH_SIZE ?? 5_000);
  const DAYS_SPREAD = Number(process.env.SEED_DAYS_SPREAD ?? 365 * 3);

  console.log(`🎯 Target: ${SEED_WALLETS} wallets, ${SEED_TRANSACTIONS.toLocaleString()} tx, ${SEED_TRANSFERS.toLocaleString()} transfers, ${DAYS_SPREAD} days`);

  console.log("♻️  Resetting Docker...");
  runCommand("docker compose down -v");
  runCommand("docker compose -f docker-compose.dev.yml up -d");
  console.log("⏳ Waiting 5 seconds for Postgres...");
  await new Promise((r) => setTimeout(r, 5000));
  console.log("🛠  Migrating...");
  runCommand("pnpm run db:migrate");
  console.log("✅ Migrated.");

  let demoUser = await db.select().from(user).where(eq(user.email, "demo@demo.com")).then((r) => r[0]);
  if (!demoUser) {
    console.log("👤 Creating demo@demo.com...");
    const res = await auth.api.signUpEmail({ body: { email: "demo@demo.com", password: "Tr0ub4dor&3-Correct-Horse-Battery-Staple", name: "Demo User" } });
    if (!res) { console.error("❌ Failed to create user"); return; }
    demoUser = await db.select().from(user).where(eq(user.email, "demo@demo.com")).then((r) => r[0]);
  }
  if (!demoUser) { console.error("❌ No demo user"); return; }
  if (!demoUser.emailVerified) { await db.update(user).set({ emailVerified: true }).where(eq(user.email, "demo@demo.com")); demoUser.emailVerified = true; }
  await db.update(user).set({ currency: "USD" }).where(eq(user.email, "demo@demo.com"));
  const walletTypeNames = {
    daily: ["Daily", "Main", "Cash", "Everyday"],
    savings: ["Savings", "Vault", "Rainy Day", "Future Fund"],
    travel: ["Travel", "Trip Fund", "Holiday"],
    housing: ["Home", "Rent", "Mortgage"],
  };

  const digestMap = new Map<string, typeof walletDigest.$inferInsert>();
  const getPeriodBounds = (date: Date, period: "day" | "week" | "month") => {
    const dt = DateTime.fromJSDate(date);
    if (period === "day") return { start: dt.startOf("day").toJSDate(), end: dt.endOf("day").toJSDate() };
    if (period === "week") { const s = dt.minus({ days: dt.weekday - 1 }).startOf("day"); return { start: s.toJSDate(), end: s.plus({ days: 6 }).endOf("day").toJSDate() }; }
    return { start: dt.startOf("month").toJSDate(), end: dt.endOf("month").toJSDate() };
  };
  const bumpDigest = (walletId: string, userId: string, type: string, amount: number, date: Date) => {
    for (const period of ["day", "week", "month"] as const) {
      const { start, end } = getPeriodBounds(date, period);
      const key = `${walletId}|${period}|${start.toISOString()}`;
      let e = digestMap.get(key);
      if (!e) { e = { walletId, userId, period, periodStart: start, periodEnd: end, income: "0", expense: "0", adjustment: "0", count: 0 }; digestMap.set(key, e); }
      if (type === "income") e.income = String(Number(e.income ?? 0) + amount);
      else if (type === "expense") e.expense = String(Number(e.expense ?? 0) + amount);
      else if (type === "adjustment") e.adjustment = String(Number(e.adjustment ?? 0) + amount);
      e.count = Number(e.count ?? 0) + 1;
    }
  };
  const bumpDigestTransfer = (from: string, to: string, userId: string, date: Date) => {
    for (const period of ["day", "week", "month"] as const) {
      const { start, end } = getPeriodBounds(date, period);
      // Match runtime incrementDigestForTransfer: only the SOURCE wallet's count is
      // incremented so user-level aggregates count each transfer once (no double count).
      // `to` (destination) is intentionally not counted here.
      const key = `${from}|${period}|${start.toISOString()}`;
      let e = digestMap.get(key);
      if (!e) { e = { walletId: from, userId, period, periodStart: start, periodEnd: end, income: "0", expense: "0", adjustment: "0", count: 0 }; digestMap.set(key, e); }
      e.count = Number(e.count ?? 0) + 1;
    }
  };

  console.log("🧠 Preparing categories...");
  const categoriesData: typeof categories.$inferInsert[] = [
    { name: "Salary", type: "income", iconName: "banknote", createdBy: demoUser.id },
    { name: "Investment", type: "income", iconName: "trending-up", createdBy: demoUser.id },
    { name: "Gifts", type: "income", iconName: "gift", createdBy: demoUser.id },
    { name: "Bonus", type: "income", iconName: "sparkles", createdBy: demoUser.id },
    { name: "Side Hustle", type: "income", iconName: "briefcase", createdBy: demoUser.id },
    { name: "Groceries", type: "expense", iconName: "shopping-cart", createdBy: demoUser.id },
    { name: "Housing", type: "expense", iconName: "home", createdBy: demoUser.id },
    { name: "Transport", type: "expense", iconName: "car", createdBy: demoUser.id },
    { name: "Entertainment", type: "expense", iconName: "gamepad-2", createdBy: demoUser.id },
    { name: "Health", type: "expense", iconName: "heart-pulse", createdBy: demoUser.id },
    { name: "Shopping", type: "expense", iconName: "shopping-bag", createdBy: demoUser.id },
    { name: "Dining", type: "expense", iconName: "utensils", createdBy: demoUser.id },
    { name: "Subscriptions", type: "expense", iconName: "receipt", createdBy: demoUser.id },
    { name: "Travel", type: "expense", iconName: "plane", createdBy: demoUser.id },
    { name: "Education", type: "expense", iconName: "graduation-cap", createdBy: demoUser.id },
  ];
  const insertedCategories = await db.insert(categories).values(categoriesData).returning();
  const catByName = new Map(insertedCategories.map((c) => [c.name, c]));
  const expenseCats = insertedCategories.filter((c) => c.type === "expense");

  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]!;
  const randInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
  const randFloat = (min: number, max: number) => Math.random() * (max - min) + min;
  const normalAmount = (min: number, max: number) => {
    const mid = (min + max) / 2;
    const spread = (max - min) / 4;
    const v = mid + (randFloat(-1, 1) + randFloat(-1, 1) + randFloat(-1, 1)) * spread;
    return Math.round(Math.max(min, Math.min(max, v)) * 100) / 100;
  };

  // Category realistic configs: [min, max, weight, description templates]
  const expenseProfiles: Record<string, { min: number; max: number; weekdayBias?: number[]; seasonal?: (m: number) => number; desc: string[] }> = {
    Groceries: { min: 18, max: 140, weekdayBias: [0.8, 1, 1, 1, 1, 1.4, 1.6], desc: ["Lidl", "Carrefour", "Biedronka", "Whole Foods", "Aldi"] },
    Housing: { min: 850, max: 2400, desc: ["Rent", "Mortgage", "Utilities"] },
    Transport: { min: 12, max: 180, weekdayBias: [1.2, 1.3, 1.2, 1.2, 1.3, 0.7, 0.6], desc: ["Uber", "Fuel", "Metro pass", "Train"] },
    Dining: { min: 14, max: 75, weekdayBias: [0.7, 0.9, 1, 1, 1.4, 1.8, 1.5], desc: ["Restaurant", "Cafe", "Delivery", "Sushi"] },
    Entertainment: { min: 10, max: 120, weekdayBias: [0.6, 0.7, 0.8, 0.9, 1.2, 1.9, 1.7], desc: ["Cinema", "Concert", "Netflix", "Games"] },
    Health: { min: 15, max: 400, desc: ["Pharmacy", "Doctor", "Gym"] },
    Shopping: { min: 20, max: 350, seasonal: (m) => (m === 11 ? 1.8 : m === 10 ? 1.3 : 1), desc: ["Zara", "H&M", "Amazon", "Allegro"] },
    Subscriptions: { min: 6, max: 45, desc: ["Spotify", "Netflix", "iCloud", "YouTube Premium"] },
    Travel: { min: 120, max: 1800, seasonal: (m) => (m === 6 || m === 7 ? 2.2 : m === 11 ? 1.5 : 0.6), desc: ["Booking.com", "Airbnb", "Ryanair", "Hotel"] },
    Education: { min: 30, max: 600, seasonal: (m) => (m === 8 || m === 9 ? 1.6 : 1), desc: ["Course", "Books", "Udemy"] },
  };
  const incomeProfiles: Record<string, { min: number; max: number; desc: string[] }> = {
    Salary: { min: 2800, max: 6200, desc: ["Salary — Acme Corp", "Salary — Globex", "Payroll"] },
    Investment: { min: 80, max: 900, desc: ["Dividends", "ETF", "Interest"] },
    Bonus: { min: 400, max: 3500, desc: ["Quarterly bonus", "Performance bonus"] },
    Gifts: { min: 20, max: 300, desc: ["Gift", "Cashback"] },
    "Side Hustle": { min: 60, max: 800, desc: ["Freelance", "Consulting"] },
  };

  console.log(`💼 Generating ${SEED_WALLETS} realistic wallets...`);
  const walletsToInsert: typeof wallets.$inferInsert[] = [];
  const walletIds: string[] = [];
  const walletCurrencyById = new Map<string, string>();
  const walletBalanceById = new Map<string, number>();
  const walletProfile = new Map<string, { spendLevel: number; saving: boolean }>();

  const currencyWallets: Record<string, number> = {};
  for (let i = 0; i < SEED_WALLETS; i++) {
    const isSaving = Math.random() < 0.18;
    const spendLevel = isSaving ? randFloat(0.6, 0.9) : randFloat(0.8, 1.4);
    // Weighted currencies: USD 40%, EUR 25%, GBP 12%, PLN 13%, JPY 10%
    const r = Math.random();
    const currency = r < 0.4 ? "USD" : r < 0.65 ? "EUR" : r < 0.77 ? "GBP" : r < 0.90 ? "PLN" : "JPY";
    const walletId = crypto.randomUUID();
    const isDaily = !isSaving && Math.random() < 0.7;
    const namePool = isSaving ? walletTypeNames.savings : isDaily ? walletTypeNames.daily : pick([walletTypeNames.travel, walletTypeNames.housing]);
    const baseName = pick(namePool);
    const initialBalance = isSaving ? randInt(3000, 45000) : randInt(400, 8000);
    const savingGoal = isSaving ? initialBalance + randInt(2000, 25000) : 0;

    walletsToInsert.push({
      id: walletId,
      userId: demoUser.id,
      name: `${baseName} · ${currency} ${String((currencyWallets[currency] ?? 0) + 1).padStart(2, "0")}`,
      balance: String(initialBalance),
      isSavingAccount: isSaving,
      savingAccountGoal: String(savingGoal),
      description: isSaving ? "Long term savings" : "Daily spending",
      currency,
    });
    currencyWallets[currency] = (currencyWallets[currency] ?? 0) + 1;
    walletIds.push(walletId);
    walletCurrencyById.set(walletId, currency);
    walletBalanceById.set(walletId, initialBalance);
    walletProfile.set(walletId, { spendLevel, saving: isSaving });
  }

  if (walletsToInsert.length > 0) {
    console.log(`💾 Inserting ${walletsToInsert.length} wallets...`);
    await db.insert(wallets).values(walletsToInsert);
  }

  const baseDate = new Date();
  baseDate.setHours(0, 0, 0, 0);
  const startDate = DateTime.fromJSDate(baseDate).minus({ days: DAYS_SPREAD }).toJSDate();

  // Adjustments for initial balances
  const adjustDate = new Date(startDate);
  const adjustmentTxs: typeof transactions.$inferInsert[] = [];
  for (const w of walletsToInsert) {
    const init = Number(w.balance ?? 0);
    if (init !== 0) {
      bumpDigest(w.id!, demoUser.id, "adjustment", init, adjustDate);
      adjustmentTxs.push({ userId: demoUser.id, walletId: w.id!, amount: String(init), type: "adjustment", transaction_date: adjustDate, description: "Initial balance" });
    }
  }
  if (adjustmentTxs.length) {
    console.log(`💾 Inserting ${adjustmentTxs.length} adjustments...`);
    for (let i = 0; i < adjustmentTxs.length; i += INSERT_BATCH_SIZE) await db.insert(transactions).values(adjustmentTxs.slice(i, i + INSERT_BATCH_SIZE));
  }

  console.log(`💸 Generating ~${SEED_TRANSACTIONS.toLocaleString()} realistic transactions...`);
  let insertedTx = 0;
  let batch: typeof transactions.$inferInsert[] = [];
  const flushBatch = async () => {
    if (!batch.length) return;
    await db.insert(transactions).values(batch);
    insertedTx += batch.length;
    batch = [];
    if (insertedTx % 50000 === 0) console.log(`✅ Inserted ${insertedTx.toLocaleString()} / ${SEED_TRANSACTIONS.toLocaleString()}...`);
  };

  // Build calendar of days
  const days: Date[] = [];
  for (let i = DAYS_SPREAD; i >= 0; i--) {
    const d = new Date(baseDate);
    d.setDate(d.getDate() - i);
    days.push(d);
  }

  // Pre-assign wallets to daily active sets for performance
  const dailyActiveWallets = () => {
    const active = new Set<string>();
    const activeCount = Math.floor(walletIds.length * (0.35 + Math.random() * 0.25)); // 25-60% wallets active per day
    while (active.size < activeCount) active.add(pick(walletIds));
    return [...active];
  };

  for (const day of days) {
    if (insertedTx >= SEED_TRANSACTIONS) break;
    const dt = DateTime.fromJSDate(day);
    const weekday = dt.weekday % 7; // 0 Sun ..6 Sat (luxon Monday 1..7)
    const month = dt.month;
    const isWeekend = weekday === 0 || weekday === 6;
    const isMonthStart = dt.day <= 3;
    const isMonthEnd = dt.day >= 27;

    const activeWallets = dailyActiveWallets();

    for (const walletId of activeWallets) {
      if (insertedTx >= SEED_TRANSACTIONS) break;
      const profile = walletProfile.get(walletId)!;
      if (profile.saving && Math.random() < 0.7) continue; // savings wallets less active

      const cur = walletCurrencyById.get(walletId)!;
      const curMultiplier = cur === "JPY" ? 110 : 1; // JPY amounts ~100x

      // 1) Salary – 1st and 15th, or last business day
      if (dt.day === 1 || dt.day === 15) {
        if (Math.random() < 0.98) {
          const prof = incomeProfiles.Salary!;
          let amt = normalAmount(prof.min, prof.max) * curMultiplier * (0.95 + Math.random() * 0.1);
          amt = Math.round(amt);
          const cat = catByName.get("Salary")!;
          const txDate = new Date(day); txDate.setHours(randInt(8, 10), randInt(0, 59));
          walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) + amt);
          bumpDigest(walletId, demoUser.id, "income", amt, txDate);
          batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "income", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
          if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
          continue;
        }
      }
      // Bonus quarterly
      if ((dt.day === 15 && [3, 6, 9, 12].includes(month) && Math.random() < 0.55) || (month === 12 && dt.day === 20 && Math.random() < 0.7)) {
        const prof = incomeProfiles.Bonus!;
        let amt = normalAmount(prof.min, prof.max) * curMultiplier;
        amt = Math.round(amt * (month === 12 ? 1.4 : 1)); const cat = catByName.get("Bonus")!;
        const txDate = new Date(day); txDate.setHours(10, randInt(0, 59));
        walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) + amt);
        bumpDigest(walletId, demoUser.id, "income", amt, txDate);
        batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "income", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
        if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
      }
      // Side hustle / Investment / Gifts sporadic
      if (Math.random() < 0.055) {
        const name = pick(["Investment", "Side Hustle", "Gifts"]);
        const prof = incomeProfiles[name]!;
        let amt = normalAmount(prof.min, prof.max) * curMultiplier * (0.9 + Math.random() * 0.4);
        amt = Math.round(amt); const cat = catByName.get(name)!;
        const txDate = new Date(day); txDate.setHours(randInt(9, 18), randInt(0, 59));
        walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) + amt);
        bumpDigest(walletId, demoUser.id, "income", amt, txDate);
        batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "income", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
        if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
      }

      // Housing – 1st of month
      if (isMonthStart && dt.day === 1 && Math.random() < 0.88) {
        const prof = expenseProfiles.Housing!;
        let amt = normalAmount(prof.min, prof.max) * curMultiplier * profile.spendLevel;
        amt = Math.round(amt); const cat = catByName.get("Housing")!;
        if ((walletBalanceById.get(walletId) ?? 0) - amt < -500) { /* allow slight overdraft but not huge */ amt = Math.min(amt, (walletBalanceById.get(walletId) ?? 0) + 500); if (amt < 50) continue; }
        const txDate = new Date(day); txDate.setHours(9, randInt(0, 30));
        walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) - amt);
        bumpDigest(walletId, demoUser.id, "expense", amt, txDate);
        batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "expense", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
        if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
        continue;
      }
      // Subscriptions – 3-15th
      if (dt.day >= 3 && dt.day <= 15 && Math.random() < 0.08) {
        const prof = expenseProfiles.Subscriptions!;
        let amt = normalAmount(prof.min, prof.max) * curMultiplier;
        amt = Math.round(amt * 100) / 100; const cat = catByName.get("Subscriptions")!;
        const txDate = new Date(day); txDate.setHours(randInt(8, 12), randInt(0, 59));
        walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) - amt);
        bumpDigest(walletId, demoUser.id, "expense", amt, txDate);
        batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "expense", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
        if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
      }

      // Groceries – 2-4x per week, more on weekends
      const groceryChance = 0.32 * (expenseProfiles.Groceries!.weekdayBias?.[weekday] ?? 1) * profile.spendLevel;
      if (Math.random() < groceryChance) {
        const prof = expenseProfiles.Groceries!;
        let amt = normalAmount(prof.min, prof.max) * curMultiplier * (isWeekend ? 1.25 : 1);
        amt = Math.round(amt * 100) / 100;
        const bal = walletBalanceById.get(walletId) ?? 0;
        if (bal - amt < -300) continue;
        const cat = catByName.get("Groceries")!;
        const txDate = new Date(day); txDate.setHours(randInt(10, 19), randInt(0, 59));
        walletBalanceById.set(walletId, bal - amt);
        bumpDigest(walletId, demoUser.id, "expense", amt, txDate);
        batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "expense", categoryId: cat.id, transaction_date: txDate, description: `${pick(prof.desc)} • ${["Lidl","Biedronka","Carrefour","Whole Foods"][randInt(0,3)]}` });
        if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
        if (Math.random() < 0.15 && insertedTx < SEED_TRANSACTIONS) { // sometimes 2nd grocery same day
          let amt2 = normalAmount(12, 45) * curMultiplier;
          amt2 = Math.round(amt2 * 100) / 100;
          const txDate2 = new Date(day); txDate2.setHours(randInt(17, 20), randInt(0, 59));
          walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) - amt2);
          bumpDigest(walletId, demoUser.id, "expense", amt2, txDate2);
          batch.push({ userId: demoUser.id, walletId, amount: String(amt2), type: "expense", categoryId: cat.id, transaction_date: txDate2, description: pick(prof.desc) });
          if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
        }
      }

      // Other expenses with category-specific seasonality
      const candidates = ["Dining", "Transport", "Entertainment", "Health", "Shopping", "Travel", "Education"] as const;
      for (const catName of candidates) {
        const prof = expenseProfiles[catName]!;
        let baseChance = 0.04;
        if (catName === "Dining") baseChance = 0.14;
        if (catName === "Transport") baseChance = 0.16;
        if (catName === "Shopping") baseChance = 0.08;
        if (catName === "Entertainment") baseChance = 0.10;
        if (catName === "Travel") baseChance = 0.02;
        if (catName === "Health") baseChance = 0.03;
        if (catName === "Education") baseChance = 0.015;
        const seasonal = prof.seasonal ? prof.seasonal(month) : 1;
        const bias = prof.weekdayBias?.[weekday] ?? 1;
        // Avoid too many tx per day per wallet
        if (Math.random() < baseChance * bias * seasonal * profile.spendLevel * 0.7) {
          let amt = normalAmount(prof.min, prof.max) * curMultiplier;
          if (isMonthEnd && catName === "Dining") amt *= 1.3;
          amt = Math.round(amt * 100) / 100;
          const bal = walletBalanceById.get(walletId) ?? 0;
          if (bal - amt < -500 && catName !== "Health") continue;
          const cat = catByName.get(catName)!;
          const txDate = new Date(day);
          const hour = catName === "Dining" ? randInt(11, 21) : catName === "Entertainment" ? randInt(18, 23) : catName === "Transport" ? randInt(7, 9) : randInt(10, 20);
          txDate.setHours(hour, randInt(0, 59));
          walletBalanceById.set(walletId, bal - amt);
          bumpDigest(walletId, demoUser.id, "expense", amt, txDate);
          batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "expense", categoryId: cat.id, transaction_date: txDate, description: pick(prof.desc) });
          if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
          if (insertedTx >= SEED_TRANSACTIONS) break;
        }
      }
    }
    // Progress
    if (days.indexOf(day) % 90 === 0) console.log(`📅 Seeded ${dt.toFormat("yyyy-MM")} – total ${insertedTx.toLocaleString()}...`);
    if (insertedTx >= SEED_TRANSACTIONS) break;
  }

  // Top up to reach exact target if we under-generated (due to overdraft skips)
  let safety = 0;
  while (insertedTx + batch.length < SEED_TRANSACTIONS && safety < 20000) {
    safety++;
    const walletId = pick(walletIds);
    const cat = pick(expenseCats);
    const prof = expenseProfiles[cat.name] ?? { min: 10, max: 100, desc: [cat.name] };
    const amt = normalAmount(prof.min, prof.max);
    const dt = DateTime.fromJSDate(baseDate).minus({ days: randInt(0, DAYS_SPREAD) }).toJSDate();
    walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) - amt);
    bumpDigest(walletId, demoUser.id, "expense", amt, dt);
    batch.push({ userId: demoUser.id, walletId, amount: String(amt), type: "expense", categoryId: cat.id, transaction_date: dt, description: pick(prof.desc) });
    if (batch.length >= INSERT_BATCH_SIZE) await flushBatch();
  }
  await flushBatch();
  console.log(`💾 Transactions inserted: ${insertedTx.toLocaleString()} (realistic).`);

  console.log(`🔁 Creating ${SEED_TRANSFERS.toLocaleString()} realistic transfers...`);
  let transfersCreated = 0;
  let transferBatch: typeof transfers.$inferInsert[] = [];
  let transferTxBatch: typeof transactions.$inferInsert[] = [];
  const flushTransfers = async () => {
    if (!transferTxBatch.length) return;
    const inserted = await db.insert(transactions).values(transferTxBatch).returning({ id: transactions.id });
    for (let i = 0; i < inserted.length; i++) { const txId = inserted[i]?.id; const tr = transferBatch[i]; if (txId && tr) tr.transactionId = txId; }
    await db.insert(transfers).values(transferBatch.filter((t) => !!t.transactionId));
    transferBatch = []; transferTxBatch = [];
  };

  // Realistic transfers: monthly savings + occasional rebalancing
  const savingsWallets = walletsToInsert.filter((w) => w.isSavingAccount).map((w) => w.id!);
  const spendingWallets = walletsToInsert.filter((w) => !w.isSavingAccount).map((w) => w.id!);

  while (transfersCreated < SEED_TRANSFERS) {
    const isSavingTransfer = savingsWallets.length > 0 && Math.random() < 0.65;
    let fromWalletId: string, toWalletId: string;
    if (isSavingTransfer) {
      fromWalletId = pick(spendingWallets.length ? spendingWallets : walletIds);
      toWalletId = pick(savingsWallets);
      if (fromWalletId === toWalletId) continue;
    } else {
      fromWalletId = pick(walletIds); toWalletId = pick(walletIds);
      if (fromWalletId === toWalletId) continue;
    }
    const fromBal = walletBalanceById.get(fromWalletId) ?? 0;
    // Realistic transfer amounts: savings 200-1500, other 50-800
    const isLarge = Math.random() < 0.15;
    let amount = isSavingTransfer ? (isLarge ? randInt(800, 2500) : randInt(150, 700)) : (isLarge ? randInt(600, 4000) : randInt(30, 350));
    // Allow transfers even if balance low – cap to 70% of balance if needed, but ensure progress
    if (fromBal < 100) amount = Math.min(amount, randInt(20, 120));

    const fromCur = walletCurrencyById.get(fromWalletId) ?? "USD";
    const toCur = walletCurrencyById.get(toWalletId) ?? "USD";
    const sameCur = fromCur === toCur;
    // More realistic FX: EUR/USD ~1.08, GBP/USD ~1.27, PLN ~0.25, JPY ~0.0067 – approximate
    const fxMap: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, PLN: 0.25, JPY: 0.0067 };
    const exchangeRate = sameCur ? 1 : (fxMap[toCur] ?? 1) / (fxMap[fromCur] ?? 1) * (0.97 + Math.random() * 0.06);
    const amountReceived = Math.round(amount * exchangeRate * 100) / 100;

    // Transfers cluster at month start/end and paydays
    const dayOffset = pick([1, 2, 15, 27, 28, randInt(0, Math.min(90, DAYS_SPREAD))]);
    const date = new Date(baseDate); date.setDate(date.getDate() - dayOffset);
    date.setHours(randInt(9, 17), randInt(0, 59));

    walletBalanceById.set(fromWalletId, fromBal - amount);
    walletBalanceById.set(toWalletId, (walletBalanceById.get(toWalletId) ?? 0) + amountReceived);
    bumpDigestTransfer(fromWalletId, toWalletId, demoUser.id, date);

    transferTxBatch.push({ userId: demoUser.id, walletId: fromWalletId, amount: String(amount), type: "transfer", transaction_date: date, description: isSavingTransfer ? "Savings" : "Transfer" });
    transferBatch.push({ userId: demoUser.id, transactionId: "", fromWalletId, toWalletId, amountSent: String(amount), amountReceived: String(amountReceived), exchangeRate: String(exchangeRate), createdAt: date, updatedAt: date });
    transfersCreated++;
    if (transferTxBatch.length >= Math.min(INSERT_BATCH_SIZE, 2000)) {
      await flushTransfers();
      if (transfersCreated % 5000 === 0) console.log(`✅ Transfers ${transfersCreated.toLocaleString()}`);
    }
  }
  await flushTransfers();
  console.log(`💾 Transfers created: ${transfersCreated.toLocaleString()}.`);

  console.log("🏦 Syncing final wallet balances...");
  for (const w of walletsToInsert) {
    const finalBalance = walletBalanceById.get(w.id!) ?? 0;
    await db.update(wallets).set({ balance: String(Math.round(finalBalance * 100) / 100) }).where(and(eq(wallets.id, w.id!), eq(wallets.userId, demoUser.id)));
  }

  console.log(`📊 Inserting ${digestMap.size.toLocaleString()} digests...`);
  const digests = [...digestMap.values()];
  for (let i = 0; i < digests.length; i += INSERT_BATCH_SIZE) {
    const chunk = digests.slice(i, i + INSERT_BATCH_SIZE);
    await db.insert(walletDigest).values(chunk);
    if (i % (INSERT_BATCH_SIZE * 10) === 0) console.log(`✅ Digests ${Math.min(i + chunk.length, digests.length).toLocaleString()} / ${digests.length.toLocaleString()}`);
  }
  console.log(`✅ Digests inserted: ${digests.length.toLocaleString()}`);
  console.log("✨ Realistic seeding complete, email: demo@demo.com, password: Tr0ub4dor&3-Correct-Horse-Battery-Staple");
}

seedDemoUser().catch((err) => { console.error("❌ Seeding failed:"); console.error(err); process.exit(1); });
