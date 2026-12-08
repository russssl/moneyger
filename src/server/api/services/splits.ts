import { and, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type db from "@/server/db";
import { categories } from "@/server/db/category";
import { transactions } from "@/server/db/transaction";
import { transactionRates } from "@/server/db/transactionRate";
import { transactionSplits } from "@/server/db/transactionSplit";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Split = { categoryId: string; amount: number };

// For totals by category: left join with `splitsOf`, then group by `partCategory` and sum `partAmount`.
// A split transaction becomes one row per category, any other stays as it is.
export const splitsOf = eq(transactionSplits.transactionId, transactions.id);
export const partCategory = sql<string | null>`coalesce(${transactionSplits.categoryId}, ${transactions.categoryId})`;
export const partAmount = sql<string>`round(coalesce(${transactionSplits.amount}, ${transactions.amount}) * ${transactionRates.rate}, 10)`;

/** Replaces a transaction's splits after checking them. An empty list removes them. */
export async function saveSplits(tx: Tx, userId: string, transaction: { id: string; type: string | null; amount: string }, splits: Split[]) {
  if (splits.length) {
    const ids = splits.map((s) => s.categoryId);
    if (transaction.type === "transfer") throw new HTTPException(400, { message: "Transfers can't be split" });
    if (splits.length < 2) throw new HTTPException(400, { message: "A split needs at least two categories" });
    if (new Set(ids).size !== ids.length) throw new HTTPException(400, { message: "Use each category once" });
    const cents = (value: number) => Math.round(value * 100);
    if (splits.reduce((sum, s) => sum + cents(s.amount), 0) !== cents(Number(transaction.amount))) {
      throw new HTTPException(400, { message: "The parts must add up to the full amount" });
    }
    const owned = await tx.select({ type: categories.type }).from(categories)
      .where(and(inArray(categories.id, ids), eq(categories.createdBy, userId)));
    if (owned.length !== ids.length || owned.some((c) => c.type !== transaction.type)) {
      throw new HTTPException(400, { message: "Invalid category" });
    }
  }
  await tx.delete(transactionSplits).where(eq(transactionSplits.transactionId, transaction.id));
  if (splits.length) {
    await tx.insert(transactionSplits).values(splits.map((s) => ({ transactionId: transaction.id, categoryId: s.categoryId, amount: String(s.amount) })));
  }
}
