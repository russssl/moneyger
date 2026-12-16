import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Skeleton } from "@/client/components/ui/skeleton"
import { cn } from "@/client/lib/utils"
import { OTHER, seriesColor } from "./colors"
import { formatMoney, Section, useStats, type Range } from "./section"

type Categories = { total: number; top: { category: string; totalSpent: number; share: number }[] }

// The ring has a colour for each of the biggest; the rest share one grey slice
const SHOWN = 5

type Slice = { label: string; amount: number; change: number | null; other?: boolean }

const colorOf = (slice: Slice, i: number) => (slice.other ? OTHER : seriesColor(i))

function Ring({ slices, total, active, onActive, children }: { slices: Slice[]; total: number; active: number | null; onActive: (i: number | null) => void; children: ReactNode }) {
  const radius = 48
  const circumference = 2 * Math.PI * radius
  const gap = slices.length > 1 ? 2 : 0
  let start = 0
  return (
    <div className="relative size-36 shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" onMouseLeave={() => onActive(null)}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="hsl(var(--muted))" strokeWidth="14" />
        {slices.map((slice, i) => {
          const length = (slice.amount / total) * circumference
          const offset = start
          start += length
          return (
            <circle
              key={slice.label}
              cx="60" cy="60" r={radius} fill="none"
              stroke={colorOf(slice, i)} strokeWidth="14"
              strokeDasharray={`${Math.max(0, length - gap)} ${circumference}`}
              strokeDashoffset={-offset}
              className={cn("transition-opacity", active !== null && active !== i && "opacity-30")}
              onMouseEnter={() => onActive(i)}
            />
          )
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

const changeText = (change: number, money: (value: number) => string) => `${change > 0 ? "▲" : "▼"} ${money(Math.abs(change))}`
// More spending is the bad direction
const changeColor = (change: number | null | undefined) => (!change ? "text-muted-foreground" : change > 0 ? "text-negative" : "text-positive")

function Stat({ label, value, change, money, text }: { label: string; value: string; change?: number | null; money: (value: number) => string; text?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate text-lg", !text && "font-mono")}>{value}</dd>
      {change ? <dd className={cn("font-mono text-xs", changeColor(change))}>{changeText(change, money)}</dd> : null}
    </div>
  )
}

/** Where the money went: a few figures on the left, the share of each large category on the right. */
export default function Categories({ range, before, currency, oneMonth }: { range: Range; before: Range; currency: string; oneMonth: boolean }) {
  const { t } = useTranslation("finances")
  const { data } = useStats<Categories>("categories", range)
  const { data: past } = useStats<Categories>("categories", before)
  const [active, setActive] = useState<number | null>(null)
  const money = (value: number) => formatMoney(value, currency)

  const content = () => {
    if (!data) return <Skeleton className="h-40 w-full" />
    if (!data.top.length || data.total <= 0) return <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p>

    // Only the ten biggest come back, so a category missing from a full list of ten is unknown, not zero
    const previous = new Map(past?.top.map((c) => [c.category, c.totalSpent]))
    const wasOf = (category: string) => previous.get(category) ?? (past && past.top.length < 10 ? 0 : undefined)
    const nowOf = new Map(data.top.map((c) => [c.category, c.totalSpent]))
    const changes = [...new Set([...data.top.map((c) => c.category), ...(data.top.length < 10 ? previous.keys() : [])])]
      .map((category) => {
        const was = wasOf(category)
        return was === undefined ? null : { category, change: Math.round((nowOf.get(category) ?? 0) - was) }
      })
      .filter((c): c is { category: string; change: number } => c !== null)
    const rose = changes.reduce<(typeof changes)[number] | null>((max, c) => (c.change > 0 && (!max || c.change > max.change) ? c : max), null)
    const fell = changes.reduce<(typeof changes)[number] | null>((min, c) => (c.change < 0 && (!min || c.change < min.change) ? c : min), null)

    const days = Math.max(1, Math.ceil((Math.min(range.to.getTime(), Date.now()) - range.from.getTime()) / 86_400_000))
    const totalChange = past ? Math.round(data.total - past.total) : null

    const named = data.top.length === SHOWN + 1 ? SHOWN + 1 : SHOWN
    const slices: Slice[] = data.top.slice(0, named).map((c) => {
      const was = wasOf(c.category)
      return { label: c.category, amount: c.totalSpent, change: was === undefined ? null : Math.round(c.totalSpent - was) }
    })
    const rest = data.total - slices.reduce((sum, s) => sum + s.amount, 0)
    const others = data.top.length - slices.length
    // A single leftover category keeps its own name rather than becoming "Other"
    if (rest >= 1) slices.push({ label: t("flow.other"), amount: rest, change: null, other: true })
    const focused = active === null ? null : slices[active]

    return (
      // Side by side only when the section has the whole width; in half a page the figures sit above the ring
      <div className={cn("flex flex-col gap-6", oneMonth && "md:flex-row md:items-center")}>
        <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-4", oneMonth && "md:w-44 md:shrink-0 md:grid-cols-1")}>
          <Stat label={t("stats.page.spent")} value={money(data.total)} change={totalChange} money={money} />
          <Stat label={t("stats.page.per_day")} value={money(data.total / days)} money={money} />
          {rose && <Stat text label={t("stats.page.up_most")} value={rose.category} change={rose.change} money={money} />}
          {fell && <Stat text label={t("stats.page.down_most")} value={fell.category} change={fell.change} money={money} />}
        </dl>

        <div className={cn("flex min-w-0 flex-1 flex-col items-center gap-5", oneMonth && "sm:flex-row")}>
          <Ring slices={slices} total={data.total} active={active} onActive={setActive}>
            <span className="max-w-24 truncate text-xs text-muted-foreground">{focused ? focused.label : t("stats.page.spent")}</span>
            <span className="font-mono text-sm">{focused ? `${Math.round((focused.amount / data.total) * 100)}%` : money(data.total)}</span>
          </Ring>
          <ul className="w-full min-w-0 flex-1" onMouseLeave={() => setActive(null)}>
            {slices.map((slice, i) => (
              <li
                key={slice.label}
                onMouseEnter={() => setActive(i)}
                className={cn("flex items-baseline gap-2 py-1 text-sm transition-opacity", active !== null && active !== i && "opacity-50")}
              >
                <span className="size-2 shrink-0 translate-y-[-1px] self-center rounded-full" style={{ backgroundColor: colorOf(slice, i) }} />
                <span className="min-w-0 flex-1 truncate">
                  {slice.label}
                  {i === SHOWN && others > 0 && <span className="text-muted-foreground"> · {t("stats.page.more_categories", { count: others })}</span>}
                </span>
                <span className={cn("w-16 text-right font-mono text-xs", changeColor(slice.change))}>{slice.change ? changeText(slice.change, money) : ""}</span>
                <span className="w-9 text-right font-mono text-xs text-muted-foreground">{Math.round((slice.amount / data.total) * 100)}%</span>
                <span className="w-16 text-right font-mono">{money(slice.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    <Section title={t("stats.page.where_it_went")} aside={<span className="text-xs text-muted-foreground">{t(oneMonth ? "stats.page.compared_month" : "stats.page.compared")}</span>}>
      {content()}
    </Section>
  )
}
