import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "@/server/db";
import { categories } from "@/server/db/category";
import { transactions } from "@/server/db/transaction";
import { type NewTransfer, transfers } from "@/server/db/transfer";
import { wallets } from "@/server/db/wallet";
import { dayOf, getPeriodBounds, getTimeZone, getWalletBalances, incrementDigest, incrementDigestForTransfer } from "./digest";
import { convertExact, saveRate } from "./rates";
import { saveSplits, type Split } from "./splits";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type TransactionInput = {
  walletId: string;
  toWalletId?: string | null;
  amount: string;
  transaction_date: Date;
  description: string;
  categoryId?: string | null;
  recurringId?: string;
  splits?: Split[];
  type: "income" | "expense" | "transfer";
};

/**
 * What the wallet would hold after money leaves it, counted up to the end of that day.
 * Null when it stays at or above zero. Only warns: going below zero is allowed.
 */
export async function overdraftOf(tx: Tx, userId: string, walletId: string, amount: string, date: Date) {
  const cutoff = getPeriodBounds(dayOf(date, await getTimeZone(userId, tx)), "day").end;
  const balances = await getWalletBalances(userId, new Date(cutoff.getTime() + 1), tx);
  const balance = Number(balances.get(walletId) ?? 0);
  const after = Math.round((balance - Number(amount)) * 100) / 100;
  return after < 0 ? { balance, after } : null;
}

/** Records a transaction with its rate and summaries. The caller holds the user's ledger lock. */
export async function createTransaction(tx: Tx, user: { id: string; currency?: string | null }, input: TransactionInput) {
  const { walletId, toWalletId, amount, transaction_date, description, categoryId, recurringId, type } = input;
  const splits = input.splits ?? [];

  const wallet = await tx.query.wallets.findFirst({
    where: and(
      eq(wallets.id, walletId),
      eq(wallets.userId, user.id),
    ),
  });

  if (!wallet || wallet.archivedAt) {
    throw new HTTPException(404, { message: "We couldn't find that wallet." });
  }

  if (type !== "transfer" && categoryId && !splits.length) {
    const cat = await tx.query.categories.findFirst({
      where: and(eq(categories.id, categoryId), eq(categories.createdBy, user.id)),
    });
    if (!cat) throw new HTTPException(400, { message: "Invalid category" });
    if (cat.type !== type) throw new HTTPException(400, { message: `Category type mismatch: expected ${type}` });
  } else if (type !== "transfer" && !categoryId && !splits.length) {
    throw new HTTPException(400, { message: "Category required" });
  }

  const transactionValues = {
    userId: user.id,
    walletId,
    amount,
    transaction_date,
    description,
    type,
    recurringId,
    categoryId: type === "transfer" || splits.length ? null : categoryId || null,
  };
  const transaction = await tx.insert(transactions).values(transactionValues).returning().execute().then((res) => res[0]);

  if (!transaction) {
    throw new HTTPException(500, { message: "We couldn't save your transaction. Please try again." });
  }


  if (splits.length) await saveSplits(tx, user.id, transaction, splits);

  if (type !== "transfer") {
    await saveRate(tx, transaction.id, wallet.currency, user.currency ?? "USD");
    await incrementDigest(tx, { id: transaction.id, walletId, userId: user.id, amount, type, transaction_date }, 1);
    return transaction;
  }
  
  if (!toWalletId) {
    throw new HTTPException(400, { message: "Select a destination wallet to create a transfer." });
  }

  const destinationWallet = await tx.query.wallets.findFirst({
    where: and(
      eq(wallets.id, toWalletId),
      eq(wallets.userId, user.id),
    ),
  });

  if (!wallet?.currency || !destinationWallet?.currency || destinationWallet.archivedAt) {
    throw new HTTPException(404, { message: "We couldn't find one of the wallets needed for this transfer." });
  }

  const transfer: NewTransfer = {
    userId: user.id,
    transactionId: transaction.id,
    fromWalletId: walletId,
    toWalletId: toWalletId,
    amountSent: amount,
    amountReceived: amount,
    exchangeRate: "1",
  }
  const rate = await saveRate(tx, transaction.id, wallet.currency, destinationWallet.currency);
  transfer.exchangeRate = String(rate);
  transfer.amountReceived = await convertExact(tx, transfer.amountSent, transfer.exchangeRate);

  await tx.insert(transfers).values(transfer).execute();
  await incrementDigestForTransfer(tx, transfer, user.id, transaction_date, 1);

  return transaction;
}
