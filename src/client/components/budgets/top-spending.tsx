import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Icon } from "@/client/components/ui/icon-picker"
import { money, ShareTip, type BudgetItem, type Budgets } from "./budget-rows"

const SHOWN = 5

export function TopSpending({ data, onSetBudget }: { data: Budgets; onSetBudget: (item: BudgetItem) => void }) {
  const { t } = useTranslation("budgets")
  const top = data.items.filter((item) => item.spent > 0).sort((a, b) => b.spent - a.spent).slice(0, SHOWN)
  if (!top.length || data.total <= 0) return null

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium">{t("top_spending")}</h2>
      <ul className="space-y-3">
        {top.map((item) => {
          const share = (item.spent / data.total) * 100
          return (
            <li key={item.categoryId} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 truncate">
                  {item.iconName && <Icon name={item.iconName} className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  {item.name}
                </span>
                <span className="whitespace-nowrap font-mono">
                  {money(item.spent, data.currency)}
                  <span className="text-muted-foreground"> · <ShareTip name={item.name}>{share < 1 ? "<1" : Math.round(share)}%</ShareTip></span>
                </span>
              </div>
              <div className="h-2 w-full bg-muted">
                <div className="h-full bg-foreground/60" style={{ width: `${share}%` }} />
              </div>
              {item.amount === null && (
                <Button variant="link" size="sm" className="h-auto p-0 text-xs text-muted-foreground" onClick={() => onSetBudget(item)}>
                  {t("set_budget")}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
