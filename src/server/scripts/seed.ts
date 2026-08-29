import { user, wallets, transactions, transfers, categories, walletDigest } from "../db/schema";
import db from "../db";
import { and, eq } from "drizzle-orm";
import { auth } from "@/server/lib/auth";
import crypto from "crypto";
import { execSync } from "child_process";
import { DateTime } from "luxon";

// Helper for running shell commands
const runCommand = (command: string) => {
  try {
    // stdio: 'inherit' prints the command output to your console in real-time
    execSync(command, { stdio: "inherit", cwd: process.cwd() });
  } catch (error) {
    console.error(`❌ Command failed: ${command}`);
    throw error;
  }
};

async function seedDemoUser() {
  console.log("🚀 Starting seeding process...");

  const SEED_WALLETS = Number(process.env.SEED_WALLETS ?? 250);
  const SEED_TRANSACTIONS = Number(process.env.SEED_TRANSACTIONS ?? 1_000_000);
  const SEED_TRANSFERS = Number(process.env.SEED_TRANSFERS ?? 25_000);
  const INSERT_BATCH_SIZE = Number(process.env.SEED_BATCH_SIZE ?? 5_000);
  const DAYS_SPREAD = Number(process.env.SEED_DAYS_SPREAD ?? 365 * 3);
  const MAX_TX_PER_WALLET = Number(process.env.SEED_MAX_TX_PER_WALLET ?? 25_000);

  // 1. Reset Docker
  console.log("♻️  Resetting Docker...");
  runCommand("docker compose down -v");
  runCommand("docker compose -f docker-compose.dev.yml up -d");

  // 2. Wait for Postgres to initialize
  console.log("⏳ Waiting 5 seconds for Postgres to initialize...");
  await new Promise((resolve) => setTimeout(resolve, 5000));

  // 3. Migrate database
  console.log("🛠  Migrating database...");
  runCommand("pnpm run db:migrate");
  console.log("✅ Database migrated.");

  let demoUser = await db
    .select()
    .from(user)
    .where(eq(user.email, "demo@demo.com"))
    .then((res) => res[0]);

  if (!demoUser) {
    console.log("👤 Creating 'demo@demo.com'...");
    const authResponse = await auth.api.signUpEmail({
      body: {
        email: "demo@demo.com",
        password: "Tr0ub4dor&3-Correct-Horse-Battery-Staple",
        name: "Demo User",
      },
    });

    if (!authResponse) {
      console.error("❌ Failed to create user via Better Auth");
      return;
    }

    // Re-fetch to ensure we have the DB record
    demoUser = await db
      .select()
      .from(user)
      .where(eq(user.email, "demo@demo.com"))
      .then((res) => res[0]);
  }

  if (!demoUser) {
    console.error("❌ Error: Demo user could not be found or created.");
    return;
  }

  // Ensure demo user is verified (so seed works even when REQUIRES_EMAIL_CONFIRMATION=true)
  if (!demoUser.emailVerified) {
    console.log("✉️  Marking demo user as emailVerified...");
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, "demo@demo.com"));
    demoUser.emailVerified = true;
  }

  // Ensure currency is USD
  console.log("💲 Setting currency to USD...");
  await db
    .update(user)
    .set({ currency: "USD" })
    .where(eq(user.email, "demo@demo.com"));

  // --- 5. Prepare seed data (in-memory digest aggregation) ---
  const availableCurrencies = ["USD", "EUR", "GBP", "JPY", "PLN"] as const;

  // Digest aggregation: key = walletId|period|periodStartISO
  const digestMap = new Map<string, typeof walletDigest.$inferInsert>();
  const getPeriodBounds = (date: Date, period: "day" | "week" | "month"): { start: Date; end: Date } => {
    const dt = DateTime.fromJSDate(date);
    if (period === "day") return { start: dt.startOf("day").toJSDate(), end: dt.endOf("day").toJSDate() };
    if (period === "week") {
      const start = dt.minus({ days: dt.weekday - 1 }).startOf("day");
      const end = start.plus({ days: 6 }).endOf("day");
      return { start: start.toJSDate(), end: end.toJSDate() };
    }
    return { start: dt.startOf("month").toJSDate(), end: dt.endOf("month").toJSDate() };
  };
  const bumpDigest = (walletId: string, userId: string, type: string, amount: number, date: Date) => {
    for (const period of ["day", "week", "month"] as const) {
      const { start, end } = getPeriodBounds(date, period);
      const key = `${walletId}|${period}|${start.toISOString()}`;
      let entry = digestMap.get(key);
      if (!entry) {
        entry = {
          walletId,
          userId,
          period,
          periodStart: start,
          periodEnd: end,
          income: "0",
          expense: "0",
          adjustment: "0",
          count: 0,
        };
        digestMap.set(key, entry);
      }
      if (type === "income") entry.income = String(Number(entry.income ?? 0) + amount);
      else if (type === "expense") entry.expense = String(Number(entry.expense ?? 0) + amount);
      else if (type === "adjustment") entry.adjustment = String(Number(entry.adjustment ?? 0) + amount);
      entry.count = Number(entry.count ?? 0) + 1;
    }
  };
  const bumpDigestTransfer = (fromWalletId: string, toWalletId: string, userId: string, date: Date) => {
    for (const period of ["day", "week", "month"] as const) {
      const { start, end } = getPeriodBounds(date, period);
      for (const walletId of [fromWalletId, toWalletId]) {
        const key = `${walletId}|${period}|${start.toISOString()}`;
        let entry = digestMap.get(key);
        if (!entry) {
          entry = {
            walletId,
            userId,
            period,
            periodStart: start,
            periodEnd: end,
            income: "0",
            expense: "0",
            adjustment: "0",
            count: 0,
          };
          digestMap.set(key, entry);
        }
        entry.count = Number(entry.count ?? 0) + 1;
      }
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
  console.log("💾 Inserting categories...");
  const insertedCategories = await db.insert(categories).values(categoriesData).returning();
  const incomeCategories = insertedCategories.filter((c) => c.type === "income");
  const expenseCategories = insertedCategories.filter((c) => c.type === "expense");

  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]!;
  const randInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

  console.log(`💼 Generating ${SEED_WALLETS} wallets...`);
  const walletsToInsert: typeof wallets.$inferInsert[] = [];
  const walletIds: string[] = [];
  const walletCurrencyById = new Map<string, string>();
  const walletBalanceById = new Map<string, number>();

  for (let i = 0; i < SEED_WALLETS; i++) {
    const currency = pick([...availableCurrencies]);
    const walletId = crypto.randomUUID();
    const isSavingAccount = Math.random() < 0.18;
    const initialBalance = isSavingAccount ? randInt(2_000, 50_000) : randInt(0, 20_000);
    const savingAccountGoal = isSavingAccount ? initialBalance + randInt(1_000, 20_000) : 0;

    walletsToInsert.push({
      id: walletId,
      userId: demoUser.id,
      name: `${currency} Wallet ${String(i + 1).padStart(3, "0")}`,
      balance: String(initialBalance),
      isSavingAccount,
      savingAccountGoal: String(savingAccountGoal),
      description: `Seed wallet ${i + 1}`,
      currency,
    });

    walletIds.push(walletId);
    walletCurrencyById.set(walletId, currency);
    walletBalanceById.set(walletId, initialBalance);
  }

  // --- 6. Execute Inserts with GUARDS ---
  
  // A. Wallets
  if (walletsToInsert.length > 0) {
    console.log(`💾 Inserting ${walletsToInsert.length} wallets...`);
    await db.insert(wallets).values(walletsToInsert);
  } else {
    console.log("⚠️ No wallets to insert.");
  }

  console.log(`💸 Seeding ~${SEED_TRANSACTIONS.toLocaleString()} transactions in batches of ${INSERT_BATCH_SIZE.toLocaleString()}...`);
  let insertedTx = 0;
  const maxTxPerWallet = Math.max(1, Math.floor(Math.min(MAX_TX_PER_WALLET, SEED_TRANSACTIONS / Math.max(walletIds.length, 1) * 2)));
  const txCountByWallet = new Map<string, number>();

  let batch: typeof transactions.$inferInsert[] = [];
  const baseDate = new Date();
  baseDate.setHours(0, 0, 0, 0);

  // Seed adjustment digests + transactions for initial balances (so digest net matches wallet balance and fallback scan matches)
  const adjustDate = new Date(baseDate);
  adjustDate.setDate(adjustDate.getDate() - DAYS_SPREAD);
  const adjustmentTxs: typeof transactions.$inferInsert[] = [];
  for (const w of walletsToInsert) {
    const init = Number(w.balance ?? 0);
    if (init !== 0) {
      bumpDigest(w.id!, demoUser.id, "adjustment", init, adjustDate);
      adjustmentTxs.push({
        userId: demoUser.id,
        walletId: w.id!,
        amount: String(init),
        type: "adjustment",
        transaction_date: adjustDate,
        description: "Initial balance",
      });
    }
  }
  if (adjustmentTxs.length > 0) {
    console.log(`💾 Inserting ${adjustmentTxs.length.toLocaleString()} adjustment transactions for initial balances...`);
    for (let i = 0; i < adjustmentTxs.length; i += INSERT_BATCH_SIZE) {
      await db.insert(transactions).values(adjustmentTxs.slice(i, i + INSERT_BATCH_SIZE));
    }
  }

  const flushBatch = async () => {
    if (batch.length === 0) return;
    await db.insert(transactions).values(batch);
    insertedTx += batch.length;
    batch = [];
    if (insertedTx % (INSERT_BATCH_SIZE * 10) === 0) {
      console.log(`✅ Inserted ${insertedTx.toLocaleString()} / ${SEED_TRANSACTIONS.toLocaleString()} transactions...`);
    }
  };

  while (insertedTx < SEED_TRANSACTIONS) {
    const walletId = pick(walletIds);
    const wCount = (txCountByWallet.get(walletId) ?? 0);
    if (wCount >= maxTxPerWallet) continue;
    txCountByWallet.set(walletId, wCount + 1);

    const expenseWeight = 0.58;
    const isExpense = Math.random() < expenseWeight;
    const type = isExpense ? "expense" : "income";
    const catList = isExpense ? expenseCategories : incomeCategories;
    const cat = pick(catList);

    const amount = isExpense
      ? (Math.random() < 0.75 ? randInt(5, 180) : randInt(181, 2200))
      : (Math.random() < 0.85 ? randInt(80, 1800) : randInt(1801, 20000));

    const daysAgo = randInt(0, DAYS_SPREAD);
    const txDate = new Date(baseDate);
    txDate.setDate(txDate.getDate() - daysAgo);

    const delta = type === "income" ? amount : -amount;
    walletBalanceById.set(walletId, (walletBalanceById.get(walletId) ?? 0) + delta);
    bumpDigest(walletId, demoUser.id, type, amount, txDate);

    batch.push({
      userId: demoUser.id,
      walletId,
      amount: String(amount),
      type,
      categoryId: cat.id,
      transaction_date: txDate,
    });

    if (batch.length >= INSERT_BATCH_SIZE) {
      await flushBatch();
    }
  }
  await flushBatch();
  console.log(`💾 Transactions inserted: ${insertedTx.toLocaleString()}.`);

  // Generate transfers: varied count, dates, and same- vs cross-currency
  console.log(`🔁 Creating ${SEED_TRANSFERS.toLocaleString()} transfers (batched)...`);
  let transfersCreated = 0;
  let transferBatch: typeof transfers.$inferInsert[] = [];
  let transferTxBatch: typeof transactions.$inferInsert[] = [];

  const flushTransfers = async () => {
    if (transferTxBatch.length) {
      const inserted = await db.insert(transactions).values(transferTxBatch).returning({ id: transactions.id });
      for (let i = 0; i < inserted.length; i++) {
        const txId = inserted[i]?.id;
        const tr = transferBatch[i];
        if (txId && tr) tr.transactionId = txId;
      }
      await db.insert(transfers).values(transferBatch.filter((t) => !!t.transactionId));
      transferBatch = [];
      transferTxBatch = [];
    }
  };

  while (transfersCreated < SEED_TRANSFERS) {
    const fromWalletId = pick(walletIds);
    const toWalletId = pick(walletIds);
    if (fromWalletId === toWalletId) continue;

    const fromBal = walletBalanceById.get(fromWalletId) ?? 0;
    const amount = Math.random() < 0.7 ? randInt(10, 400) : randInt(401, 5_000);
    if (fromBal < amount) continue;

    const fromCurrency = walletCurrencyById.get(fromWalletId) ?? "USD";
    const toCurrency = walletCurrencyById.get(toWalletId) ?? "USD";
    const sameCurrency = fromCurrency === toCurrency;
    const exchangeRate = sameCurrency ? 1 : 0.7 + Math.random() * 0.8;
    const amountReceived = Math.round(amount * exchangeRate * 100) / 100;

    const daysAgo = randInt(0, Math.min(365, DAYS_SPREAD));
    const date = new Date(baseDate);
    date.setDate(date.getDate() - daysAgo);

    walletBalanceById.set(fromWalletId, fromBal - amount);
    walletBalanceById.set(toWalletId, (walletBalanceById.get(toWalletId) ?? 0) + amountReceived);
    bumpDigestTransfer(fromWalletId, toWalletId, demoUser.id, date);

    transferTxBatch.push({
      userId: demoUser.id,
      walletId: fromWalletId,
      amount: String(amount),
      type: "transfer",
      transaction_date: date,
    });

    transferBatch.push({
      userId: demoUser.id,
      transactionId: "",
      fromWalletId,
      toWalletId,
      amountSent: String(amount),
      amountReceived: String(amountReceived),
      exchangeRate: String(exchangeRate),
      createdAt: date,
      updatedAt: date,
    });

    transfersCreated++;
    if (transferTxBatch.length >= Math.min(INSERT_BATCH_SIZE, 2000)) {
      await flushTransfers();
      if (transfersCreated % 10_000 === 0) console.log(`✅ Transfers created: ${transfersCreated.toLocaleString()}`);
    }
  }
  await flushTransfers();
  console.log(`💾 Transfers created: ${transfersCreated.toLocaleString()}.`);

  console.log("🏦 Syncing final wallet balances...");
  for (const w of walletsToInsert) {
    const finalBalance = walletBalanceById.get(w.id!) ?? 0;
    await db.update(wallets).set({ balance: String(finalBalance) }).where(and(eq(wallets.id, w.id!), eq(wallets.userId, demoUser.id)));
  }

  console.log(`📊 Inserting ${digestMap.size.toLocaleString()} digests (aggregated 3 periods per wallet)...`);
  const digests = [...digestMap.values()];
  for (let i = 0; i < digests.length; i += INSERT_BATCH_SIZE) {
    const chunk = digests.slice(i, i + INSERT_BATCH_SIZE);
    await db.insert(walletDigest).values(chunk);
    if (i % (INSERT_BATCH_SIZE * 10) === 0) console.log(`✅ Digests ${Math.min(i + chunk.length, digests.length).toLocaleString()} / ${digests.length.toLocaleString()}`);
  }
  console.log(`✅ Digests inserted: ${digests.length.toLocaleString()}`);

  console.log("✨ Seeding complete, email: demo@demo.com, password: Tr0ub4dor&3-Correct-Horse-Battery-Staple");
}

// Run and log specific errors
seedDemoUser().catch((err) => {
  console.error("❌ Seeding failed fatally:");
  console.error(err);
  process.exit(1);
});