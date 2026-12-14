import { env } from "@/env"

const REPO = "russssl/moneyger"
const HOUR = 60 * 60 * 1000

type Latest = { version: string; url: string } | null

const semver = (v: string) => /^v?\d+\.\d+\.\d+$/.test(v) ? v.replace(/^v/, "").split(".").map(Number) : null

/** "0.1.2" for a release, the short commit for a manual build, "dev" when not built from the image. */
export const currentVersion = (): string => {
  const raw = env.APP_VERSION?.trim()
  if (!raw) return "dev"
  return /^[0-9a-f]{40}$/.test(raw) ? raw.slice(0, 7) : raw.replace(/^v/, "")
}

/** True when `latest` is a higher x.y.z than `current`. Anything that isn't a plain release number never counts. */
export function isNewer(latest: string, current: string) {
  const a = semver(latest)
  const b = semver(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!
  return false
}

let cache: { at: number; value: Latest } | undefined

/** The newest published release, asked from GitHub at most every few hours. Null when unknown. */
export async function latestRelease(): Promise<Latest> {
  if (!env.UPDATE_CHECK) return null
  if (cache && Date.now() - cache.at < (cache.value ? 0.5 : 1) * HOUR) return cache.value

  let value: Latest = null
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "moneyger" },
      signal: AbortSignal.timeout(5000),
    })
    if (response.ok) {
      const body = (await response.json()) as { tag_name?: string; html_url?: string }
      if (body.tag_name && semver(body.tag_name)) value = { version: body.tag_name.replace(/^v/, ""), url: body.html_url ?? `https://github.com/${REPO}/releases` }
    }
  } catch {
    // Offline or rate limited: stay quiet, try again later
  }
  cache = { at: Date.now(), value }
  return value
}
