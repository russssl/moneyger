import { Fragment } from "react"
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
        {/* One grid: months are labelled once, and the cells stretch to fill the card */}
        <div className="grid gap-x-1.5 gap-y-1" style={{ gridTemplateColumns: `minmax(7rem, 12rem) repeat(${data.months.length}, minmax(2rem, 1fr))`, minWidth: `${7 + data.months.length * 2.5}rem` }}>
          <span aria-hidden />
          {data.months.map((month) => (
            <span key={month} className="pb-1 text-center text-[11px] text-muted-foreground">{label(month)}</span>
          ))}
          {data.items.map((item) => {
            // The month still running can't count as kept yet
            const finished = item.spent.filter((_, i) => data.months[i]! < thisMonth)
            const kept = finished.filter((value) => value <= item.amount).length
            return (
              <Fragment key={item.categoryId}>
                <div className="min-w-0 self-center border-t py-1.5 pr-2">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{t("kept", { kept, total: finished.length })}</p>
                </div>
                {item.spent.map((value, i) => {
                  const over = value > item.amount
                  const text = `${label(data.months[i]!)}: ${money(value, data.currency)} / ${money(item.amount, data.currency)}`
                  return (
                    <div key={data.months[i]} className="border-t py-1.5" title={text}>
                      <div className="flex h-full min-h-8 items-end bg-muted" role="img" aria-label={text}>
                        <span className={cn("w-full", over ? "bg-negative" : "bg-positive opacity-70")} style={{ height: `${Math.min(100, (value / item.amount) * 100)}%` }} />
                      </div>
                    </div>
                  )
                })}
              </Fragment>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
