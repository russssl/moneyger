import { Hono } from "hono";
import { type AuthVariables } from "../authenticate";
import { authenticated, getUserData } from "../authenticate";
import { zValidator } from "@hono/zod-validator"
import { z } from "zod";
import { wallets } from "@/server/db/wallet";
import { and, eq, gte, isNull, ne, or } from "drizzle-orm";
import { recurring } from "@/server/db/recurring";
import db from "@/server/db";
import { WALLET_COLORS } from "@/walletColors";
import { env } from "@/env";
import { calculateTotalBalance, getCurrentExchangeRate } from "../services/wallets";
import { transactions } from "@/server/db/transaction";
import { transfers } from "@/server/db/transfer";
import { saveRate } from "../services/rates";
import { HTTPException } from "hono/http-exception";
import { walletDigest } from "@/server/db/digest";
import { getBalancesToday, getTomorrow, getWalletBalances, incrementDigest, lockLedger } from "../services/digest";

const walletsRouter = new Hono<AuthVariables>();

walletsRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const res_wallets = await db.query.wallets.findMany({
    where: and(eq(wallets.userId, user.id), isNull(wallets.archivedAt)),
    orderBy: (wallets, { asc }) => [asc(wallets.name)],
  });
  const balances = await getBalancesToday(user.id);
  return c.json(res_wallets.map((w) => ({ ...w, balance: balances.get(w.id) ?? "0" })));
});

walletsRouter.get("/full", authenticated, async (c) => {
  const { user } = await getUserData(c);

  if (!user.currency) {
    // user still doesn't have a currency, return empty data
    return c.json({
      totalBalance: 0,
      wallets: [],
      userMainCurrency: null,
      savingsStats: null,
    });
  }

  const { totalBalance, wallets } = await calculateTotalBalance(user.id, user.currency);

  // Calculate savings stats with currency conversion
  const savingsWallets = wallets.filter(w => w.isSavingAccount);
  let savingsStats = null;
  
  if (savingsWallets.length > 0) {
    // Get savings-only total balance (already converted)
    const { totalBalance: savingsTotalBalance } = await calculateTotalBalance(user.id, user.currency, null, null, true);
    
    // Calculate amount left to goal with currency conversion (parallel fetch)
    const goalResults = await Promise.all(savingsWallets.map(async (wallet) => {
      if (!wallet.savingAccountGoal || Number(wallet.savingAccountGoal) <= 0) return 0;
      if (!wallet.currency) return 0;
      try {
        const exchangeRateData = await getCurrentExchangeRate(wallet.currency, user.currency!);
        const goalInMainCurrency = Number(wallet.savingAccountGoal) * exchangeRateData.rate;
        const balanceInMainCurrency = Number(wallet.balance) * exchangeRateData.rate;
        return Math.max(goalInMainCurrency - balanceInMainCurrency, 0);
      } catch {
        const goal = Number(wallet.savingAccountGoal);
        const bal = Number(wallet.balance);
        return Math.max(wallet.currency === user.currency ? goal - bal : 0, 0);
      }
    }));
    const amountLeftToGoal = goalResults.reduce((acc, v) => acc + v, 0);
    
    const totalGoal = savingsTotalBalance + amountLeftToGoal;
    const progress = totalGoal > 0 ? Math.min((savingsTotalBalance / totalGoal) * 100, 100) : 0;
    
    savingsStats = {
      totalSavings: savingsTotalBalance,
      totalGoal,
      progress,
      amountLeftToGoal: Number(amountLeftToGoal.toFixed(2)),
    };
  }

  return c.json({
    totalBalance: totalBalance,
    wallets: wallets.slice(0, 5),
    userMainCurrency: user.currency,
    savingsStats,
  });
});

walletsRouter.get("/exchange-rate", authenticated, zValidator("query", z.object({
  from: z.string(),
  to: z.string(),
})), async (c) => {
  const { from, to } = c.req.valid("query");
  const res_exchange_rate = await getCurrentExchangeRate(from, to);
  return c.json({
    // Unrounded: small rates (JPY to USD is about 0.0067) would lose most of their value at two decimals
    rate: res_exchange_rate.rate,
    timestamp: res_exchange_rate.timestamp,
    isStale: res_exchange_rate.isStale,
  });
});

walletsRouter.get("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const { id } = c.req.param();
  const res_wallet = await db.query.wallets.findFirst({
    where: and(
      eq(wallets.userId, user.id),
      eq(wallets.id, id),
    ),
  });
  if (!res_wallet) {
    throw new HTTPException(404, { message: "We couldn't find that wallet." });
  }
  const balances = await getBalancesToday(user.id);
  return c.json({ ...res_wallet, balance: balances.get(res_wallet.id) ?? "0" });
});

walletsRouter.post("/", authenticated, zValidator(
  "json",
  z.object({
    name: z.string().trim().min(1).max(50),
    currency: z.string().refine((v) => env.SUPPORTED_CURRENCIES.includes(v), { message: `Currency must be one of: ${env.SUPPORTED_CURRENCIES.join(", ")}` }),
    isSavingAccount: z.boolean().optional(),
    savingAccountGoal: z.number().min(0).max(1_000_000_000).optional(),
    balance: z.number().finite().multipleOf(0.01).min(-1_000_000_000).max(1_000_000_000).optional(),
    iconName: z.string().max(50).optional(),
    color: z.enum(WALLET_COLORS).optional(),
  }),
), async (c) => {
  const { user } = await getUserData(c);

  const wallet = await db.transaction(async (tx) => {
    const { name, currency, isSavingAccount, balance, savingAccountGoal, iconName, color } = c.req.valid("json");
    
    await lockLedger(tx, user.id);
    const result = await tx.insert(wallets).values({
      userId: user.id,
      name,
      currency,
      isSavingAccount: isSavingAccount ?? false,
      savingAccountGoal: String(savingAccountGoal ?? 0),
      iconName: iconName ?? undefined,
      color,
    }).returning();

    const wallet = result[0];

    if (!wallet) {
      throw new HTTPException(500, { message: "We couldn't create your wallet. Please try again." });
    }

    if (balance && balance !== 0) {
      const transactionValues = {
        userId: user.id,
        walletId: wallet.id,
        amount: String(balance),
        type: "adjustment",
        transaction_date: new Date(),
        description: "Initial balance",
      } as typeof transactions.$inferInsert;
      const [opening] = await tx.insert(transactions).values(transactionValues).returning();
      await saveRate(tx, opening!.id, currency, user.currency ?? "USD");
      await incrementDigest(tx, { id: opening!.id, walletId: wallet.id, userId: user.id, amount: String(balance), type: "adjustment", transaction_date: new Date() }, 1);
    }
    return { ...wallet, balance: String(balance ?? 0) };
  });
  return c.json(wallet);
});

walletsRouter.post("/:id", authenticated, zValidator(
  "json",
  z.object({
    name: z.string().trim().min(1).max(50),
    currency: z.string().refine((v) => env.SUPPORTED_CURRENCIES.includes(v), { message: `Currency must be one of: ${env.SUPPORTED_CURRENCIES.join(", ")}` }),
    isSavingAccount: z.boolean().optional(),
    savingAccountGoal: z.number().min(0).max(1_000_000_000).optional(),
    iconName: z.string().max(50).optional(),
    color: z.enum(WALLET_COLORS).optional(),
  }),
), async (c) => {
  const { user } = await getUserData(c);

  const wallet = await db.transaction(async (tx) => {
    const { id } = c.req.param();
  
    const { name, currency, isSavingAccount, savingAccountGoal, iconName, color } = c.req.valid("json");
    
    await lockLedger(tx, user.id);
    const existing = await tx.query.wallets.findFirst({ where: and(eq(wallets.userId, user.id), eq(wallets.id, id)) });
    if (existing && existing.currency !== currency) {
      const used = await tx.query.transactions.findFirst({ where: eq(transactions.walletId, id) });
      const received = await tx.query.transfers.findFirst({ where: eq(transfers.toWalletId, id) });
      if (used || received) {
        throw new HTTPException(400, { message: "This wallet already has transactions, so its currency can't be changed." });
      }
    }

    const wallet = await tx.update(wallets).set({
      name,
      currency,
      ...(isSavingAccount !== undefined && { isSavingAccount }),
      ...(savingAccountGoal !== undefined && { savingAccountGoal: String(savingAccountGoal ?? 0) }),
      ...(iconName !== undefined && { iconName: iconName ?? undefined }),
      ...(color && { color }),
    }).where(and(
      eq(wallets.userId, user.id),
      eq(wallets.id, id),
    )).returning().execute().then((res) => res[0]);

    if (!wallet) {
      throw new HTTPException(404, { message: "We couldn't find that wallet." });
    }

    return wallet;
  });
  return c.json(wallet);
});

walletsRouter.delete("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const { id } = c.req.param();
  await db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    const wallet = await tx.query.wallets.findFirst({
      where: and(eq(wallets.userId, user.id), eq(wallets.id, id), isNull(wallets.archivedAt)),
    });
    if (!wallet) {
      throw new HTTPException(404, { message: "We couldn't find that wallet." });
    }

    const used = await tx.query.transactions.findFirst({ where: eq(transactions.walletId, id) });
    const received = await tx.query.transfers.findFirst({ where: eq(transfers.toWalletId, id) });
    if (!used && !received) {
      await tx.delete(wallets).where(eq(wallets.id, id));
      return;
    }

    const [upcoming] = await tx.select({ day: walletDigest.day }).from(walletDigest).where(and(
      eq(walletDigest.walletId, id),
      gte(walletDigest.day, await getTomorrow(user.id, tx)),
      or(ne(walletDigest.count, 0), ne(walletDigest.transferIn, "0")),
    )).limit(1);
    if (upcoming) {
      throw new HTTPException(400, { message: "This wallet has transactions dated in the future. Delete them or change their date first." });
    }

    // Close at zero so totals stay right without special cases, then hide
    const balance = (await getWalletBalances(user.id, undefined, tx)).get(id) ?? "0";
    if (Number(balance) !== 0) {
      const amount = balance.startsWith("-") ? balance.slice(1) : `-${balance}`;
      const date = new Date();
      const [closing] = await tx.insert(transactions).values({
        userId: user.id, walletId: id, amount, type: "adjustment", transaction_date: date, description: "Wallet closed",
      }).returning();
      await saveRate(tx, closing!.id, wallet.currency, user.currency ?? "USD");
      await incrementDigest(tx, { id: closing!.id, walletId: id, userId: user.id, amount, type: "adjustment", transaction_date: date }, 1);
    }
    await tx.delete(recurring).where(or(eq(recurring.walletId, id), eq(recurring.toWalletId, id)));
    await tx.update(wallets).set({ archivedAt: new Date() }).where(eq(wallets.id, id));
  });

  return c.json({ message: "Wallet deleted successfully" });
});

export default walletsRouter;