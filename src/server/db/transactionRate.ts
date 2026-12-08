import { pgTable, timestamp, varchar, numeric, primaryKey } from "drizzle-orm/pg-core";
import { transactions } from "./transaction";

// The rate a transaction was recorded with. Rows are never updated; changing the main currency adds one.
export const transactionRates = pgTable("transaction_rate", {
  transactionId: varchar("transaction_id", { length: 255 }).notNull().references(() => transactions.id, { onDelete: "cascade", onUpdate: "cascade" }),
  from: varchar("from", { length: 3 }).notNull(),
  to: varchar("to", { length: 3 }).notNull(),
  rate: numeric("rate").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [primaryKey({ columns: [t.transactionId, t.to] })]);
