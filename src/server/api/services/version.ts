import { env } from "@/env"
import { semver } from "@/semver"

const REPO = "russssl/moneyger"
const REFRESH = 5 * 60 * 1000

type Latest = { version: string; url: string } | null

/** "0.1.2" for a release, the short commit for a manual build, "dev" when not built from the image. */
export const currentVersion = (): string => {
  const raw = env.APP_VERSION?.trim()
  if (!raw) return "dev"
  return /^[0-9a-f]{40}$/.test(raw) ? raw.slice(0, 7) : raw.replace(/^v/, "")
}

let latest: Latest = null
let etag: string | undefined
let checkedAt = 0
let inflight: Promise<void> | undefined

async function refresh() {
  checkedAt = Date.now()
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "moneyger", ...(etag && { "If-None-Match": etag }) },
      signal: AbortSignal.timeout(5000),
    })
    if (response.status === 304) return
    if (!response.ok) return
    const body = (await response.json()) as { tag_name?: string; html_url?: string }
    etag = response.headers.get("etag") ?? undefined
    latest = body.tag_name && semver(body.tag_name)
      ? { version: body.tag_name.replace(/^v/, ""), url: body.html_url ?? `https://github.com/${REPO}/releases` }
      : null
  } catch {
  }
}

const startRefresh = () => {
  inflight ??= refresh().finally(() => { inflight = undefined })
}

if (env.UPDATE_CHECK) startRefresh()

/** The newest known release. Never waits on GitHub; a stale answer triggers a background refresh (304 replies are free). */
export function latestRelease(): Latest {
  if (!env.UPDATE_CHECK) return null
  if (Date.now() - checkedAt > REFRESH) startRefresh()
  return latest
}
