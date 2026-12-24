import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { HTTPException } from "hono/http-exception";
import { DateTime } from "luxon";
import db from "@/server/db";
import { recurring, type Recurring } from "@/server/db/recurring";
import { transactions } from "@/server/db/transaction";
import { wallets } from "@/server/db/wallet";
import { user as users } from "@/server/db/user";
import { createTransaction } from "./createTransaction";
import { lockLedger } from "./digest";
import { type Confirmed } from "./varying";

const MAX_CATCH_UP = 500;
export const FLEXIBLE_DAYS = 3;
const UNITS = { weekly: "weeks", monthly: "months", yearly: "years" } as const;

/** The day of occurrence `n`. Counted from the start, so the 31st stays the 31st after a short month. */
export const occurrenceDate = (startDate: string, frequency: Recurring["frequency"], n: number) =>
  DateTime.fromISO(startDate, { zone: "utc" }).plus({ [UNITS[frequency]]: n }).toISODate()!;

export const today = (zone: string) => DateTime.now().setZone(zone).toISODate()!;

/** What each rule was confirmed at over the last two years, oldest first. */
export async function confirmedAmounts(userId: string, ruleIds: string[]) {
  const found = new Map<string, Confirmed[]>();
  if (!ruleIds.length) return found;
  const paidFrom = alias(wallets, "paid_from");
  const usual = alias(wallets, "usual_wallet");
  const rows = await db
    .select({ id: transactions.recurringId, amount: transactions.amount, at: transactions.transaction_date })
    .from(transactions)
    .innerJoin(recurring, eq(recurring.id, transactions.recurringId))
    .innerJoin(paidFrom, eq(paidFrom.id, transactions.walletId))
    .innerJoin(usual, eq(usual.id, recurring.walletId))
    .where(and(
      eq(paidFrom.currency, usual.currency),
      eq(transactions.userId, userId),
      inArray(transactions.recurringId, ruleIds),
      gte(transactions.transaction_date, DateTime.now().minus({ years: 2 }).toJSDate()),
    ))
    .orderBy(asc(transactions.transaction_date));
  for (const { id, amount, at } of rows) {
    if (at) found.set(id!, [...(found.get(id!) ?? []), { date: DateTime.fromJSDate(at).toISODate()!, amount: Number(amount) }]);
  }
  return found;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Owner = { id: string; currency: string | null; timezone: string };

async function advance(tx: Tx, rule: Recurring) {
  const occurrences = rule.occurrences + 1;
  const next = { occurrences, nextDate: occurrenceDate(rule.startDate, rule.frequency, occurrences) };
  await tx.update(recurring).set(next).where(eq(recurring.id, rule.id));
  return { ...rule, ...next };
}

export async function claimOccurrence(tx: Tx, userId: string, claim: { id: string; date: string }, type: Recurring["type"]) {
  const [rule] = await tx.select().from(recurring).where(and(eq(recurring.id, claim.id), eq(recurring.userId, userId)));
  if (!rule) throw new HTTPException(404, { message: "We couldn't find that recurring item." });
  if (rule.type !== type) throw new HTTPException(400, { message: "That recurring item is of another type." });
  if (rule.nextDate !== claim.date) throw new HTTPException(409, { message: "That recurring payment was already handled." });
  await advance(tx, rule);
}

async function post(tx: Tx, owner: Owner, rule: Recurring, amount = rule.amount) {
  const now = today(owner.timezone);
  const shift = (days: number) => DateTime.fromISO(rule.nextDate).plus({ days }).toISODate()!;
  // A flexible item is recorded the day it was confirmed, if that is within its window
  const day = rule.flexible
    ? now < shift(-FLEXIBLE_DAYS) ? shift(-FLEXIBLE_DAYS) : now > shift(FLEXIBLE_DAYS) ? shift(FLEXIBLE_DAYS) : now
    : rule.nextDate;
  await createTransaction(tx, owner, {
    ...rule,
    recurringId: rule.id,
    amount,
    // Midday keeps the transaction on its day if the user later changes time zone
    transaction_date: DateTime.fromISO(day, { zone: owner.timezone }).set({ hour: 12 }).toJSDate(),
  });
}

/**
 * Handles the next occurrence of one rule: records it, or only moves on when skipping.
 * `expected` is the day the caller saw, so a repeated request can't handle two occurrences.
 */
export async function handleOccurrence(owner: Owner, id: string, expected: string, action: { skip: true } | { amount?: string }) {
  return db.transaction(async (tx) => {
    await lockLedger(tx, owner.id);
    const [rule] = await tx.select().from(recurring).where(and(eq(recurring.id, id), eq(recurring.userId, owner.id)));
    if (rule?.nextDate !== expected) return null;
    if (!("skip" in action)) await post(tx, owner, rule, action.amount);
    return advance(tx, rule);
  });
}

/** Records every due occurrence of the user's automatic rules. Safe to run at any time and concurrently. */
export async function postDue(userId: string) {
  const [owner] = await db
    .select({ id: users.id, currency: users.currency, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId));
  if (!owner) return;
  const now = today(owner.timezone);

  const due = await db.select({ id: recurring.id }).from(recurring)
    .where(and(eq(recurring.userId, userId), eq(recurring.autoPost, true), lte(recurring.nextDate, now)));

  for (const { id } of due) {
    try {
      // One database transaction per rule: the entries and the new next date are saved together
      await db.transaction(async (tx) => {
        await lockLedger(tx, userId);
        let [rule] = await tx.select().from(recurring).where(eq(recurring.id, id));
        for (let i = 0; rule?.autoPost && rule.nextDate <= now && i < MAX_CATCH_UP; i++) {
          await post(tx, owner, rule);
          rule = await advance(tx, rule);
        }
      });
    } catch (error) {
      console.error(`[recurring] could not post rule ${id}:`, error);
    }
  }
}

export function postDueEveryHour() {
  const run = async () => {
    // A day ahead of UTC covers every time zone; postDue checks the exact local day
    const horizon = DateTime.utc().plus({ days: 1 }).toISODate();
    const owners = await db.selectDistinct({ userId: recurring.userId }).from(recurring)
      .where(and(eq(recurring.autoPost, true), lte(recurring.nextDate, horizon)));
    for (const { userId } of owners) await postDue(userId);
  };
  const safely = () => void run().catch((error) => console.error("[recurring] run failed:", error));
  safely();
  setInterval(safely, 60 * 60 * 1000).unref();
}
