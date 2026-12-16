import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Skeleton } from "@/client/components/ui/skeleton"
import { WEEKDAY, WEEKEND } from "./colors"
import { formatMoney, Section, useStats, type Range } from "./section"

type Behavior = {
  byWeekday: { day: number; total: number }[]
  noSpend: { days: number; of: number; longest: number } | null
  weekend: { perDay: number; weekdayPerDay: number } | null
  afterPay: { perDay: number; restPerDay: number } | null
}
type Spending = { spikes: { id: string; amount: number; transaction_date: string; description: string | null }[] }

function Bars({ items, currency }: { items: { label: string; value: number; color: string }[]; currency: string }) {
  const largest = Math.max(1, ...items.map((item) => item.value))
  return (
    <ol className="flex items-end gap-0.5">
      {items.map((item) => (
        <li key={item.label} className="min-w-0 flex-1" title={`${item.label}: ${formatMoney(item.value, currency)}`}>
          <div className="flex h-20 items-end border-b" role="img" aria-label={`${item.label}: ${formatMoney(item.value, currency)}`}>
            <span className="w-full" style={{ height: `${(item.value / largest) * 100}%`, backgroundColor: item.color }} />
          </div>
          <span className="block h-4 whitespace-nowrap text-[11px] text-muted-foreground">{item.label}</span>
        </li>
      ))}
    </ol>
  )
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono">{value}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  )
}

/** When money gets spent, and the purchases that stand out. */
export default function Habits({ range, currency }: { range: Range; currency: string }) {
  const { t } = useTranslation("finances")
  const { data: behavior } = useStats<Behavior>("analytics/behavioral", range)
  const { data: spending } = useStats<Spending>("analytics/spending", range)
  // Monday first; the data counts from Sunday
  const week = [1, 2, 3, 4, 5, 6, 0].map((day) => ({
    label: DateTime.fromObject({ weekday: (day || 7) as 1 }).setLocale("en").toFormat("ccc"),
    value: behavior?.byWeekday[day]?.total ?? 0,
    color: day === 0 || day === 6 ? WEEKEND : WEEKDAY,
  }))
  const money = (value: number) => formatMoney(value, currency)

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <Section title={t("stats.page.when")}>
        {!behavior ? <Skeleton className="h-52 w-full" /> : (
          <div className="space-y-5">
            <Bars items={week} currency={currency} />
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {behavior.noSpend && (
                <Fact label={t("stats.page.no_spend_days")} value={t("stats.page.days_of", { days: behavior.noSpend.days, of: behavior.noSpend.of })}
                  note={behavior.noSpend.longest > 1 ? t("stats.page.longest_run", { count: behavior.noSpend.longest }) : undefined} />
              )}
              {behavior.weekend && (
                <Fact label={t("stats.page.weekends")} value={t("stats.page.a_day", { amount: money(behavior.weekend.perDay) })}
                  note={t("stats.page.on_weekdays", { amount: money(behavior.weekend.weekdayPerDay) })} />
              )}
              {behavior.afterPay && (
                <Fact label={t("stats.page.after_pay")} value={t("stats.page.a_day", { amount: money(behavior.afterPay.perDay) })}
                  note={t("stats.page.rest_of_month", { amount: money(behavior.afterPay.restPerDay) })} />
              )}
            </dl>
          </div>
        )}
      </Section>
      <Section title={t("stats.page.stood_out")}>
        {!spending ? <Skeleton className="h-52 w-full" /> : !spending.spikes.length ? <p className="text-sm text-muted-foreground">{t("stats.page.nothing_unusual")}</p> : (
          <ul>
            {spending.spikes.slice(0, 6).map((s) => (
              <li key={s.id} className="flex items-baseline gap-3 border-b py-2 text-sm">
                <span className="w-14 shrink-0 text-xs text-muted-foreground">{DateTime.fromISO(s.transaction_date).setLocale("en").toFormat("d LLL")}</span>
                <span className="min-w-0 flex-1 truncate">{s.description || "—"}</span>
                <span className="font-mono">{formatMoney(s.amount, currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
