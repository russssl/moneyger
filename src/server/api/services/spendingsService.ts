import { user } from "@/server/db/user";
import { eq } from "drizzle-orm";
import db from "@/server/db";
import { getNetWorthForMonthFromDigest } from "./digest";

export async function getNetWorthForMonth(userId: string, month: number, year: number, cachedUserCurrency?: string | null): Promise<number> {
  let userMainCurrency = cachedUserCurrency ?? null;
  if (!userMainCurrency) {
    const [userRow] = await db
      .select({ currency: user.currency })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    userMainCurrency = userRow?.currency ?? "USD";
  }
  const mainCurrency = userMainCurrency ?? "USD";
  return getNetWorthForMonthFromDigest(userId, month, year, mainCurrency);
}