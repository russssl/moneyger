import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { DateTime } from "luxon";
import { z } from "zod";
import db from "@/server/db";
import { categories } from "@/server/db/category";
import { recurring } from "@/server/db/recurring";
import { wallets } from "@/server/db/wallet";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { getTimeZone, lockLedger } from "../services/digest";
import { confirmedAmounts, FLEXIBLE_DAYS, handleOccurrence, occurrenceDate, postDue, today } from "../services/recurring";
import { varyingAmount } from "../services/varying";

const recurringRouter = new Hono<AuthVariables>();

const amount = z.number().positive("Amount must be positive").finite().multipleOf(0.01, "Use at most two decimals").max(1_000_000_000);
const day = z.string().date();

const ahead = (date: string) => DateTime.fromISO(date).plus({ days: FLEXIBLE_DAYS }).toISODate()!;
const SUGGEST_AFTER = 3;
const SUGGEST_GAP = 0.1;

const waitsAround = (rule: { flexible: boolean; autoPost: boolean }) => rule.flexible && !rule.autoPost;

/** The estimate, when it has drifted far enough from the amount the item was set up with. */
const suggestionFor = (set: string, estimate: number | null, confirmed: number) =>
  estimate !== null && confirmed >= SUGGEST_AFTER && Math.abs(estimate - Number(set)) >= Number(set) * SUGGEST_GAP ? estimate : null;

recurringRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  await postDue(user.id);

  const rules = await db.select().from(recurring).where(eq(recurring.userId, user.id)).orderBy(asc(recurring.nextDate));
  const owned = await db.select().from(wallets).where(eq(wallets.userId, user.id));
  const byId = new Map(owned.map((w) => [w.id, w]));
  const now = today(await getTimeZone(user.id));
  const confirmed = await confirmedAmounts(user.id, rules.filter((r) => r.variable).map((r) => r.id));

  return c.json(rules.map((rule) => {
    const history = confirmed.get(rule.id);
    const estimate = history ? Math.round(varyingAmount(history).amount * 100) / 100 : null;
    return {
      ...rule,
      estimate,
      suggestion: suggestionFor(rule.amount, estimate, history?.length ?? 0),
      walletName: byId.get(rule.walletId)?.name ?? "",
      currency: byId.get(rule.walletId)?.currency ?? "USD",
      toWalletName: rule.toWalletId ? byId.get(rule.toWalletId)?.name ?? null : null,
      due: rule.nextDate <= (waitsAround(rule) ? ahead(now) : now),
      early: waitsAround(rule) && rule.nextDate > now && rule.nextDate <= ahead(now),
    };
  }));
});

const fields = z.object({
  walletId: z.string(),
  toWalletId: z.string().optional(),
  categoryId: z.string().optional(),
  type: z.enum(["income", "expense", "transfer"]),
  amount,
  description: z.string().trim().min(1).max(255),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  autoPost: z.boolean(),
  flexible: z.boolean().optional(),
  variable: z.boolean().optional(),
});
type Fields = z.infer<typeof fields>;

/** Checks the wallets, category and date a rule points to; the same for a new rule and an edited one. */
async function check(userId: string, input: Fields, date: string) {
  // Past occurrences of an automatic rule are all posted at once, so the date can't be far back
  const now = today(await getTimeZone(userId));
  const earliest = DateTime.fromISO(now).minus({ years: 1 }).toISODate()!;
  const latest = DateTime.fromISO(now).plus({ years: 10 }).toISODate()!;
  if (date < earliest || date > latest) {
    throw new HTTPException(400, { message: "Choose a date within the last year." });
  }

  const isTransfer = input.type === "transfer";
  if (isTransfer && (!input.toWalletId || input.toWalletId === input.walletId)) {
    throw new HTTPException(400, { message: "Choose a different destination wallet." });
  }
  const walletIds = isTransfer ? [input.walletId, input.toWalletId!] : [input.walletId];
  const found = await db.select({ id: wallets.id }).from(wallets)
    .where(and(eq(wallets.userId, userId), inArray(wallets.id, walletIds), isNull(wallets.archivedAt)));
  if (found.length !== walletIds.length) throw new HTTPException(404, { message: "We couldn't find that wallet." });

  if (!isTransfer) {
    const category = input.categoryId
      ? await db.query.categories.findFirst({ where: and(eq(categories.id, input.categoryId), eq(categories.createdBy, userId)) })
      : undefined;
    if (category?.type !== input.type) throw new HTTPException(400, { message: "Choose a category." });
  }
}

const values = (input: Fields) => ({
  walletId: input.walletId,
  type: input.type,
  amount: String(input.amount),
  description: input.description,
  frequency: input.frequency,
  autoPost: input.autoPost,
  flexible: !input.autoPost && !!input.flexible,
  variable: !input.autoPost && input.type !== "transfer" && !!input.variable,
  toWalletId: input.type === "transfer" ? input.toWalletId : null,
  categoryId: input.type === "transfer" ? null : input.categoryId,
});

type Schedule = { startDate: string; occurrences: number; nextDate: string };

function skipPast(schedule: Schedule, frequency: Fields["frequency"], now: string): Schedule {
  let { occurrences, nextDate } = schedule;
  while (nextDate < now) nextDate = occurrenceDate(schedule.startDate, frequency, ++occurrences);
  return { startDate: schedule.startDate, occurrences, nextDate };
}

const fromToday = (startDate: string, frequency: Fields["frequency"], now: string) => skipPast({ startDate, occurrences: 0, nextDate: startDate }, frequency, now);

recurringRouter.post("/", authenticated, zValidator("json", fields.extend({ startDate: day })), async (c) => {
  const { user } = await getUserData(c);
  const input = c.req.valid("json");
  await check(user.id, input, input.startDate);

  const now = today(await getTimeZone(user.id));
  const [rule] = await db.insert(recurring).values({
    ...values(input),
    userId: user.id,
    ...(input.autoPost ? fromToday(input.startDate, input.frequency, now) : { startDate: input.startDate, nextDate: input.startDate }),
  }).returning();

  await postDue(user.id);
  return c.json(rule);
});

// Changes apply from the next occurrence on; what was already added stays as it is.
recurringRouter.put("/:id", authenticated, zValidator("json", fields.extend({ nextDate: day })), async (c) => {
  const { user } = await getUserData(c);
  const input = c.req.valid("json");
  await check(user.id, input, input.nextDate);

  const updated = await db.transaction(async (tx) => {
    await lockLedger(tx, user.id);
    const [rule] = await tx.select().from(recurring).where(and(eq(recurring.id, c.req.param("id")), eq(recurring.userId, user.id)));
    if (!rule) return null;
    // A new date or frequency starts the schedule over from that date
    const moved = input.nextDate !== rule.nextDate || input.frequency !== rule.frequency;
    const schedule = moved ? { startDate: input.nextDate, occurrences: 0, nextDate: input.nextDate } : { startDate: rule.startDate, occurrences: rule.occurrences, nextDate: rule.nextDate };
    const now = today(await getTimeZone(user.id, tx));
    const [row] = await tx.update(recurring)
      .set({ ...values(input), ...(input.autoPost && (moved || !rule.autoPost) ? skipPast(schedule, input.frequency, now) : moved ? schedule : {}) })
      .where(eq(recurring.id, rule.id))
      .returning();
    return row;
  });
  if (!updated) throw new HTTPException(404, { message: "We couldn't find that item." });

  await postDue(user.id);
  return c.json(updated);
});

recurringRouter.post("/:id/confirm", authenticated, zValidator("json", z.object({ date: day, amount: amount.optional() })), async (c) => {
  const { user } = await getUserData(c);
  const { date, amount: changed } = c.req.valid("json");
  const timezone = await getTimeZone(user.id);
  const [existing] = await db.select().from(recurring).where(and(eq(recurring.id, c.req.param("id")), eq(recurring.userId, user.id)));
  if (!existing) throw new HTTPException(404, { message: "We couldn't find that item." });
  const now = today(timezone);
  if (date > (waitsAround(existing) ? ahead(now) : now)) throw new HTTPException(400, { message: "This one isn't due yet." });

  const owner = { id: user.id, currency: user.currency ?? null, timezone };
  const rule = await handleOccurrence(owner, c.req.param("id"), date, { amount: changed === undefined ? undefined : String(changed) });
  if (!rule) throw new HTTPException(409, { message: "That entry was already handled." });
  return c.json(rule);
});

recurringRouter.post("/:id/amount", authenticated, zValidator("json", z.object({ amount })), async (c) => {
  const { user } = await getUserData(c);
  const [row] = await db.update(recurring)
    .set({ amount: String(c.req.valid("json").amount) })
    .where(and(eq(recurring.id, c.req.param("id")), eq(recurring.userId, user.id)))
    .returning({ id: recurring.id });
  if (!row) throw new HTTPException(404, { message: "We couldn't find that item." });
  return c.json(row);
});

recurringRouter.post("/:id/skip", authenticated, zValidator("json", z.object({ date: day })), async (c) => {
  const { user } = await getUserData(c);
  const owner = { id: user.id, currency: user.currency ?? null, timezone: await getTimeZone(user.id) };
  const rule = await handleOccurrence(owner, c.req.param("id"), c.req.valid("json").date, { skip: true });
  if (!rule) throw new HTTPException(409, { message: "That entry was already handled." });
  return c.json(rule);
});

recurringRouter.delete("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const deleted = await db.delete(recurring)
    .where(and(eq(recurring.id, c.req.param("id")), eq(recurring.userId, user.id)))
    .returning({ id: recurring.id });
  if (!deleted.length) throw new HTTPException(404, { message: "We couldn't find that item." });
  return c.json({ message: "Deleted" });
});

export default recurringRouter;
