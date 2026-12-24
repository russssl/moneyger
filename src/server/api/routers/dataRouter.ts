import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { authenticated, type AuthVariables, getUserData } from "../authenticate";
import { exportCsv, importCsv } from "../services/transfer-data";
import { errorCode } from "@/server/lib/errors";

const dataRouter = new Hono<AuthVariables>();

dataRouter.get("/export", authenticated, async (c) => {
  const { user } = await getUserData(c);
  const csv = await exportCsv(user.id, user.currency ?? "USD");
  c.header("Content-Type", "text/csv; charset=utf-8");
  c.header("Content-Disposition", `attachment; filename="moneyger-${new Date().toISOString().slice(0, 10)}.csv"`);
  return c.body(csv);
});

dataRouter.post("/import", authenticated, zValidator("json", z.object({ csv: z.string().max(10_000_000, errorCode("file_too_large")) })), async (c) => {
  const { user } = await getUserData(c);
  return c.json(await importCsv(user, c.req.valid("json").csv));
});

export default dataRouter;
