import i18n from "@/client/i18n/client"

type ErrorBody = { code?: unknown; params?: Record<string, string | number>; error?: { issues?: { message?: string }[] } }

const known = (code: unknown): code is string => typeof code === "string" && i18n.exists(`errors:${code}`)

export const errorText = (body: unknown): string => {
  const { code, params, error } = (body ?? {}) as ErrorBody
  const found = [code, error?.issues?.[0]?.message].find(known)
  if (found) return i18n.t(`errors:${found}`, params ?? {})
  return i18n.t(error?.issues ? "errors:invalid_input" : "errors:generic")
}

export const fetchWithErrorText: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  if (response.ok) return response
  const body = (await response.clone().json().catch(() => null)) as ErrorBody | null
  if (!known(body?.code)) return response
  return new Response(JSON.stringify({ ...body, message: errorText(body) }), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}
