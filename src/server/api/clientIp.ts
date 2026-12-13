import { getConnInfo } from "@hono/node-server/conninfo";
import { type Context } from "hono";
import { env } from "@/env";

const sanitize = (ip: string) => ip.replace(/[^a-fA-F0-9.:]/g, "") || "unknown";

/**
 * The caller's IP. Forwarded headers are client-controlled, so only the entries added by our own
 * proxies are believed: each trusted proxy appends the address it saw, putting the client
 * TRUSTED_PROXY_HOPS places from the right. Without proxies (0), the socket address is used.
 */
// Any route's context: only the headers and the socket are read
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function clientIp(c: Context<any, any, any>): string {
  const hops = env.TRUSTED_PROXY_HOPS;
  if (hops > 0) {
    const chain = (c.req.header("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
    const ip = chain[chain.length - hops];
    if (ip) return sanitize(ip);
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- any route's context will do
    return sanitize(getConnInfo(c).remote.address ?? "");
  } catch {
    return "unknown";
  }
}
