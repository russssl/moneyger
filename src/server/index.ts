import { serve } from "@hono/node-server"
import { serveStatic } from "@hono/node-server/serve-static"
import { Hono } from "hono"
import { cors } from "hono/cors"
import { auth } from "@/server/lib/auth"
import { appOrigins } from "@/server/lib/origins"
import { type AuthVariables, identify } from "@/server/api/authenticate"
import { clientIp } from "@/server/api/clientIp"
import { bodyLimit } from "hono/body-limit"
import userRouter from "@/server/api/routers/userRouter"
import walletsRouter from "@/server/api/routers/walletsRouter"
import transactionsRouter from "@/server/api/routers/transactionsRouter"
import categoriesRouter from "@/server/api/routers/categoriesRouter"
import statsRouter from "@/server/api/routers/statsRouter"
import savingsRouter from "@/server/api/routers/savingsRouter"
import digestRouter from "@/server/api/routers/digestRouter"
import recurringRouter from "@/server/api/routers/recurringRouter"
import budgetsRouter from "@/server/api/routers/budgetsRouter"
import versionRouter from "./api/routers/versionRouter"
import wishlistRouter from "./api/routers/wishlistRouter"
import dataRouter from "./api/routers/dataRouter"
import forecastRouter from "@/server/api/routers/forecastRouter"
import { postDueEveryHour } from "@/server/api/services/recurring"
import { HTTPException } from "hono/http-exception"
import { rateLimit, createRateLimiter, RATE_LIMITS } from "@/server/api/middleware/rateLimit"
import { isUnderAttack } from "@/server/api/middleware/attackDetection"
import { env } from "@/env"
import { readFileSync } from "fs"
import { join } from "path"
import { randomBytes } from "crypto"

const app = new Hono<AuthVariables>()

// Security headers
app.use("*", async (c, next) => {
  // Per-request nonce so the one inline script (the OIDC config) runs without 'unsafe-inline'
  const nonce = randomBytes(16).toString("base64")
  c.set("cspNonce", nonce)
  await next()
  c.header("X-DNS-Prefetch-Control", "on")
  c.header("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
  c.header("X-Frame-Options", "SAMEORIGIN")
  c.header("X-Content-Type-Options", "nosniff")
  c.header("X-XSS-Protection", "1; mode=block")
  c.header("Referrer-Policy", "strict-origin-when-cross-origin")
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  // No 'unsafe-inline'/'unsafe-eval' for scripts: inline scripts are allowed only via the nonce above
  c.header("Content-Security-Policy", `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https:; frame-src 'none'; object-src 'none'`)
})

// CORS
app.use("*", cors({
  origin: process.env.NODE_ENV === "production"
    // The page's own address, or any other allowed one; anything else gets the main address and is refused by the browser
    ? (origin) => (appOrigins().includes(origin) ? origin : appOrigins()[0]!)
    : (origin) => {
      if (!origin) return "http://localhost:3000";
      try {
        const url = new URL(origin);
        if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return origin;
      } catch {}
      return "http://localhost:3000";
    },
  allowHeaders: ["Content-Type", "Authorization", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"],
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  exposeHeaders: ["Content-Length", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-RateLimit-Reset", "Retry-After"],
  maxAge: 600,
  credentials: true,
}))

// Attack detection - per-IP block (not global)
app.use("*", async (c, next) => {
  const underAttack = await isUnderAttack(`ip:${clientIp(c)}`)
  if (underAttack) {
    const path = new URL(c.req.url).pathname
    if (path === "/api/healthcheck") {
      return c.json({
        status: "unavailable",
        message: "App is not available now due to active attack. Please try again later.",
      }, 503)
    }
    return c.json({
      message: "App is not available now due to active attack. Please try again later.",
      error: "SERVICE_UNAVAILABLE",
    }, 503)
  }
  await next()
})

function getOidcConfig() {
  const isHttps = (url?: string) => {
    try {
      return !!url && new URL(url).protocol === "https:"
    } catch {
      return false
    }
  }
  const isDev = env.NODE_ENV !== "production"
  const enabled = !!env.OIDC_DISCOVERY_URL && !!env.OIDC_CLIENT_ID && !!env.OIDC_CLIENT_SECRET && (isDev || isHttps(env.OIDC_DISCOVERY_URL))
  const name =
    env.OIDC_NAME && env.OIDC_NAME !== "OIDC"
      ? env.OIDC_NAME
      : (() => {
        const raw = env.OIDC_ISSUER || env.OIDC_DISCOVERY_URL
        if (raw)
          try {
            return new URL(raw).hostname
          } catch {}
        return "OIDC"
      })()
  return { enabled, name, providerId: "oidc" as const }
}
function injectOidcConfig(html: string, nonce: string) {
  const json = JSON.stringify(getOidcConfig()).replace(/</g, "\\u003c")
  const script = `<script id="oidc-config" nonce="${nonce}">window.__OIDC_CONFIG__=${json}</script>`
  return html.includes("</head>") ? html.replace("</head>", `${script}</head>`) : script + html
}

// OIDC config for login UI
app.get("/api/oidc-config", (c) => c.json(getOidcConfig()))

// Auth config for client UI (email verification requirement)
app.get("/api/auth-config", (c) => {
  return c.json({
    requiresEmailConfirmation: env.REQUIRES_EMAIL_CONFIRMATION,
    signUpDisabled: env.DISABLE_SIGNUP,
  })
})

// Healthcheck
app.get("/api/healthcheck", createRateLimiter("public"), (c) => {
  return c.json({ status: "ok" })
})

// Revoke session cooldown — prevent attacker who just logged in from immediately revoking legitimate sessions
const REVOKE_MIN_AGE_MS = 5 * 60 * 1000
app.use("/api/auth/*", async (c, next) => {
  const path = new URL(c.req.url).pathname
  if (c.req.method !== "POST" || !path.startsWith("/api/auth/revoke")) return next()
  try {
    const sessionData = await auth.api.getSession({ headers: c.req.raw.headers })
    const session = (sessionData as unknown as { session?: { createdAt?: string | Date } } | null)?.session
    if (session?.createdAt) {
      const age = Date.now() - new Date(session.createdAt).getTime()
      if (age < REVOKE_MIN_AGE_MS) {
        const waitSec = Math.ceil((REVOKE_MIN_AGE_MS - age) / 1000)
        return c.json(
          { message: `For security, please wait ${Math.ceil(waitSec / 60)} minute(s) after sign-in before revoking sessions.`, code: "REVOKE_COOLDOWN" },
          403
        )
      }
    }
  } catch {
    // if we can't determine session, let auth handler decide (e.g. 401)
  }
  await next()
})

// Every page load reads the session, so it can't share the strict sign-in limit
app.get("/api/auth/get-session", createRateLimiter("public"), (c) => auth.handler(c.req.raw))

// Auth handler with rate limiting
app.on(["GET", "POST", "PUT", "DELETE"], "/api/auth/*", rateLimit({
  ...RATE_LIMITS.auth,
  // The same identifier the attack check above uses, so repeated violations here block the IP
  keyGenerator: (c) => `ip:${clientIp(c)}`,
  skipIfRedisUnavailable: false,
  onLimitReached: (identifier, path) => {
    console.warn(`Auth rate limit exceeded: ${identifier} on ${path}`)
  },
}), (c) => {
  return auth.handler(c.req.raw)
})

// Request bodies: small JSON everywhere, except the data import (its CSV is capped at 10 MB of text)
const IMPORT_PATH = "/api/data/import"
const importLimit = bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ message: "The file is too large." }, 413) })
const apiLimit = bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ message: "The request is too large." }, 413) })

// Rate limits per signed-in user (per IP when signed out), after the session is known
const API_ROUTES = ["stats", "user", "wallets", "transactions", "savings", "categories", "digests", "recurring", "budgets", "forecast", "data", "wishlist", "version"]
for (const route of API_ROUTES) {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- Hono's middleware types carry `any`
  app.use(`/api/${route}/*`, (c, next) => (new URL(c.req.url).pathname === IMPORT_PATH ? importLimit : apiLimit)(c, next))
  app.use(`/api/${route}/*`, identify, createRateLimiter("authenticated"))
}

// Mount API routes
app.route("/api/stats", statsRouter)
app.route("/api/user", userRouter)
app.route("/api/wallets", walletsRouter)
app.route("/api/transactions", transactionsRouter)
app.route("/api/savings", savingsRouter)
app.route("/api/categories", categoriesRouter)
app.route("/api/digests", digestRouter)
app.route("/api/recurring", recurringRouter)
app.route("/api/budgets", budgetsRouter)
app.route("/api/forecast", forecastRouter)
app.route("/api/data", dataRouter)
app.route("/api/wishlist", wishlistRouter)
app.route("/api/version", versionRouter)

// Serve static assets in production
const distDir = join(process.cwd(), "dist")
const indexHtmlPath = join(distDir, "index.html")
// Cache the raw HTML; the OIDC script + CSP nonce are injected per request
let cachedIndexHtml: string | null = null
try {
  cachedIndexHtml = readFileSync(indexHtmlPath, "utf-8")
} catch {
  // dist not built yet (dev mode) — will be read lazily
}

app.use("/assets/*", serveStatic({ root: distDir }))
app.use("/favicon.ico", serveStatic({ root: distDir }))
app.use("/favicon.svg", serveStatic({ root: distDir }))
app.use("/icons/*", serveStatic({ root: distDir }))
app.use("/screenshots/*", serveStatic({ root: distDir }))
app.use("/sw.js", serveStatic({ root: distDir }))
app.use("/manifest.webmanifest", serveStatic({ root: distDir }))

// SPA fallback - serve index.html for all non-API, non-auth routes
app.get("*", async (c) => {
  const path = new URL(c.req.url).pathname

  if (path.startsWith("/api/") || path.startsWith("/auth/")) {
    return c.notFound()
  }

  try {
    if (!cachedIndexHtml) cachedIndexHtml = readFileSync(indexHtmlPath, "utf-8")
    return c.html(injectOidcConfig(cachedIndexHtml, c.get("cspNonce")))
  } catch {
    return c.notFound()
  }
})

app.onError((err, c) => {
  console.error(err)
  if (err instanceof HTTPException) {
    return c.json({ message: err.message || "Something went wrong. Please try again." }, err.status)
  }
  return c.json({ message: "Something went wrong. Please try again." }, 500)
})

app.notFound((c) => c.json({ message: "The requested resource could not be found." }, 404))

const port = Number(env.PORT)

console.log(`Server running on http://localhost:${port}`)

serve({
  fetch: app.fetch,
  port,
})

postDueEveryHour()
