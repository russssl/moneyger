import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import db from "@/server/db";
import { wallets } from "@/server/db/wallet";
import { wishlist } from "@/server/db/wishlist";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";

const wishlistRouter = new Hono<AuthVariables>();

const isWebLink = (value: string) => {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !!url.hostname;
  } catch {
    return false;
  }
};

const fields = z.object({
  name: z.string().trim().min(1).max(100),
  price: z.number().positive("Price must be positive").finite().multipleOf(0.01, "Use at most two decimals").max(1_000_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  walletId: z.string().nullable(),
  // Only web links, since it's shown as one
  priority: z.number().int().min(0).max(2),
  targetDate: z.string().date().nullable(),
  url: z.string().trim().max(500).refine((v) => v === "" || isWebLink(v), "Use a full link starting with http").nullable(),
});

async function checkWallet(userId: string, walletId: string | null) {
  if (!walletId) return;
  const own = await db.query.wallets.findFirst({ where: and(eq(wallets.id, walletId), eq(wallets.userId, userId)) });
  if (!own) throw new HTTPException(400, { message: "We couldn't find that wallet." });
}

wishlistRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  return c.json(await db.select().from(wishlist).where(eq(wishlist.userId, user.id)).orderBy(asc(wishlist.position), asc(wishlist.createdAt)));
});

// createdAt and boughtAt let an undone delete come back as it was
wishlistRouter.post("/", authenticated, zValidator("json", fields.extend({ createdAt: z.string().datetime().optional(), boughtAt: z.string().datetime().nullable().optional() })), async (c) => {
  const { user } = await getUserData(c);
  const { createdAt, boughtAt, ...input } = c.req.valid("json");
  await checkWallet(user.id, input.walletId);
  const [last] = await db.select({ position: sql<number>`coalesce(max(${wishlist.position}), -1)` }).from(wishlist).where(eq(wishlist.userId, user.id));
  const [item] = await db.insert(wishlist).values({
    ...input,
    position: (last?.position ?? -1) + 1,
    price: String(input.price),
    url: input.url || null,
    userId: user.id,
    createdAt: createdAt ? new Date(createdAt) : undefined,
    boughtAt: boughtAt ? new Date(boughtAt) : null,
  }).returning();
  return c.json(item);
});

// Registered before "/:id", which would otherwise take "order" for an id
wishlistRouter.post("/order", authenticated, zValidator("json", z.object({ ids: z.array(z.string()).max(500) })), async (c) => {
  const { user } = await getUserData(c);
  const { ids } = c.req.valid("json");
  await db.transaction(async (tx) => {
    for (const [position, id] of ids.entries()) {
      await tx.update(wishlist).set({ position }).where(and(eq(wishlist.id, id), eq(wishlist.userId, user.id)));
    }
  });
  return c.json({ ok: true });
});

wishlistRouter.post("/:id", authenticated, zValidator("json", fields.partial().extend({ bought: z.boolean().optional() }).refine((v) => Object.keys(v).length > 0, "Nothing to change")), async (c) => {
  const { user } = await getUserData(c);
  const { bought, price, ...input } = c.req.valid("json");
  if (input.walletId !== undefined) await checkWallet(user.id, input.walletId);
  const [item] = await db.update(wishlist)
    .set({
      ...input,
      ...(input.url !== undefined && { url: input.url || null }),
      ...(price !== undefined && { price: String(price) }),
      ...(bought !== undefined && { boughtAt: bought ? new Date() : null }),
    })
    .where(and(eq(wishlist.id, c.req.param("id")), eq(wishlist.userId, user.id)))
    .returning();
  if (!item) throw new HTTPException(404, { message: "We couldn't find that item." });
  return c.json(item);
});

wishlistRouter.delete("/:id", authenticated, async (c) => {
  const { user } = await getUserData(c);
  await db.delete(wishlist).where(and(eq(wishlist.id, c.req.param("id")), eq(wishlist.userId, user.id)));
  return c.json({ ok: true });
});

export default wishlistRouter;
