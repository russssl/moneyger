import { type Forecast, type Lane, type WhatIf } from "@/client/components/timeline/types"

export type WishItem = {
  id: string
  name: string
  price: string
  currency: string
  walletId: string | null
  url: string | null
  /** 0 must have, 1 want, 2 maybe */
  priority: number
  targetDate: string | null
  boughtAt: string | null
  createdAt: string
}

/** A price in another currency, or undefined when there is no rate for it. */
export function convert(forecast: Forecast, amount: number, from: string, to: string): number | undefined {
  if (from === to) return amount
  const source = forecast.toMain[from]
  const target = forecast.toMain[to]
  return source && target ? (amount * source) / target : undefined
}

export const inMain = (forecast: Forecast, item: { price: string; currency: string }) =>
  convert(forecast, Number(item.price), item.currency, forecast.currency)

/** The wallet an item would be paid from: its own if it has one still open, else the first that isn't savings. */
export function payingLane(forecast: Forecast, item: WishItem, fallback?: string): Lane | undefined {
  return forecast.wallets.find((w) => w.walletId === item.walletId)
    ?? forecast.wallets.find((w) => w.walletId === fallback)
    ?? forecast.wallets.find((w) => !w.isSaving)
}

/** The price in the paying wallet's own currency, for a what-if or an expense. */
export function priceIn(forecast: Forecast, item: WishItem, lane: Lane) {
  const amount = convert(forecast, Number(item.price), item.currency, lane.currency)
  return amount === undefined ? undefined : Math.round(amount * 100) / 100
}

export function asWhatIf(forecast: Forecast, item: WishItem, date: string, fallback?: string): WhatIf | undefined {
  const lane = payingLane(forecast, item, fallback)
  const amount = lane && priceIn(forecast, item, lane)
  return lane && amount !== undefined ? { walletId: lane.walletId, date, amount: -amount, label: item.name, itemId: item.id } : undefined
}

// ---------- planning ----------

/** When something can be bought: today, on a day, or not within what the forecast covers. */
export type When = { state: "now" } | { state: "on"; date: string } | { state: "later" } | { state: "unknown" }

/** Money in one place over the coming days: one wallet, or everything that isn't savings added up. */
type Account = {
  currency: string
  now: number
  dates: string[]
  /** The middle guess, and a cautious one that is wrong about one day in ten */
  expected: number[]
  low: number[]
}

function accountOf(forecast: Forecast, lane?: Lane): Account | undefined {
  const lanes = lane ? [lane] : forecast.wallets.filter((w) => !w.isSaving)
  const rates = lanes.map((l) => (lane ? 1 : forecast.toMain[l.currency]))
  if (!lanes.length || rates.some((rate) => !rate)) return undefined

  const dates = lanes[0]!.points.map((p) => p.date)
  const total = (value: (l: Lane, i: number) => number) => dates.map((_, i) => lanes.reduce((sum, l, k) => sum + value(l, i) * rates[k]!, 0))
  // Without what-ifs, so trying one item doesn't change what the others look like
  const middle = (l: Lane, i: number) => l.baseline?.[i] ?? l.points[i]!.expected
  return {
    currency: lane ? lane.currency : forecast.currency,
    now: lanes.reduce((sum, l, k) => sum + (l.history[l.history.length - 1]?.balance ?? 0) * rates[k]!, 0),
    dates,
    expected: total(middle),
    low: total((l, i) => middle(l, i) - (l.points[i]!.expected - l.points[i]!.low)),
  }
}

/** The lowest the money gets from each day onwards. */
function lowestAfter(series: number[]) {
  const lowest = [...series]
  for (let i = lowest.length - 2; i >= 0; i--) lowest[i] = Math.min(lowest[i]!, lowest[i + 1]!)
  return lowest
}

/** The first day a purchase can be made so the money never drops below zero after it. */
function firstDay(account: Account, series: number[], taken: number[], takenNow: number, price: number): number | "later" {
  const lowest = lowestAfter(series.map((value, i) => value - taken[i]!))
  if (Math.min(account.now - takenNow, lowest[0] ?? Infinity) >= price) return -1
  const index = lowest.findIndex((value) => value >= price)
  return index === -1 ? "later" : index
}

const when = (account: Account, index: number | "later"): When =>
  index === -1 ? { state: "now" } : index === "later" ? { state: "later" } : { state: "on", date: account.dates[index]! }

export type Plan = {
  item: WishItem
  lane?: Lane
  /** Price in the main currency, when there's a rate for it */
  main?: number
  currency: string
  price: number
  /** If the middle guess turns out right */
  likely: When
  /** Even if things go worse than usual */
  safe: When
  /** For an item with a date it should be ready by */
  target?: { onTrack: boolean; perMonth: number; shortfall: number }
}

const rank = (w: When, dates: string[]) => (w.state === "now" ? -1 : w.state === "on" ? dates.indexOf(w.date) : w.state === "later" ? dates.length : dates.length + 1)

/** The later of two first days: both places have to be able to pay. */
const later = (a: number | "later", b: number | "later"): number | "later" => (a === "later" || b === "later" ? "later" : Math.max(a, b))

/**
 * Plans the items one after another: the ones you want most first, cheaper before dearer.
 * What an item costs is taken off the money before the next is judged, so they can't all be paid from the same euro.
 * An item paid from an everyday wallet also comes out of the everyday total that items without a wallet use.
 */
export function plan(forecast: Forecast, items: WishItem[]): Plan[] {
  const days = forecast.wallets[0]?.points.length ?? 0
  type State = { account: Account | undefined; taken: number[]; takenNow: number }
  const accounts = new Map<string, State>()
  const accountFor = (lane?: Lane) => {
    const key = lane?.walletId ?? "all"
    if (!accounts.has(key)) accounts.set(key, { account: accountOf(forecast, lane), taken: Array.from({ length: days }, () => 0), takenNow: 0 })
    return accounts.get(key)!
  }
  const take = (state: State, day: number | "later", amount: number) => {
    if (day === "later") return
    if (day === -1) state.takenNow += amount
    for (let i = Math.max(0, day); i < state.taken.length; i++) state.taken[i]! += amount
  }

  const ordered = [...items].sort((a, b) => a.priority - b.priority || (inMain(forecast, a) ?? Infinity) - (inMain(forecast, b) ?? Infinity) || a.createdAt.localeCompare(b.createdAt))
  const planned = ordered.map((item): Plan => {
    const lane = item.walletId ? payingLane(forecast, item) : undefined
    const main = inMain(forecast, item)
    const state = accountFor(lane)
    // The everyday total, when this item's wallet is part of it
    const pool = lane && !lane.isSaving ? accountFor() : undefined
    const sharesPool = !!pool?.account && main !== undefined
    const price = state.account && (lane ? priceIn(forecast, item, lane) : main)
    const base = { item, lane, main, currency: state.account?.currency ?? forecast.currency, price: price ?? Number(item.price) }
    if (!state.account || price === undefined) return { ...base, likely: { state: "unknown" }, safe: { state: "unknown" } }
    const { account, taken } = state

    let likelyDay = firstDay(account, account.expected, taken, state.takenNow, price)
    let safeDay = firstDay(account, account.low, taken, state.takenNow, price)
    if (sharesPool) {
      likelyDay = later(likelyDay, firstDay(pool.account!, pool.account!.expected, pool.taken, pool.takenNow, main))
      safeDay = later(safeDay, firstDay(pool.account!, pool.account!.low, pool.taken, pool.takenNow, main))
    }

    let target: Plan["target"]
    if (item.targetDate) {
      // Money that will be there on the target date, after what is planned before this
      const found = account.dates.findIndex((d) => d >= item.targetDate!)
      const reach = lowestAfter(account.expected.map((value, i) => value - taken[i]!))[found === -1 ? account.dates.length - 1 : found] ?? 0
      const shortfall = Math.max(0, price - reach)
      const months = Math.max(1, (Date.parse(item.targetDate) - Date.parse(forecast.today)) / (30 * 86_400_000))
      target = { onTrack: shortfall === 0, shortfall, perMonth: shortfall / months }
    }

    // Planned for the day it is likely affordable, which is what the next item has to work around
    take(state, likelyDay, price)
    if (sharesPool) take(pool, likelyDay, main)
    return { ...base, likely: when(account, likelyDay), safe: when(account, safeDay), target }
  })

  const dates = forecast.wallets[0]?.points.map((p) => p.date) ?? []
  return planned.sort((a, b) => rank(a.likely, dates) - rank(b.likely, dates) || a.item.priority - b.item.priority || (a.main ?? 0) - (b.main ?? 0))
}

/** The day to try an item on: when it is likely affordable, else two weeks out. */
export function suggestedDate(forecast: Forecast, item: WishItem): string {
  const likely = plan(forecast, [item])[0]?.likely
  if (likely?.state === "on") return likely.date
  const date = new Date(`${forecast.today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 14)
  return date.toISOString().slice(0, 10)
}
