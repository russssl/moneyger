import { auth } from "@/server/lib/auth";
import { type MiddlewareHandler, type Env, type Context } from "hono";
import { AppError } from "@/server/lib/errors";

export type AuthVariables = {
  Variables: {
    user: typeof auth.$Infer.Session.user;
    session: typeof auth.$Infer.Session.session;
    /** Per-request CSP nonce, used to allow the one inline script without 'unsafe-inline'. */
    cspNonce: string;
  };
} & Env;

type UserData = {
  user: {
    id: string;
    createdAt: Date;
    updatedAt: Date;
    email: string;
    emailVerified: boolean;
    name: string;
    image?: string | null | undefined;
    currency?: string | null | undefined;
  };
  session: typeof auth.$Infer.Session.session;
  query: Record<string, string>;
  headers: Headers;
  method: string;
  url: string;
  params: Record<string, string>;
}
async function loadSession(c: Context<AuthVariables>) {
  if (c.get("user")) return true
  // Skip the cookie cache: the summaries follow the stored main currency, so requests must too
  const sessionData = await auth.api.getSession({ headers: c.req.raw.headers, query: { disableCookieCache: true } })
  if (!sessionData) return false
  c.set("user", {
    ...sessionData.user,
    currency: sessionData.user.currency ?? null,
  })
  c.set("session", sessionData.session)
  return true
}

/** Requires a session. Reuses one `identify` already loaded for this request. */
export const authenticated: MiddlewareHandler<AuthVariables> = async (c, next) => {
  if (!(await loadSession(c))) {
    throw new AppError(401, "unauthorized")
  }
  return next()
}

/** Loads the session when there is one, so later middleware (rate limits) can key on the user. */
export const identify: MiddlewareHandler<AuthVariables> = async (c, next) => {
  await loadSession(c)
  return next()
}

export async function getUserData(c: Context<AuthVariables>): Promise<UserData> {
  return {
    user: c.get("user"),
    session: c.get("session"),
    query: c.req.query(),
    headers: c.req.raw.headers,
    method: c.req.raw.method,
    url: c.req.raw.url,
    params: c.req.param(),
  }
}