import { sql } from "drizzle-orm";
import type db from "@/server/db";
import { transactions } from "@/server/db/transaction";
import { transactionRates } from "@/server/db/transactionRate";
import { getLatestRates } from "./wallets";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Converts at the latest cached rate. Never assumes a rate of 1 between different currencies. */
export async function getConverter(to: string) {
  let rates: Record<string, number> | undefined;
  try {
    rates = { ...(await getLatestRates()), USD: 1 };
  } catch (error) {
    console.warn("[rates] latest rates unavailable:", error);
  }
  return (amount: number, from: string) => {
    if (from === to || amount === 0) return amount;
    const source = rates?.[from];
    const target = rates?.[to];
    if (!source || !target) throw new Error(`No exchange rate from ${from} to ${to}`);
    return (amount * target) / source;
  };
}

/** Records the rate for a new transaction (1 when both sides share a currency) and returns it. */
export async function saveRate(tx: Tx, transactionId: string, from: string, to: string): Promise<number> {
  const rate = from === to ? 1 : (await getConverter(to))(1, from);
  await tx.insert(transactionRates).values({ transactionId, from, to, rate: String(rate) });
  return rate;
}

/**
 * Gives a user's transactions a rate into a new main currency: their original rate,
 * carried on from the original target at today's rate. Existing rows are left alone.
 */
export async function addRatesFor(tx: Tx, userId: string, to: string) {
  const result = await tx.execute(sql`
    select distinct on (r.transaction_id) r.transaction_id as id, r."from" as "from", r."to" as via, r.rate as rate
    from transaction_rate r join "transaction" t on t.id = r.transaction_id
    where t.user_id = ${userId} and t.type <> 'transfer'
    order by r.transaction_id, r.created_at`);
  const rows = result.rows as { id: string; from: string; via: string; rate: string }[];
  const convert = await getConverter(to);
  for (let i = 0; i < rows.length; i += 5000) {
    await tx.insert(transactionRates).values(rows.slice(i, i + 5000).map((r) => ({
      transactionId: r.id,
      from: r.from,
      to,
      rate: String(r.from === to ? 1 : Number(r.rate) * convert(1, r.via)),
    }))).onConflictDoNothing();
  }
}

const literal = (currency: string) => {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`Invalid currency ${currency}`);
  return sql.raw(`'${currency}'`);
};

/** SQL: a transaction's amount in `to`, at its saved rate. */
export const savedAmount = (to: string) =>
  sql<string>`round(${transactions.amount} * (select tr.rate from transaction_rate tr
    where tr.transaction_id = ${transactions}.id and tr."to" = ${literal(to)}), 10)`;

/** amount × rate in exact decimal arithmetic, rounded to cents. */
export async function convertExact(tx: Tx, amount: string, rate: string): Promise<string> {
  const result = await tx.execute(sql`select round(${amount}::numeric * ${rate}::numeric, 2) as value`);
  return (result.rows[0] as { value: string }).value;
}
