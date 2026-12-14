import { env } from "@/env"

/** Every address the app is reached on (ALLOWED_ORIGINS). */
export const appOrigins = (): string[] => env.ALLOWED_ORIGINS

/** The first one: used for links in emails, sign-in callbacks and passkeys. */
export const primaryOrigin = (): string => env.ALLOWED_ORIGINS[0] ?? "http://localhost:3000"
