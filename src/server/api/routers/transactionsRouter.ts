import { Hono } from "hono";
import { type AuthVariables } from "../authenticate";
import { authenticated, getUserData } from "../authenticate";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { and, eq, gte, ilike, inArray, lte, not, sql } from "drizzle-orm";
import { DateTime } from "luxon";
import db from "@/server/db";
import { type NewTransaction, transactions } from "@/server/db/transaction";
import {  wallets } from "@/server/db/wallet";
import { categories } from "@/server/db/category";
import { transfers } from "@/server/db/transfer";
import { transactionSplits } from "@/server/db/transactionSplit";
import { convertExact } from "../services/rates";
import { createTransaction, overdraftOf } from "../services/createTransaction";
import { claimOccurrence } from "../services/recurring";
import { saveSplits } from "../services/splits";
import { HTTPException } from "hono/http-exception";
import { getTimeZone, incrementDigest, incrementDigestForTransfer, lockLedger } from "../services/digest";

const transactionsRouter = new Hono<AuthVariables>();

const amountSchema = z.number().positive("Amount must be positive").finite().multipleOf(0.01, "Use at most two decimals").max(1_000_000_000);
const dateSchema = z.string().min(1).pipe(z.coerce.date());
const splitsSchema = z.array(z.object({ categoryId: z.string(), amount: amountSchema })).max(20);

/** History of an archived wallet is read-only, otherwise it would no longer close at zero. */
async function assertOpenWallets(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], transaction: { id: string; walletId: string }) {
  const transfer = await tx.query.transfers.findFirst({ where: eq(transfers.transactionId, transaction.id) });
  const involved = await tx.query.wallets.findMany({
    where: inArray(wallets.id, [transaction.walletId, ...(transfer ? [transfer.toWalletId] : [])]),
  });
  if (involved.some((w) => w.archivedAt)) {
    throw new HTTPException(400, { message: "This transaction belongs to a deleted wallet and can't be changed." });
  }
}

// What was typed before, with where it went last time
transactionsRouter.get("/suggestions", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const result = await db.execute(sql`
    select description, type, wallet_id as "walletId", category_id as "categoryId" from (
      select distinct on (type, lower(description)) description, type, wallet_id, category_id, transaction_date,
        count(*) over (partition by type, lower(description)) as uses
      from "transaction"
      where user_id = ${user.id} and type in ('income', 'expense') and description <> ''
      order by type, lower(description), transaction_date desc
    ) as latest
    order by uses desc, transaction_date desc
    limit 500`);
  return c.json(result.rows);
});

transactionsRouter.get("/", authenticated, zValidator("query", z.object({
  walletId: z.string().optional(),
  /** A calendar day (YYYY-MM-DD) in the user's time zone */
  transaction_date: z.string().date().optional(),
  description: z.string().optional(),
  type: z.enum(["income", "expense", "transfer"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { walletId, transaction_date, description, type: typeFilter, limit, offset } = c.req.valid("query");

  const pagination = {
    limit: limit ?? 100,
    offset: offset ?? 0,
  };

  const escapedDescription = description?.trim().replace(/[%_\\]/g, "\\$&");
  // The whole day in the user's zone; transactions keep their time of day
  const day = transaction_date ? DateTime.fromISO(transaction_date, { zone: await getTimeZone(user.id) }) : null;
  const where = and(
    eq(transactions.userId, user.id),
    walletId ? eq(transactions.walletId, walletId) : undefined,
    day ? gte(transactions.transaction_date, day.startOf("day").toJSDate()) : undefined,
    day ? lte(transactions.transaction_date, day.endOf("day").toJSDate()) : undefined,
    escapedDescription ? ilike(transactions.description, `%${escapedDescription}%`) : undefined,
    typeFilter ? eq(transactions.type, typeFilter) : undefined,
    not(eq(transactions.type, "adjustment")),
  );

  const [countResult] = await db
    .select({ count: sql<number>`cast(count(${transactions.id}) as int)` })
    .from(transactions)
    .where(where);

  const transactionsData = await db.query.transactions.findMany({
    where,
    with: {
      wallet: {
        columns: {
          name: true,
          currency: true,
        },
      },
      category: {
        columns: {
          id: true,
          name: true,
          iconName: true,
          type: true,
        },
      },
      splits: {
        columns: { categoryId: true, amount: true },
        with: { category: { columns: { name: true, iconName: true } } },
      },
      transfers: {
        columns: {
          id: true,
        },
        with: {
          fromWallet: {
            columns: {
              name: true,
            },
          },
          toWallet: {
            columns: {
              name: true,
            },
          },
        },
      },
    },
    ...pagination,
    // Ties broken so pages don't repeat or skip rows that share a timestamp
    orderBy: (transactions, { desc }) => [desc(transactions.transaction_date), desc(transactions.createdAt), desc(transactions.id)],
  });

  return c.json({
    items: transactionsData,
    total: countResult?.count ?? 0,
    limit: pagination.limit,
    offset: pagination.offset,
  });
})

transactionsRouter.get("/:id", authenticated, zValidator("param", z.object({
  id: z.string(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { id } = c.req.valid("param");
  const transactionData = await db.query.transactions.findFirst({
    where: and(
      eq(transactions.userId, user.id),
      eq(transactions.id, id),
      not(eq(transactions.type, "adjustment")),
    ),
  });

  if (!transactionData) {
    throw new HTTPException(404, { message: "We couldn't find that transaction." });
  }

  return c.json(transactionData);
});

transactionsRouter.post("/", authenticated, zValidator("json", z.object({
  walletId: z.string(),
  toWalletId: z.string().optional(),
  amount: amountSchema,
  transaction_date: dateSchema,
  description: z.string().max(255),
  categoryId: z.string().optional(),
  splits: splitsSchema.optional(),
  type: z.enum(["income", "expense", "transfer"]),
  recurring: z.object({ id: z.string(), date: z.string().date() }).optional(),
  confirmOverdraft: z.boolean().optional(),
}).superRefine((data, ctx) => {
  if (data.type === "transfer" && !data.toWalletId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toWalletId"], message: "Destination wallet required for transfers" });
  }
  if (data.type !== "transfer" && data.toWalletId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toWalletId"], message: "Destination wallet only for transfers" });
  }
  if (data.type !== "transfer" && !data.categoryId && !data.splits?.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["categoryId"], message: "Category required for income/expense" });
  }
  if (data.type === "transfer" && data.walletId === data.toWalletId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toWalletId"], message: "Source and destination must differ" });
  }
})), async (c) => {
  const { user } = await getUserData(c);
  const { walletId, toWalletId, amount, transaction_date, description, categoryId, splits, type, recurring, confirmOverdraft } = c.req.valid("json");

  const input = { walletId, toWalletId, amount: String(amount), transaction_date, description, categoryId, splits, type, recurringId: recurring?.id };
  const result = await db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    if (type !== "income" && !confirmOverdraft) {
      const overdraft = await overdraftOf(tx, user.id, walletId, input.amount, transaction_date);
      if (overdraft) return { overdraft };
    }
    if (recurring) await claimOccurrence(tx, user.id, recurring, type);
    return { transaction: await createTransaction(tx, user, input) };
  });
  if ("overdraft" in result) {
    const wallet = await db.query.wallets.findFirst({ where: and(eq(wallets.id, walletId), eq(wallets.userId, user.id)) });
    return c.json({ code: "overdraft", message: "This would leave the wallet below zero.", currency: wallet?.currency ?? "USD", ...result.overdraft }, 409);
  }
  return c.json(result.transaction);
});

transactionsRouter.post("/:id", authenticated, zValidator("param", z.object({
  id: z.string(),
})), zValidator("json", z.object({
  amount: amountSchema,
  transaction_date: dateSchema,
  description: z.string().max(255),
  categoryId: z.string().optional(),
  splits: splitsSchema.optional(),
})),
async (c) => {
  const { user } = await getUserData(c);
  const { id } = c.req.valid("param");
  const { amount, transaction_date, description, categoryId, splits } = c.req.valid("json");
  
  const transactionData = await db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    // Opening and closing balances belong to their wallet and aren't edited here
    const [transaction] = await tx.select().from(transactions).where(and(
      eq(transactions.id, id),
      eq(transactions.userId, user.id),
      not(eq(transactions.type, "adjustment")),
    ));
    if (!transaction) {
      throw new HTTPException(404, { message: "We couldn't find that transaction." });
    }
    await assertOpenWallets(tx, transaction);
    if (transaction.type !== "transfer") {
      // Income and expenses always keep a category or a split
      const unchanged = categoryId === undefined && (splits === undefined || (!splits.length && !!transaction.categoryId));
      if (!unchanged && !splits?.length && !categoryId) {
        throw new HTTPException(400, { message: "Category required" });
      }
    }
    if (transaction.type === "transfer" && categoryId !== undefined) {
      throw new HTTPException(400, { message: "Cannot change category for transfers" });
    }
    if (transaction.type !== "transfer" && categoryId !== undefined && categoryId) {
      const cat = await tx.query.categories.findFirst({
        where: and(eq(categories.id, categoryId), eq(categories.createdBy, user.id)),
      });
      if (!cat) throw new HTTPException(400, { message: "Invalid category" });
      if (cat.type !== transaction.type) throw new HTTPException(400, { message: `Category type mismatch: expected ${transaction.type}` });
    }
    
    // New parts replace the category; a single category replaces the parts
    if (splits?.length) {
      await saveSplits(tx, user.id, { ...transaction, amount: String(amount) }, splits);
    } else if (categoryId || splits) {
      await saveSplits(tx, user.id, transaction, []);
    } else if (Number(transaction.amount) !== amount) {
      const split = await tx.query.transactionSplits.findFirst({ where: eq(transactionSplits.transactionId, id) });
      if (split) throw new HTTPException(400, { message: "Update the split along with the amount" });
    }

    const updateValues: Partial<NewTransaction> = {
      amount: String(amount),
      transaction_date,
      description,
      ...(splits?.length ? { categoryId: null } : categoryId !== undefined && { categoryId: categoryId || null }),
    };
    const updatedTransaction = await tx.update(transactions).set(updateValues).where(and(
      eq(transactions.id, id),
      eq(transactions.userId, user.id),
    )).returning().execute().then((res) => res[0]);

    if (!updatedTransaction) {
      throw new HTTPException(500, { message: "We couldn't update this transaction. Please try again." });
    }


    if (updatedTransaction.type !== "transfer") {
      // digest: revert old, apply new (handles date/amount changes)
      await incrementDigest(tx, { walletId: transaction.walletId, userId: user.id, amount: transaction.amount, type: transaction.type, transaction_date: transaction.transaction_date, id: transaction.id }, -1);
      await incrementDigest(tx, { walletId: updatedTransaction.walletId, userId: user.id, amount: updatedTransaction.amount, type: updatedTransaction.type, transaction_date: updatedTransaction.transaction_date, id: updatedTransaction.id }, 1);
    } else if (updatedTransaction.type === "transfer") {

      const transfer = await tx.query.transfers.findFirst({
        where: and(
          eq(transfers.transactionId, transaction.id),
          eq(transfers.fromWalletId, transaction.walletId),
          eq(transfers.userId, user.id),
        ),
      });

      if (!transfer) {
        throw new HTTPException(404, { message: "We couldn't find that transfer." });
      }

      const transferWallets = await tx.query.wallets.findMany({
        where: and(
          inArray(wallets.id, [transfer.fromWalletId, transfer.toWalletId]),
          eq(wallets.userId, user.id),
        ),
      });
      const fromWallet = transferWallets.find((w) => w.id === transfer.fromWalletId);
      const toWallet = transferWallets.find((w) => w.id === transfer.toWalletId);
      if (!fromWallet || !toWallet) {
        throw new HTTPException(404, { message: "We couldn't find that wallet." });
      }

      // A new amount is converted at the rate the transfer was made with
      const newAmountSent = String(amount);
      const newAmountReceived = await convertExact(tx, newAmountSent, transfer.exchangeRate);
      await tx.update(transfers).set({
        amountSent: newAmountSent,
        amountReceived: newAmountReceived,
      }).where(and(eq(transfers.transactionId, transaction.id), eq(transfers.userId, user.id))).execute();
      // digest: revert old transfer (old date/amounts) and apply new
      await incrementDigestForTransfer(tx, transfer, user.id, new Date(transaction.transaction_date ?? new Date()), -1);
      await incrementDigestForTransfer(tx, { ...transfer, amountSent: newAmountSent, amountReceived: newAmountReceived }, user.id, new Date(updatedTransaction.transaction_date ?? new Date()), 1);

    } else {
      throw new HTTPException(400, { message: "Invalid transaction type." });
    }
    return updatedTransaction;
  });

  if (!transactionData) {
    throw new HTTPException(404, { message: "We couldn't find that transaction." });
  }

  return c.json(transactionData);
});

transactionsRouter.delete("/:id", authenticated, zValidator("param", z.object({
  id: z.string(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { id } = c.req.valid("param");

  const transaction = await db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    const [transaction] = await tx.select().from(transactions).where(and(
      eq(transactions.id, id),
      eq(transactions.userId, user.id),
      not(eq(transactions.type, "adjustment")),
    ));

    if (!transaction) {
      throw new HTTPException(404, { message: "We couldn't find that transaction." });
    }
    await assertOpenWallets(tx, transaction);

    const wallet = await tx.query.wallets.findFirst({
      where: and(
        eq(wallets.id, transaction.walletId),
        eq(wallets.userId, user.id),
      ),
    });
  
    if (!wallet) {
      throw new HTTPException(404, { message: "We couldn't find that wallet." });
    }

    if (transaction.type !== "transfer") {

      await incrementDigest(tx, { walletId: transaction.walletId, userId: user.id, amount: transaction.amount, type: transaction.type, transaction_date: transaction.transaction_date, id: transaction.id }, -1);

      // delete transaction
      await tx.delete(transactions).where(eq(transactions.id, transaction.id)).execute();

      return transaction;
    }

    const transfer = await tx.query.transfers.findFirst({
      where: and(
        eq(transfers.transactionId, transaction.id),
        eq(transfers.fromWalletId, transaction.walletId),
        eq(transfers.userId, user.id),
      ),
    });

    if (!transfer) {
      throw new HTTPException(404, { message: "We couldn't find that transfer." });
    }

    const destinationWallet = await tx.query.wallets.findFirst({
      where: and(
        eq(wallets.id, transfer.toWalletId),
        eq(wallets.userId, user.id),
      ),
    });
  
    if (!destinationWallet) {
      throw new HTTPException(404, { message: "We couldn't find the destination wallet for this transfer." });
    }

    await incrementDigestForTransfer(tx, transfer, user.id, new Date(transaction.transaction_date ?? new Date()), -1);

    await tx.delete(transfers).where(and(
      eq(transfers.transactionId, transaction.id),
      eq(transfers.userId, user.id),
    )).execute();
    await tx.delete(transactions).where(and(
      eq(transactions.id, transaction.id),
      eq(transactions.userId, user.id),
    )).execute();

    return transaction;
  });
  return c.json(transaction);
});

export default transactionsRouter;