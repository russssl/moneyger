import { account, user as users} from "@/server/db/user";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { zValidator } from "@hono/zod-validator";
import db from "@/server/db";
import { lockLedger, rebuildDigests } from "../services/digest";
import { addRatesFor } from "../services/rates";
import { env } from "@/env";
import { isTimeZone } from "../services/timezone";
import { createRateLimiter } from "../middleware/rateLimit";
import { isPasswordCompromised } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { auth } from "@/server/lib/auth";
import { passwordProblem } from "@/server/lib/passwordRules";

const userRouter = new Hono<AuthVariables>();

userRouter.get("/", authenticated, async (c) => {
  const { user } = await getUserData(c);
  return c.json(user);
});

userRouter.get("/me", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const userData = await db.query.user.findFirst({
    where: eq(users.id, user.id),
  });
  return c.json(userData);
});

// Better Auth only allows setting a first password from the server
userRouter.post("/setPassword", authenticated, createRateLimiter("sensitive"), zValidator("json", z.object({
  password: z.string(),
  confirmPassword: z.string(),
})), async (c) => {
  const { password, confirmPassword } = c.req.valid("json");
  if (password !== confirmPassword) return c.json({ error: "Passwords do not match" }, 400);
  const problem = passwordProblem(password);
  if (problem) return c.json({ error: problem }, 400);
  // The plugin only watches Better Auth's own HTTP routes
  if (await isPasswordCompromised(password)) return c.json({ error: "This password has appeared in a data breach. Choose another one." }, 400);

  try {
    await auth.api.setPassword({ body: { newPassword: password }, headers: c.req.raw.headers });
  } catch (error) {
    if (error instanceof APIError) return c.json({ error: error.message }, 400);
    throw error;
  }
  return c.json({ message: "Password set successfully" });
});

userRouter.post("/", authenticated, zValidator("json", z.object({
  // Can't be cleared: every total is kept in the main currency
  currency: z.string().refine((v) => env.SUPPORTED_CURRENCIES.includes(v), { message: `Currency must be one of: ${env.SUPPORTED_CURRENCIES.join(", ")}` }).optional(),
  timezone: z.string().refine(isTimeZone, "Unknown time zone").optional(),
  payday: z.number().int().min(1).max(31).nullable().optional(),
})), async (c) => {
  const { user } = await getUserData(c);

  const { currency, payday, timezone } = c.req.valid("json");

  const userData = await db.query.user.findFirst({
    where: eq(users.id, user.id),
  });

  if (!userData) {
    return c.json({ error: "User not found" }, 400);
  }

  const updateData: Record<string, unknown> = {};
  if (typeof currency !== "undefined") updateData.currency = currency;
  if (typeof payday !== "undefined") updateData.payday = payday;
  if (timezone && timezone !== userData.timezone) updateData.timezone = timezone;

  if (Object.keys(updateData).length > 0) {
    await db.transaction(async (tx) => {
      await tx.update(users).set(updateData).where(eq(users.id, user.id)).execute();
      // Summaries hold amounts in the main currency
      if (currency || updateData.timezone) {
        await lockLedger(tx, user.id);
        if (currency) await addRatesFor(tx, user.id, currency);
        await rebuildDigests(tx, user.id);
      }
    });
  }

  return c.json({ message: "User updated successfully" });
});

userRouter.get("/accounts", authenticated, zValidator("query", z.object({
  providerId: z.string(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { providerId } = c.req.valid("query");

  // Never the password hash or provider tokens
  const accounts = await db.query.account.findMany({
    columns: { id: true, providerId: true, accountId: true, createdAt: true },
    where: and(
      eq(account.userId, user.id),
      ne(account.providerId, providerId),
    ),
  });

  return c.json(accounts);
});

userRouter.delete("/accounts", authenticated, zValidator("query", z.object({
  providerId: z.string(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { providerId } = c.req.valid("query");

  const accountToRemove = await db.query.account.findFirst({
    where: and(
      eq(account.userId, user.id),
      eq(account.providerId, providerId),
    ),
  });

  if (!accountToRemove) {
    return c.json({ error: "Account not found" }, 400);
  }

  const remainingAccounts = await db.query.account.findMany({
    where: eq(account.userId, user.id),
  });
  const remainingAfter = remainingAccounts.filter((a) => a.id !== accountToRemove.id);
  if (remainingAfter.length === 0) {
    return c.json({ error: "Cannot remove last login method. Set a password first." }, 400);
  }

  await db.delete(account).where(eq(account.id, accountToRemove.id)).execute();

  return c.json({ message: "Account deleted successfully" });
});

export default userRouter;