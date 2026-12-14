import { env } from "@/env"

/** Every address the app is reached on (ALLOWED_ORIGINS). */
export const appOrigins = (): string[] => env.ALLOWED_ORIGINS

/** The first one: used for links in emails and sign-in callbacks. */
export const primaryOrigin = (): string => env.ALLOWED_ORIGINS[0] ?? "http://localhost:3000"

/** The first https:// address, for the passkey RP ID (which can't be an IP). */
export const passkeyOrigin = (): string => env.ALLOWED_ORIGINS.find((o) => o.startsWith("https://")) ?? primaryOrigin()
