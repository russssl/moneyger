export const semver = (v: string) => /^v?\d+\.\d+\.\d+$/.test(v) ? v.replace(/^v/, "").split(".").map(Number) : null

export function isNewer(latest: string, current: string) {
  const a = semver(latest)
  const b = semver(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!
  return false
}
