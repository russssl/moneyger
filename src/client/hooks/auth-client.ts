import { createAuthClient } from "better-auth/react"
import { lastLoginMethodClient, twoFactorClient } from "better-auth/client/plugins"
import { passkeyClient } from "@better-auth/passkey/client"
import { fetchWithErrorText } from "@/client/lib/errors"

export const authClient = createAuthClient({
  baseURL: "",
  fetchOptions: { customFetchImpl: fetchWithErrorText },
  plugins: [lastLoginMethodClient(), passkeyClient(), twoFactorClient({
    onTwoFactorRedirect() {
      // handled manually in login flow via twoFactorRedirect response; no auto redirect
    },
  })],
})

export type AuthSession = typeof authClient.$Infer.Session
