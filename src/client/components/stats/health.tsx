import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { calendarDate, cn } from "@/client/lib/utils"
import { scoreColor } from "./colors"
import { formatMoney, Section } from "./section"

type Measure = "savingsRate" | "cushionMonths" | "monthsInBlack" | "spendingVariation"
type Health = {
  currency: string
  history: {
    month: string
    months: number
    score: number
    measures: { savingsRate: number | null; cushionMonths: number | null; monthsInBlack: number; spendingVariation: number | null; typicalMonthlySpending: number }
    scores: Record<Measure, number | null>
  }[]
}

const monthName = (month: string, style: "short" | "long") => calendarDate(month).toLocaleString("en-US", { month: style })

/** The score month by month. Picking a month shows what made it. Not tied to the page's dates. */
export default function HealthSection({ walletId }: { walletId?: string }) {
  const { t } = useTranslation("finances")
  const { data } = useFetch<Health>("/api/stats/analytics/health", { queryKey: ["stats", "health", walletId ?? "all"], query: { walletId } })
  const [picked, setPicked] = useState<string>()
  const shown = data?.history.find((h) => h.month === picked) ?? data?.history.at(-1)
  if (!data || !shown) return null

  const m = shown.measures
  const rows = [
    { key: "savings_rate", value: m.savingsRate === null ? "—" : `${m.savingsRate}%`, points: shown.scores.savingsRate },
    { key: "cushion", value: m.cushionMonths === null ? "—" : t("stats.insights.months_value", { value: m.cushionMonths }), points: shown.scores.cushionMonths },
    { key: "in_black", value: `${m.monthsInBlack}/${shown.months}`, points: shown.scores.monthsInBlack },
    { key: "variation", value: m.spendingVariation === null ? "—" : `±${m.spendingVariation}%`, points: shown.scores.spendingVariation },
  ]
  const first = data.history[0]!
  const change = shown.score - first.score

  return (
    <Section
      title={t("stats.insights.financial_health")}
      aside={<span className="font-mono text-lg font-medium" style={{ color: scoreColor(shown.score) }} title={t("stats.help.health")}>{shown.score}<span className="text-xs text-muted-foreground">/100</span></span>}
    >
      <p className="mb-3 text-sm text-muted-foreground">
        {t("stats.page.health_window", { month: monthName(shown.month, "long"), count: shown.months })}
        {shown !== first && change !== 0 && ` ${t(change > 0 ? "stats.page.health_up" : "stats.page.health_down", { points: Math.abs(change), month: calendarDate(first.month).toLocaleString("en-US", { month: "long", year: "numeric" }) })}`}
      </p>

      <ol className="mb-4 flex gap-1">
        {data.history.map((h) => (
          <li key={h.month} className="min-w-0 max-w-16 flex-1">
            <button type="button" className="w-full" aria-pressed={h === shown} aria-label={`${monthName(h.month, "long")}: ${h.score}`} onClick={() => setPicked(h.month)}>
              <span className="flex h-20 items-end border-b">
                <span className={cn("w-full", h !== shown && "opacity-40")} style={{ height: `${h.score}%`, backgroundColor: scoreColor(h.score) }} />
              </span>
              <span className={cn("block font-mono text-[11px]", h !== shown && "text-muted-foreground")}>{h.score}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{monthName(h.month, "short")}</span>
            </button>
          </li>
        ))}
      </ol>

      <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.key} className="border-b py-2" title={t(`stats.insights.${row.key}_hint`, { amount: formatMoney(m.typicalMonthlySpending, data.currency) })}>
            <div className="flex justify-between text-sm"><span>{t(`stats.insights.${row.key}`)}</span><span className="font-mono">{row.value}</span></div>
            <div className="mt-1.5 h-1 bg-muted"><div className="h-full" style={{ width: `${row.points ?? 0}%`, backgroundColor: scoreColor(row.points ?? 0) }} /></div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
