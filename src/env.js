import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

// No .env is normal in the container, where the variables are set directly
try { process.loadEnvFile() } catch { /* variables come from the environment */ }

export const env = createEnv({
  server: {
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters (e.g. `openssl rand -base64 32`)"),
    POSTGRES_USER: z.string(),
    POSTGRES_PASSWORD: z.string(),
    POSTGRES_DB: z.string(),
    POSTGRES_HOST: z.string(),
    POSTGRES_PORT: z.string().default("5432"),
    NODE_ENV: z
      .enum(["development", "production"])
      .default("development"),
    REDIS_KV_URL: z.string().url().optional(),
    REDIS_KV_REST_API_READ_ONLY_TOKEN: z.string().optional(),
    REDIS_KV_REST_API_TOKEN: z.string().optional(),
    REDIS_KV_REST_API_URL: z.string().url().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    REQUIRES_EMAIL_CONFIRMATION: z
      .string()
      .optional()
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    DISABLE_SIGNUP: z
      .string()
      .optional()
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    EMAIL_VERIFICATION_EXPIRES_IN: z.coerce.number().optional().default(3600),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().optional(),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_SECURE: z
      .string()
      .optional()
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    EXCHANGE_RATE_URL: z.string().url().default("https://api.fxratesapi.com/"),
    EXCHANGE_RATE_API_KEY: z.string().optional(),
    SUPPORTED_CURRENCIES: z
      .string()
      .default("USD,EUR,PLN,GBP,CHF,JPY,UAH,CZK")
      .transform((v) => v.split(",").map((c) => c.trim().toUpperCase()).filter(Boolean)),
    REDIS_URL: z.string().url().default("redis://localhost:6379"),
    PORT: z.string().default("3000"),
    PUBLIC_ENVIRONMENT: z.string().default("development"),
    ALLOWED_ORIGINS: z
      .string()
      .min(1, "Set at least one address, e.g. http://localhost:3000")
      .transform((v, ctx) => {
        const origins = v.split(",").map((o) => o.trim()).filter(Boolean).map((origin) => {
          try {
            return new URL(origin).origin
          } catch {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: `"${origin}" is not an address (include http:// or https://)` })
            return origin
          }
        })
        return origins.filter((origin, i) => origins.indexOf(origin) === i)
      }),
    // Set by the published image to the release it was built from
    APP_VERSION: z.string().optional(),
    // Ask GitHub once in a while whether a newer release exists
    UPDATE_CHECK: z
      .string()
      .optional()
      .default("true")
      .transform((v) => v !== "false" && v !== "0"),

    OIDC_DISCOVERY_URL: z.string().url().optional(),
    OIDC_CLIENT_ID: z.string().optional(),
    OIDC_CLIENT_SECRET: z.string().optional(),
    OIDC_NAME: z.string().default("OIDC"),
    OIDC_ISSUER: z.string().optional(),
    OIDC_SCOPES: z.string().optional(),
    // Link OIDC sign-ins to existing accounts by email even when the provider doesn't say the email is verified
    OIDC_TRUST_EMAIL: z
      .string()
      .optional()
      .default("false")
      .transform((v) => v === "true" || v === "1"),
    // How many reverse proxies in front of the app append to X-Forwarded-For (0 = none, use the socket address)
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
  },
  clientPrefix: "",
  client: {},
  runtimeEnv: {
    AUTH_SECRET: process.env.AUTH_SECRET,
    POSTGRES_USER: process.env.POSTGRES_USER,
    POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD,
    POSTGRES_DB: process.env.POSTGRES_DB,
    POSTGRES_HOST: process.env.POSTGRES_HOST,
    POSTGRES_PORT: process.env.POSTGRES_PORT,
    NODE_ENV: process.env.NODE_ENV,
    REDIS_KV_URL: process.env.REDIS_KV_URL,
    REDIS_KV_REST_API_READ_ONLY_TOKEN: process.env.REDIS_KV_REST_API_READ_ONLY_TOKEN,
    REDIS_KV_REST_API_TOKEN: process.env.REDIS_KV_REST_API_TOKEN,
    REDIS_KV_REST_API_URL: process.env.REDIS_KV_REST_API_URL,
    GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID,
    GITHUB_CLIENT_SECRET: process.env.GITHUB_CLIENT_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    EMAIL_FROM: process.env.EMAIL_FROM,
    REQUIRES_EMAIL_CONFIRMATION: process.env.REQUIRES_EMAIL_CONFIRMATION,
    DISABLE_SIGNUP: process.env.DISABLE_SIGNUP,
    EMAIL_VERIFICATION_EXPIRES_IN: process.env.EMAIL_VERIFICATION_EXPIRES_IN,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    SMTP_SECURE: process.env.SMTP_SECURE,
    EXCHANGE_RATE_URL: process.env.EXCHANGE_RATE_URL,
    EXCHANGE_RATE_API_KEY: process.env.EXCHANGE_RATE_API_KEY,
    SUPPORTED_CURRENCIES: process.env.SUPPORTED_CURRENCIES,
    REDIS_URL: process.env.REDIS_URL,
    PORT: process.env.PORT,
    PUBLIC_ENVIRONMENT: process.env.PUBLIC_ENVIRONMENT,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    APP_VERSION: process.env.APP_VERSION,
    UPDATE_CHECK: process.env.UPDATE_CHECK,
    OIDC_DISCOVERY_URL: process.env.OIDC_DISCOVERY_URL,
    OIDC_CLIENT_ID: process.env.OIDC_CLIENT_ID,
    OIDC_CLIENT_SECRET: process.env.OIDC_CLIENT_SECRET,
    OIDC_NAME: process.env.OIDC_NAME,
    OIDC_ISSUER: process.env.OIDC_ISSUER,
    OIDC_SCOPES: process.env.OIDC_SCOPES,
    OIDC_TRUST_EMAIL: process.env.OIDC_TRUST_EMAIL,
    TRUSTED_PROXY_HOPS: process.env.TRUSTED_PROXY_HOPS,
  },
  skipValidation: process.env.CI === "true" || process.env.SKIP_ENV_VALIDATION === "true",
  emptyStringAsUndefined: true,
})
