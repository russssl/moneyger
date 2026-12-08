import {
  pgTable,
  timestamp,
  varchar,
  numeric,
  index,
} from "drizzle-orm/pg-core";
import { user } from "./user";
import { wallets } from "./wallet";
import { relations } from "drizzle-orm";
import { categories } from "./category";
import { transfers } from "./transfer";
import { recurring } from "./recurring";
import { transactionSplits } from "./transactionSplit";

export const transactions = pgTable("transaction", {
  id: varchar("id", { length: 255 })
    .notNull()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .references(() => user.id, { onDelete: "cascade", onUpdate: "cascade" }),
  walletId: varchar("wallet_id", { length: 255 })
    .notNull()
    .references(() => wallets.id, { onDelete: "cascade", onUpdate: "cascade" }),
  amount: numeric("amount").notNull(),
  transaction_date: timestamp("transaction_date"),
  description: varchar("description", { length: 255 }),
  categoryId: varchar("category_id", { length: 255 })
    .references(() => categories.id, { onDelete: "set null", onUpdate: "cascade" }),
  // Set when a recurring item created this, so the forecast doesn't count it twice
  recurringId: varchar("recurring_id", { length: 255 }).references(() => recurring.id, { onDelete: "set null" }),
  type: varchar("type", { length: 255 }), // should be one of the following: "income", "expense", "transfer", "adjustment"
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  index("transaction_user_date_idx").on(t.userId, t.transaction_date),
  index("transaction_wallet_idx").on(t.walletId),
  index("transaction_category_idx").on(t.categoryId),
]);

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  user: one(user, { fields: [transactions.userId], references: [user.id] }),
  wallet: one(wallets, {
    fields: [transactions.walletId],
    references: [wallets.id],
    relationName: "transactionWallet",
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
    relationName: "transactionCategory",
  }),
  transfers: many(transfers),
  splits: many(transactionSplits),
}));

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type TransactionWithWallet = Transaction & {
  wallet: {
    name: string | null;
    currency: string | null;
  };
};
export type TransactionWithCategory = Transaction & {
  wallet: {
    name: string | null;
    currency: string | null;
  };
  category: {
    id: string;
    name: string;
    iconName: string | null;
    type: string;
  } | null;
  splits?: {
    categoryId: string;
    amount: string;
    category: { name: string; iconName: string | null } | null;
  }[];
  transfers?: {
    id: string;
    fromWallet?: {
      name: string | null;
    } | null;
    toWallet?: {
      name: string | null;
    } | null;
  }[];
};
