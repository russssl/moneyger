import { pgTable, timestamp, varchar, numeric, integer, boolean, index } from "drizzle-orm/pg-core";
import { user } from "./user";
import { wallets } from "./wallet";
import { categories } from "./category";

// A transaction that repeats. Dates are calendar days (YYYY-MM-DD) in the user's time zone.
export const recurring = pgTable("recurring", {
  id: varchar("id", { length: 255 }).primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => user.id, { onDelete: "cascade" }),
  walletId: varchar("wallet_id", { length: 255 }).notNull().references(() => wallets.id, { onDelete: "cascade" }),
  toWalletId: varchar("to_wallet_id", { length: 255 }).references(() => wallets.id, { onDelete: "cascade" }),
  categoryId: varchar("category_id", { length: 255 }).references(() => categories.id, { onDelete: "set null" }),
  type: varchar("type", { length: 20 }).notNull().$type<"income" | "expense" | "transfer">(),
  amount: numeric("amount").notNull(),
  description: varchar("description", { length: 255 }).notNull(),
  frequency: varchar("frequency", { length: 20 }).notNull().$type<"weekly" | "monthly" | "yearly">(),
  startDate: varchar("start_date", { length: 10 }).notNull(),
  // How many occurrences have been handled, and the day the next one falls on
  occurrences: integer("occurrences").default(0).notNull(),
  nextDate: varchar("next_date", { length: 10 }).notNull(),
  autoPost: boolean("auto_post").default(false).notNull(),
  // Not tied to its exact day: it asks for confirmation a few days before and records the day it is confirmed
  flexible: boolean("flexible").default(false).notNull(),
  // The amount differs each time: the forecast uses what it was in past confirmations
  variable: boolean("variable").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("recurring_user_idx").on(t.userId),
  index("recurring_due_idx").on(t.autoPost, t.nextDate),
]);

export type Recurring = typeof recurring.$inferSelect;
export type RecurringItem = Recurring & { walletName: string; currency: string; toWalletName: string | null; due: boolean; early: boolean; estimate: number | null; suggestion: number | null };
