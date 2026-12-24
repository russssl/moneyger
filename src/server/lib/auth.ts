import { betterAuth } from "better-auth/minimal";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { eq } from "drizzle-orm";
import { wallets } from "@/server/db/wallet";
import { passwordProblem } from "./passwordRules";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import db from "@/server/db";
import { sendResetPasswordEmail, sendVerificationEmail } from "@/server/api/services/emails";
import { env } from "@/env"
import { appOrigins, passkeyOrigin, primaryOrigin } from "./origins";
import { haveIBeenPwned, lastLoginMethod, twoFactor, genericOAuth } from "better-auth/plugins"
import { passkey } from "@better-auth/passkey";

const isHttpsUrl = (url?: string) => {
  try {
    return !!url && new URL(url).protocol === "https:"
  } catch {
    return false
  }
}
const isDev = env.NODE_ENV !== "production"
const oidcConfigs: Parameters<typeof genericOAuth>[0]["config"] = []
if (env.OIDC_DISCOVERY_URL && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET) {
  if (!isDev && !isHttpsUrl(env.OIDC_DISCOVERY_URL)) {
    console.warn("[OIDC] OIDC_DISCOVERY_URL must be https in production — OIDC disabled")
  } else {
    oidcConfigs.push({
      providerId: "oidc",
      clientId: env.OIDC_CLIENT_ID,
      clientSecret: env.OIDC_CLIENT_SECRET,
      discoveryUrl: env.OIDC_DISCOVERY_URL,
      scopes: env.OIDC_SCOPES ? env.OIDC_SCOPES.split(",").map((s) => s.trim()) : ["openid", "email", "profile"],
      pkce: true,
      disableSignUp: env.DISABLE_SIGNUP,
    })
  }
}
if (!isDev && !isHttpsUrl(primaryOrigin())) {
  console.warn("[auth] The first ALLOWED_ORIGINS address should be https in production")
}

const requiresEmailConfirmation = env.REQUIRES_EMAIL_CONFIRMATION
const verificationExpiresIn = env.EMAIL_VERIFICATION_EXPIRES_IN ?? 3600

// Auth routes that set a password, and the body field holding it
const PASSWORD_FIELDS: Record<string, string> = {
  "/sign-up/email": "password",
  "/change-password": "newPassword",
  "/reset-password": "newPassword",
};

if (requiresEmailConfirmation && !env.SMTP_HOST) {
  console.warn("[auth] REQUIRES_EMAIL_CONFIRMATION is enabled but no email provider is configured (SMTP_HOST). Verification emails will fail — set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM to allow account activation.")
}

export const auth = betterAuth({
  baseURL: primaryOrigin(),
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  advanced: {
    // Force the Secure flag on session cookies in production (also implied by the https baseURL)
    useSecureCookies: process.env.NODE_ENV === "production",
    database: {
      joins: true,
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  plugins: [
    haveIBeenPwned(),
    lastLoginMethod(),
    passkey({
      rpID: process.env.NODE_ENV === "production" ? new URL(passkeyOrigin()).hostname : "localhost",
      rpName: "Moneyger",
      // In development the page is served by Vite, not by the API
      origin: process.env.NODE_ENV === "production" ? appOrigins() : ["http://localhost:3000", "http://localhost:5173"],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "preferred",
        userVerification: "preferred",
      },
    }),
    twoFactor({
      issuer: "Moneyger",
    }),
    ...(oidcConfigs.length > 0 ? [genericOAuth({ config: oidcConfigs })] : []),
  ],
  account: {
    accountLinking: {
      enabled: true,
      // A trusted provider is linked by email alone. OIDC only when asked: a provider that lets
      // users set any address would otherwise let them into someone else's account.
      trustedProviders: ["github", "google", ...(oidcConfigs.length > 0 && env.OIDC_TRUST_EMAIL ? ["oidc"] : [])],
    }
  },
  trustedOrigins: process.env.NODE_ENV === "production"
    ? appOrigins()
    : ["http://localhost:3000", "http://localhost:5173", "http://localhost:5174"],
  user: {
    // The address only changes once the link sent to the new one is opened
    changeEmail: {
      enabled: true,
    },
    // Needs the password, or a sign-in from the last day
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        // wallet.userId doesn't cascade
        await db.delete(wallets).where(eq(wallets.userId, user.id));
      },
    },
    additionalFields: {
      timezone: {
        type: "string",
        required: false,
        defaultValue: "UTC",
        input: false,
      },
      currency: {
        type: "string",
        required: false,
        defaultValue: "USD",
        input: false,
      }
    }
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail(
        user.email,
        user.name ?? user.email.split("@")[0],
        url,
        verificationExpiresIn
      );
    },
    sendOnSignUp: requiresEmailConfirmation,
    sendOnSignIn: requiresEmailConfirmation,
    autoSignInAfterVerification: true,
    expiresIn: verificationExpiresIn,
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: env.DISABLE_SIGNUP,
    requireEmailVerification: requiresEmailConfirmation,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 30 * 60,
    sendResetPassword: async ({user, url}) => {
      await sendResetPasswordEmail(
        user.email, 
        user.name ?? user.email.split("@")[0],
        url
      );
    },
  },
  hooks: {
    // The same password rules everywhere a password is chosen, not only in the UI
    before: createAuthMiddleware(async (ctx) => {
      const field = PASSWORD_FIELDS[ctx.path];
      if (!field) return;
      const value = ((ctx.body ?? {}) as Record<string, unknown>)[field];
      const problem = passwordProblem(typeof value === "string" ? value : "");
      if (problem) throw new APIError("BAD_REQUEST", { code: problem, message: problem });
    }),
  },
  socialProviders: {
    ...(env?.GITHUB_CLIENT_ID && env?.GITHUB_CLIENT_SECRET ? {
      github: {
        clientId: env.GITHUB_CLIENT_ID,
        clientSecret: env.GITHUB_CLIENT_SECRET,
        disableSignUp: env.DISABLE_SIGNUP,
      },
    } : {}),
    ...(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET ? {
      google: { 
        clientId: env.GOOGLE_CLIENT_ID, 
        clientSecret: env.GOOGLE_CLIENT_SECRET, 
        disableSignUp: env.DISABLE_SIGNUP,
      },
    } : {}),
  },
});
