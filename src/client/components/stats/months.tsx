import { SPENDING } from "./colors"
import { Headline } from "@/client/components/layout/headline"
import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Skeleton } from "@/client/components/ui/skeleton"
import { calendarDate, cn } from "@/client/lib/utils"
import { formatMoney, Section, useStats, type Range } from "./section"

type Time = { summaries: { periodStart: string; income: number; expense: number }[] }
type Snapshot = { currency: string; totalIncome: number; totalExpense: number; netFlow: number; savingsRate: number; startedOn: string | null }

export default function Months({ range, daily }: { range: Range; daily: boolean }) {
  const { t } = useTranslation("finances")
  const { data: total } = useStats<Snapshot>("snapshot", range)
  const { data: time } = useStats<Time>("time", range, { period: daily ? "day" : "month" })
  if (!total || !time) return <Skeleton className="h-72 w-full" />

  const money = (value: number) => formatMoney(value, total.currency)
  const byDay = new Map(time.summaries.map((s) => [s.periodStart.slice(0, 10), s]))
  const columns = !daily ? time.summaries : Array.from(
    { length: Math.floor(DateTime.fromJSDate(range.to).diff(DateTime.fromJSDate(range.from), "days").days) + 1 },
    (_, i) => {
      const day = DateTime.fromJSDate(range.from).plus({ days: i }).toISODate()!
      return byDay.get(day) ?? { periodStart: day, income: 0, expense: 0 }
    },
  )
  const largest = Math.max(1, ...columns.flatMap((m) => [m.income, m.expense]))
  const behind = total.netFlow < 0

  return (
    <div className="space-y-6">
      {total.startedOn ? (
        <Headline label={t("stats.page.since_start", { date: DateTime.fromISO(total.startedOn).setLocale("en").toFormat("d LLL") })} value={money(total.netFlow)}>
          {t("stats.page.in_out", { in: money(total.totalIncome), out: money(total.totalExpense) })}
        </Headline>
      ) : (
        <Headline label={t(behind ? "stats.page.overspent" : "stats.page.kept")} value={money(Math.abs(total.netFlow))} negative={behind}>
          {t("stats.page.in_out", { in: money(total.totalIncome), out: money(total.totalExpense) })}
          {total.totalIncome > 0 && !behind && ` · ${t("stats.page.of_income", { percent: Math.round(total.savingsRate) })}`}
        </Headline>
      )}

      <Section
        title={t(daily ? "stats.page.day_by_day" : "stats.page.month_by_month")}
        aside={
          <div className="flex gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 bg-positive" />{t("stats.page.in")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2" style={{ backgroundColor: SPENDING }} />{t("stats.page.out")}</span>
          </div>
        }
      >
        <ol className={cn("flex overflow-x-auto pb-1", daily ? "gap-0.5" : "gap-2")}>
          {columns.map((month, i) => {
            const net = month.income - month.expense
            const date = DateTime.fromJSDate(calendarDate(month.periodStart.slice(0, daily ? 10 : 7))).setLocale("en")
            const name = date.toFormat(daily ? "d LLL" : "LLL")
            const label = `${name}: ${t("stats.page.in_out", { in: money(month.income), out: money(month.expense) })}`
            return (
              <li key={month.periodStart} className={cn("flex flex-1 flex-col items-center gap-1", daily ? "min-w-0" : "min-w-11")} title={label}>
                <div className="flex h-36 w-full items-end justify-center gap-0.5 border-b" role="img" aria-label={label}>
                  <span className="w-full max-w-6 bg-positive" style={{ height: `${(month.income / largest) * 100}%` }} />
                  <span className="w-full max-w-6" style={{ height: `${(month.expense / largest) * 100}%`, backgroundColor: SPENDING }} />
                </div>
                <span className="h-4 whitespace-nowrap text-xs text-muted-foreground">{!daily ? name : i % 5 === 0 ? date.day : ""}</span>
                {!daily && <span className={cn("whitespace-nowrap font-mono text-[10px] sm:text-[11px]", net < 0 && "text-negative")}>{net > 0 ? "+" : ""}{money(net)}</span>}
              </li>
            )
          })}
        </ol>
      </Section>
    </div>
  )
}
