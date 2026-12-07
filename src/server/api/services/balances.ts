import { and, eq, sql } from "drizzle-orm";
import type db from "@/server/db";
import { wallets } from "@/server/db/wallet";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Add each delta to its wallet's balance inside the database, so concurrent writes can't overwrite each other.
 * Rows are updated in id order so that opposite transfers can't deadlock.
 */
export async function adjustBalances(tx: Tx, userId: string, deltas: [walletId: string, delta: number][]) {
  for (const [walletId, delta] of [...deltas].sort(([a], [b]) => a.localeCompare(b))) {
    await tx
      .update(wallets)
      .set({ balance: sql`${wallets.balance} + ${String(delta)}::numeric` })
      .where(and(eq(wallets.id, walletId), eq(wallets.userId, userId)));
  }
}
