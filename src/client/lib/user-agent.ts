export type Agent = {
  browser?: { name: string; version?: string }
  os?: { name: string; version?: string }
  type?: "mobile" | "tablet"
  vendor?: string
}

const WINDOWS: Record<string, string> = { "10.0": "10", "6.3": "8.1", "6.2": "8", "6.1": "7", "6.0": "Vista", "5.1": "XP" }

const VENDORS: [RegExp, string][] = [
  [/iPhone|iPad|Macintosh/, "Apple"],
  [/Pixel/, "Google"],
  [/SM-|GT-|SAMSUNG/i, "Samsung"],
  [/Redmi|POCO|Xiaomi|\bM?i \d/i, "Xiaomi"],
  [/HUAWEI|\bHMA-|\bELE-/i, "Huawei"],
  [/OnePlus/i, "OnePlus"],
  [/moto|Motorola/i, "Motorola"],
  [/Xperia/i, "Sony"],
  [/OPPO|\bCPH\d/i, "Oppo"],
  [/\bRMX\d/i, "Realme"],
]

const match = (ua: string, pattern: RegExp) => pattern.exec(ua)?.[1]
const dotted = (version?: string) => version?.replace(/_/g, ".")

function osOf(ua: string): Agent["os"] {
  const nt = match(ua, /Windows NT (\d+\.\d+)/)
  if (nt) return { name: "Windows", version: WINDOWS[nt] }
  if (/iPhone|iPad|iPod/.test(ua)) return { name: "iOS", version: dotted(match(ua, /OS (\d+[._]\d+(?:[._]\d+)?)/)) }
  if (ua.includes("Android")) return { name: "Android", version: match(ua, /Android (\d+(?:\.\d+)*)/) }
  if (ua.includes("Mac OS X")) return { name: "macOS", version: dotted(match(ua, /Mac OS X (\d+[._]\d+(?:[._]\d+)?)/)) }
  if (ua.includes("CrOS")) return { name: "Chrome OS", version: match(ua, /CrOS \S+ (\d+(?:\.\d+)*)/) }
  for (const distro of ["Ubuntu", "Debian", "Fedora"]) if (ua.includes(distro)) return { name: distro }
  if (/Linux|X11/.test(ua)) return { name: "Linux" }
}

function browserOf(ua: string, mobile: boolean): Agent["browser"] {
  const named = (name: string, pattern: RegExp) => {
    const version = match(ua, pattern)
    return version ? { name, version } : undefined
  }
  const found =
    named("Edge", /Edg(?:e|A|iOS)?\/(\d[\d.]*)/) ??
    named("Opera", /(?:OPR|OPiOS)\/(\d[\d.]*)/) ??
    named("Samsung Internet", /SamsungBrowser\/(\d[\d.]*)/) ??
    named("Vivaldi", /Vivaldi\/(\d[\d.]*)/) ??
    named("Firefox", /(?:Firefox|FxiOS)\/(\d[\d.]*)/) ??
    named("Chrome", /(?:Chrome|CriOS)\/(\d[\d.]*)/) ??
    named("Safari", /Version\/(\d[\d.]*).*Safari/)
  if (!found) return undefined
  // A phone's Chrome, Firefox and Safari are listed as the mobile builds
  const isMobileBuild = mobile && ["Chrome", "Firefox", "Safari"].includes(found.name)
  return isMobileBuild ? { ...found, name: `Mobile ${found.name}` } : found
}

/** Browser, system and device kind from a User-Agent string, for naming a session in a list. */
export function parseAgent(ua: string): Agent {
  const tablet = ua.includes("iPad") || (ua.includes("Android") && !ua.includes("Mobile"))
  const mobile = /iPhone|iPod/.test(ua) || (ua.includes("Android") && ua.includes("Mobile"))
  return {
    browser: browserOf(ua, mobile || ua.includes("iPad")),
    os: osOf(ua),
    type: tablet ? "tablet" : mobile ? "mobile" : undefined,
    vendor: VENDORS.find(([pattern]) => pattern.test(ua))?.[1],
  }
}
