import { RECURRING, SPENDING } from "./colors"
import { useTranslation } from "react-i18next"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { useFetch } from "@/client/hooks/use-api"
import { calendarDate, formatMoney } from "@/client/lib/utils"

type Recurring = {
  currency: string
  monthly: number
  items: { id: string; name: string; monthly: number }[]
  months: { month: string; recurring: number; other: number }[]
}

/** What repeats: the monthly commitment, and its share of each month's spending. */
export default function RecurringCard({ from, to, walletId }: { from?: Date; to?: Date; walletId?: string }) {
  const { t } = useTranslation("finances")
  const query = { from: from?.toISOString(), to: to?.toISOString(), walletId }
  const { data } = useFetch<Recurring>("/api/stats/recurring", {
    queryKey: ["stats", "recurring", query.from ?? "default", query.to ?? "default", walletId ?? "all"],
    query,
  })
  if (!data?.items.length) return null

  const money = (value: number) => formatMoney(value, data.currency, { digits: 0 })
  const largest = Math.max(1, ...data.months.map((m) => m.recurring + m.other))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("stats.recurring.title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div>
          <p className="font-mono text-2xl font-medium">{money(data.monthly)}</p>
          <p className="mb-2 text-sm text-muted-foreground">{t("stats.recurring.a_month")}</p>
          <ul>
            {data.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 border-b py-1.5 text-sm">
                <span className="truncate">{item.name}</span>
                <span className="font-mono">{money(item.monthly)}</span>
              </li>
            ))}
          </ul>
        </div>
        {data.months.length > 1 && <div>
          <div className="mb-3 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2" style={{ backgroundColor: RECURRING }} />{t("stats.recurring.repeating")}</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2" style={{ backgroundColor: SPENDING, opacity: 0.55 }} />{t("stats.recurring.other")}</span>
          </div>
          <ul className="space-y-2">
            {data.months.map((m) => (
              <li key={m.month} className="flex items-center gap-3 text-xs" title={`${money(m.recurring)} + ${money(m.other)}`}>
                <span className="w-8 text-muted-foreground">{calendarDate(m.month).toLocaleString("en-US", { month: "short" })}</span>
                <span className="flex h-3 flex-1">
                  <span style={{ width: `${(m.recurring / largest) * 100}%`, backgroundColor: RECURRING }} />
                  <span style={{ width: `${(m.other / largest) * 100}%`, backgroundColor: SPENDING, opacity: 0.55 }} />
                </span>
                <span className="w-16 text-right font-mono">{money(m.recurring + m.other)}</span>
              </li>
            ))}
          </ul>
        </div>}
      </CardContent>
    </Card>
  )
}
