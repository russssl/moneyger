import {
  pgTable,
  timestamp,
  varchar,
  numeric,
  boolean,
  index,
} from "drizzle-orm/pg-core";
import { user } from "./user";
import { relations } from "drizzle-orm";
import { transactions } from "./transaction";

export const wallets = pgTable("wallet", {
  id: varchar("id", { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 255 }).notNull(),
  isSavingAccount: boolean("is_saving_account").default(false),
  savingAccountGoal: numeric("saving_account_goal").default("0"),
  description: varchar("description", { length: 255 }),
  iconName: varchar("icon_name", { length: 255 }),
  color: varchar("color", { length: 7 }),
  // Archived wallets are hidden and closed at zero; their history stays
  archivedAt: timestamp("archived_at"),
  currency: varchar("currency", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("wallet_user_idx").on(t.userId)]);

export const walletsRelations = relations(wallets, ({ one, many }) => ({
  user: one(user, { fields: [wallets.userId], references: [user.id] }),
  transactions: many(transactions, { relationName: "transactionWallet" }),
}));

// `balance` isn't a column: the API adds it from the daily summaries
export type Wallet = typeof wallets.$inferSelect & { balance: string };
export type NewWallet = typeof wallets.$inferInsert;
