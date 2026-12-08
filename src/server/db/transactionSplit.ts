import { pgTable, varchar, numeric, primaryKey, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { transactions } from "./transaction";
import { categories } from "./category";

// One transaction divided over categories. The amounts add up to the transaction's,
// which then has no category of its own.
export const transactionSplits = pgTable("transaction_split", {
  transactionId: varchar("transaction_id", { length: 255 }).notNull().references(() => transactions.id, { onDelete: "cascade", onUpdate: "cascade" }),
  categoryId: varchar("category_id", { length: 255 }).notNull().references(() => categories.id),
  amount: numeric("amount").notNull(),
}, (t) => [
  primaryKey({ columns: [t.transactionId, t.categoryId] }),
  index("transaction_split_category_idx").on(t.categoryId),
]);

export const transactionSplitsRelations = relations(transactionSplits, ({ one }) => ({
  transaction: one(transactions, { fields: [transactionSplits.transactionId], references: [transactions.id] }),
  category: one(categories, { fields: [transactionSplits.categoryId], references: [categories.id] }),
}));
