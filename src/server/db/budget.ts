import { pgTable, timestamp, varchar, numeric, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./user";
import { categories } from "./category";

// A monthly spending limit for one expense category
export const budgets = pgTable("budget", {
  id: varchar("id", { length: 255 }).primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => user.id, { onDelete: "cascade" }),
  categoryId: varchar("category_id", { length: 255 }).notNull().references(() => categories.id, { onDelete: "cascade" }),
  amount: numeric("amount").notNull(),
  // The main currency when it was set; converted if that changes
  currency: varchar("currency", { length: 3 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("budget_user_category_idx").on(t.userId, t.categoryId)]);
