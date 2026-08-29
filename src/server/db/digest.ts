import { pgTable, timestamp, varchar, numeric, integer, index, uniqueIndex } from "drizzle-orm/pg-core";
import { wallets } from "./wallet";
import { user } from "./user";

export const walletDigest = pgTable("wallet_digest", {
  id: varchar("id", { length: 255 }).primaryKey().$defaultFn(() => crypto.randomUUID()),
  walletId: varchar("wallet_id", { length: 255 }).notNull().references(() => wallets.id, { onDelete: "cascade", onUpdate: "cascade" }),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => user.id, { onDelete: "cascade" }),
  period: varchar("period", { length: 20 }).notNull().$type<"day" | "week" | "month">(),
  periodStart: timestamp("period_start", { withTimezone: false }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: false }).notNull(),
  income: numeric("income").default("0").notNull(),
  expense: numeric("expense").default("0").notNull(),
  adjustment: numeric("adjustment").default("0").notNull(),
  count: integer("count").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  uniqueIndex("wallet_digest_unique").on(t.walletId, t.period, t.periodStart),
  index("wallet_digest_user_period_idx").on(t.userId, t.period, t.periodStart),
  index("wallet_digest_wallet_period_idx").on(t.walletId, t.period, t.periodStart),
]);

export type WalletDigest = typeof walletDigest.$inferSelect;
export type NewWalletDigest = typeof walletDigest.$inferInsert;
