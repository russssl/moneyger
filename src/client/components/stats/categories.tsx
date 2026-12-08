import { useTranslation } from "react-i18next"
import { Skeleton } from "@/client/components/ui/skeleton"
import { formatMoney, Section, useStats, type Range } from "./section"

type Categories = { total: number; top: { category: string; totalSpent: number; share: number }[] }

/** Every large category on one line: how much, and how that compares with the period before. */
export default function Categories({ range, before, currency, oneMonth }: { range: Range; before: Range; currency: string; oneMonth: boolean }) {
  const { t } = useTranslation("finances")
  const { data } = useStats<Categories>("categories", range)
  const { data: past } = useStats<Categories>("categories", before)
  const money = (value: number) => formatMoney(value, currency)
  const largest = data?.top[0]?.totalSpent || 1
  const previous = new Map(past?.top.map((c) => [c.category, c.totalSpent]))
  const rest = data ? data.total - data.top.reduce((sum, c) => sum + c.totalSpent, 0) : 0

  return (
    <Section title={t("stats.page.where_it_went")} aside={<span className="text-xs text-muted-foreground">{t(oneMonth ? "stats.page.compared_month" : "stats.page.compared")}</span>}>
      {!data ? <Skeleton className="h-64 w-full" /> : !data.top.length ? <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p> : (
        <ul>
          {data.top.map((c) => {
            const was = previous.get(c.category)
            const change = was === undefined ? null : Math.round(c.totalSpent - was)
            return (
              <li key={c.category} className="border-b py-2">
                <div className="flex items-baseline gap-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">{c.category}</span>
                  <span className="font-mono text-xs text-muted-foreground">{change ? `${change > 0 ? "▲" : "▼"} ${money(Math.abs(change))}` : ""}</span>
                  <span className="w-20 text-right font-mono">{money(c.totalSpent)}</span>
                </div>
                <div className="mt-1.5 h-1 bg-muted"><div className="h-full bg-foreground/70" style={{ width: `${(c.totalSpent / largest) * 100}%` }} /></div>
              </li>
            )
          })}
          {rest >= 1 && (
            <li className="flex justify-between py-2 text-sm text-muted-foreground"><span>{t("flow.other")}</span><span className="font-mono">{money(rest)}</span></li>
          )}
        </ul>
      )}
    </Section>
  )
}
