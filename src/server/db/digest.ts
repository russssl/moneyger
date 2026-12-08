import { pgTable, timestamp, varchar, numeric, integer, index, primaryKey } from "drizzle-orm/pg-core";
import { wallets } from "./wallet";
import { user } from "./user";

// One row per wallet per UTC day. A cache of the transaction ledger: balances, weeks and months are summed from it.
export const walletDigest = pgTable("wallet_digest", {
  walletId: varchar("wallet_id", { length: 255 }).notNull().references(() => wallets.id, { onDelete: "cascade", onUpdate: "cascade" }),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => user.id, { onDelete: "cascade" }),
  day: timestamp("day", { withTimezone: false }).notNull(),
  income: numeric("income").default("0").notNull(),
  expense: numeric("expense").default("0").notNull(),
  adjustment: numeric("adjustment").default("0").notNull(),
  transferIn: numeric("transfer_in").default("0").notNull(),
  transferOut: numeric("transfer_out").default("0").notNull(),
  // The same flows in the user's main currency, at each transaction's saved rate
  incomeMain: numeric("income_main").default("0").notNull(),
  expenseMain: numeric("expense_main").default("0").notNull(),
  adjustmentMain: numeric("adjustment_main").default("0").notNull(),
  count: integer("count").default(0).notNull(),
}, (t) => [
  primaryKey({ columns: [t.walletId, t.day] }),
  index("wallet_digest_user_day_idx").on(t.userId, t.day),
]);

export type WalletDigest = typeof walletDigest.$inferSelect;
