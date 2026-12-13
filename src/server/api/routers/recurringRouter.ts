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
import { getTimeZone } from "../services/digest";
import { handleOccurrence, postDue, today } from "../services/recurring";

const recurringRouter = new Hono<AuthVariables>();

const amount = z.number().positive("Amount must be positive").finite().multipleOf(0.01, "Use at most two decimals").max(1_000_000_000);
const day = z.string().date();

recurringRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  await postDue(user.id);

  const rules = await db.select().from(recurring).where(eq(recurring.userId, user.id)).orderBy(asc(recurring.nextDate));
  const owned = await db.select().from(wallets).where(eq(wallets.userId, user.id));
  const byId = new Map(owned.map((w) => [w.id, w]));
  const now = today(await getTimeZone(user.id));

  return c.json(rules.map((rule) => ({
    ...rule,
    walletName: byId.get(rule.walletId)?.name ?? "",
    currency: byId.get(rule.walletId)?.currency ?? "USD",
    toWalletName: rule.toWalletId ? byId.get(rule.toWalletId)?.name ?? null : null,
    due: rule.nextDate <= now,
  })));
});

recurringRouter.post("/", authenticated, zValidator("json", z.object({
  walletId: z.string(),
  toWalletId: z.string().optional(),
  categoryId: z.string().optional(),
  type: z.enum(["income", "expense", "transfer"]),
  amount,
  description: z.string().trim().min(1).max(255),
  frequency: z.enum(["weekly", "monthly", "yearly"]),
  startDate: day,
  autoPost: z.boolean(),
})), async (c) => {
  const { user } = await getUserData(c);
  const input = c.req.valid("json");
  const isTransfer = input.type === "transfer";

  // Past occurrences of an automatic rule are all posted at once, so the start can't be far back
  const now = today(await getTimeZone(user.id));
  const earliest = DateTime.fromISO(now).minus({ years: 1 }).toISODate()!;
  const latest = DateTime.fromISO(now).plus({ years: 10 }).toISODate()!;
  if (input.startDate < earliest || input.startDate > latest) {
    throw new HTTPException(400, { message: "Choose a start date within the last year." });
  }

  if (isTransfer && (!input.toWalletId || input.toWalletId === input.walletId)) {
    throw new HTTPException(400, { message: "Choose a different destination wallet." });
  }
  const walletIds = isTransfer ? [input.walletId, input.toWalletId!] : [input.walletId];
  const found = await db.select({ id: wallets.id }).from(wallets)
    .where(and(eq(wallets.userId, user.id), inArray(wallets.id, walletIds), isNull(wallets.archivedAt)));
  if (found.length !== walletIds.length) throw new HTTPException(404, { message: "We couldn't find that wallet." });

  if (!isTransfer) {
    const category = input.categoryId
      ? await db.query.categories.findFirst({ where: and(eq(categories.id, input.categoryId), eq(categories.createdBy, user.id)) })
      : undefined;
    if (category?.type !== input.type) throw new HTTPException(400, { message: "Choose a category." });
  }

  const [rule] = await db.insert(recurring).values({
    ...input,
    userId: user.id,
    amount: String(input.amount),
    toWalletId: isTransfer ? input.toWalletId : null,
    categoryId: isTransfer ? null : input.categoryId,
    nextDate: input.startDate,
  }).returning();

  await postDue(user.id);
  return c.json(rule);
});

recurringRouter.post("/:id/confirm", authenticated, zValidator("json", z.object({ date: day, amount: amount.optional() })), async (c) => {
  const { user } = await getUserData(c);
  const { date, amount: changed } = c.req.valid("json");
  const timezone = await getTimeZone(user.id);
  if (date > today(timezone)) throw new HTTPException(400, { message: "This one isn't due yet." });

  const owner = { id: user.id, currency: user.currency ?? null, timezone };
  const rule = await handleOccurrence(owner, c.req.param("id"), date, { amount: changed === undefined ? undefined : String(changed) });
  if (!rule) throw new HTTPException(409, { message: "That entry was already handled." });
  return c.json(rule);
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
