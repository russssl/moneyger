import { Hono } from "hono";
import { type AuthVariables } from "../authenticate";
import { authenticated, getUserData } from "../authenticate";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { getBalanceAtDateFromDigest, getIncomeExpenseSeriesFromDigest, getUserDigests, getWalletDigests } from "../services/digest";

const digestRouter = new Hono<AuthVariables>();

digestRouter.get(
  "/",
  authenticated,
  zValidator(
    "query",
    z.object({
      walletId: z.string().optional(),
      period: z.enum(["day", "week", "month"]).default("month"),
      from: z.coerce.date(),
      to: z.coerce.date(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { walletId, period, from, to } = c.req.valid("query");

    if (walletId) {
      const data = await getWalletDigests(user.id, walletId, period, from, to);
      return c.json(data);
    }
    const data = await getUserDigests(user.id, period, from, to);
    return c.json(data);
  },
);

digestRouter.get(
  "/series",
  authenticated,
  zValidator(
    "query",
    z.object({
      period: z.enum(["day", "week", "month"]).default("month"),
      from: z.coerce.date(),
      to: z.coerce.date(),
      walletId: z.string().optional(),
    }),
  ),
  async (c) => {
    const { user } = await getUserData(c);
    const { period, from, to, walletId } = c.req.valid("query");
    const mainCurrency = (user as { currency?: string | null }).currency ?? "USD";
    const data = await getIncomeExpenseSeriesFromDigest(user.id, period, from, to, mainCurrency, walletId);
    return c.json(data);
  },
);

digestRouter.get(
  "/balance-at",
  authenticated,
  zValidator("query", z.object({ date: z.coerce.date() })),
  async (c) => {
    const { user } = await getUserData(c);
    const { date } = c.req.valid("query");
    const mainCurrency = (user as { currency?: string | null }).currency ?? "USD";
    const balance = await getBalanceAtDateFromDigest(user.id, date, mainCurrency);
    return c.json({ balance, currency: mainCurrency });
  },
);

export default digestRouter;
