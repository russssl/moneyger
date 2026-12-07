import { account, type Account, user as users} from "@/server/db/user";
import { wallets } from "@/server/db/wallet";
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
// The same hashing better-auth verifies at sign-in
import { hashPassword, verifyPassword } from "better-auth/crypto";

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

userRouter.post("/setPassword", authenticated, createRateLimiter("sensitive"), zValidator("json", z.object({
  password: z.string().min(8, "Password must be at least 8 characters").regex(/[A-Z]/, "Password must contain at least one uppercase letter").regex(/[a-z]/, "Password must contain at least one lowercase letter").regex(/[0-9]/, "Password must contain at least one number"),
  confirmPassword: z.string(),
})), async (c) => {
  const { user } = await getUserData(c);
  const { password, confirmPassword } = c.req.valid("json");

  if (password !== confirmPassword) {
    return c.json({ error: "Passwords do not match" }, 400);
  }

  // check if user already has credentials provider
  const credentialsAccount = await db.query.account.findFirst({
    where: and(eq(account.userId, user.id), eq(account.providerId, "credential")),
  });

  if (credentialsAccount) {
    return c.json({ error: "Password is already set" }, 400);
  }

  const passwordHash = await hashPassword(password);
  await db.insert(account).values({
    id: crypto.randomUUID(),
    accountId: user.id,
    providerId: "credential",
    userId: user.id,
    password: passwordHash,
  }).execute();

  return c.json({ message: "Password set successfully" });
});

userRouter.post("/", authenticated, zValidator("json", z.object({
  currency: z.string().optional().refine((v) => !v || env.SUPPORTED_CURRENCIES.includes(v), { message: `Currency must be one of: ${env.SUPPORTED_CURRENCIES.join(", ")}` }),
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

userRouter.post("/updatePassword", authenticated, createRateLimiter("sensitive"), zValidator("json", z.object({
  oldPassword: z.string(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").regex(/[A-Z]/, "Password must contain at least one uppercase letter").regex(/[a-z]/, "Password must contain at least one lowercase letter").regex(/[0-9]/, "Password must contain at least one number"),
})), async (c) => {
  const { user } = await getUserData(c);
  const { oldPassword, newPassword } = c.req.valid("json");

  const userData = await db.query.user.findFirst({
    where: eq(users.id, user.id),
    with: {
      accounts: {
        columns: {
          password: true,
          providerId: true,
        },
      },
    },
  });

  const credentialsProvider = userData?.accounts.find((acc: Partial<Account>) => acc.providerId === "credential");
  if (!credentialsProvider) {
    return c.json({ error: "Credentials provider not found" }, 400);
  }

  const isValid = credentialsProvider.password ? await verifyPassword({ hash: credentialsProvider.password, password: oldPassword }) : false;

  if (!isValid) {
    return c.json({ error: "Old password is incorrect" }, 400);
  }

  const passwordHash = await hashPassword(newPassword);
  await db.update(account).set({ password: passwordHash }).where(and(eq(account.userId, user.id), eq(account.providerId, "credential"))).execute();

  return c.json({ message: "Password updated successfully" });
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

userRouter.delete("/", authenticated, createRateLimiter("sensitive"), async (c) => {
  const { user: currentUser } = await getUserData(c);

  // wallets.userId FK is NO ACTION in migration 0000_dark_shinobi_shaw.sql; delete dependents first to avoid FK violation
  await db.delete(wallets).where(eq(wallets.userId, currentUser.id)).execute();
  await db.delete(users).where(eq(users.id, currentUser.id)).execute();

  return c.json({ message: "User deleted successfully" });
});

export default userRouter;