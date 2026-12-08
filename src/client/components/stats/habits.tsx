import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Skeleton } from "@/client/components/ui/skeleton"
import { formatMoney, Section, useStats, type Range } from "./section"

type Behavior = { byHour: { hour: number; total: number }[]; byWeekday: { day: number; total: number }[] }
type Spending = { spikes: { id: string; amount: number; transaction_date: string; description: string | null }[] }

function Bars({ items, currency, every = 1 }: { items: { label: string; value: number }[]; currency: string; every?: number }) {
  const largest = Math.max(1, ...items.map((item) => item.value))
  return (
    <ol className="flex items-end gap-0.5">
      {items.map((item, i) => (
        <li key={item.label} className="min-w-0 flex-1" title={`${item.label}: ${formatMoney(item.value, currency)}`}>
          <div className="flex h-20 items-end border-b" role="img" aria-label={`${item.label}: ${formatMoney(item.value, currency)}`}>
            <span className="w-full bg-foreground/70" style={{ height: `${(item.value / largest) * 100}%` }} />
          </div>
          <span className="block h-4 whitespace-nowrap text-[11px] text-muted-foreground">{i % every === 0 ? item.label : ""}</span>
        </li>
      ))}
    </ol>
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
  }))
  const hours = behavior?.byHour.map((h) => ({ label: `${String(h.hour).padStart(2, "0")}:00`, value: h.total })) ?? []

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
      <Section title={t("stats.page.when")}>
        {!behavior ? <Skeleton className="h-52 w-full" /> : (
          <div className="space-y-4">
            <Bars items={week} currency={currency} />
            <Bars items={hours} currency={currency} every={6} />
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
