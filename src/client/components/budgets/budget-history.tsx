import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { useFetch } from "@/client/hooks/use-api"
import { calendarDate, cn } from "@/client/lib/utils"
import { money } from "./budget-rows"

type History = {
  currency: string
  months: string[]
  items: { categoryId: string; name: string; amount: number; spent: number[] }[]
}

/** Each budget, month by month: a column per month, filled to how much of the limit was used. */
export default function BudgetHistory({ from, to }: { from?: Date; to?: Date }) {
  const { t } = useTranslation("budgets")
  const query = { from: from?.toISOString(), to: to?.toISOString() }
  const { data } = useFetch<History>("/api/budgets/history", {
    queryKey: ["budgets", "history", query.from ?? "default", query.to ?? "default"],
    query,
  })
  if (!data?.items.length || !data.months.length) return null

  const thisMonth = DateTime.now().toFormat("yyyy-MM")
  const label = (month: string) => calendarDate(month).toLocaleString("en-US", { month: "short" })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("history")}</CardTitle>
        <CardDescription>{t("history_note")}</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <ul className="min-w-fit">
          {data.items.map((item) => {
            // The month still running can't count as kept yet
            const finished = item.spent.filter((_, i) => data.months[i]! < thisMonth)
            const kept = finished.filter((value) => value <= item.amount).length
            return (
              <li key={item.categoryId} className="flex items-end gap-4 border-b py-3">
                <div className="w-32 shrink-0">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{t("kept", { kept, total: finished.length })}</p>
                </div>
                <div className="flex flex-1 items-end gap-1.5">
                  {item.spent.map((value, i) => {
                    const over = value > item.amount
                    const text = `${label(data.months[i]!)}: ${money(value, data.currency)} / ${money(item.amount, data.currency)}`
                    return (
                      <div key={data.months[i]} className="flex min-w-7 max-w-14 flex-1 flex-col items-center gap-1" title={text}>
                        <div className="flex h-10 w-full items-end bg-muted" role="img" aria-label={text}>
                          <span className={cn("w-full", over ? "bg-negative" : "bg-foreground/60")} style={{ height: `${Math.min(100, (value / item.amount) * 100)}%` }} />
                        </div>
                        <span className="text-[11px] text-muted-foreground">{label(data.months[i]!)}</span>
                      </div>
                    )
                  })}
                </div>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
