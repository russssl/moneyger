import { pgTable, timestamp, varchar, numeric, integer, index } from "drizzle-orm/pg-core";
import { user } from "./user";
import { wallets } from "./wallet";

export const wishlist = pgTable("wishlist_item", {
  id: varchar("id", { length: 255 }).primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => user.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  price: numeric("price").notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  walletId: varchar("wallet_id", { length: 255 }).references(() => wallets.id, { onDelete: "set null" }),
  url: varchar("url", { length: 500 }),
  priority: integer("priority").default(1).notNull(),
  // The order the user wants to buy things in
  position: integer("position").default(0).notNull(),
  targetDate: varchar("target_date", { length: 10 }),
  boughtAt: timestamp("bought_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("wishlist_user_idx").on(t.userId)]);

export type WishlistItem = typeof wishlist.$inferSelect;
