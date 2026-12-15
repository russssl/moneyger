import { Pencil } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Icon } from "@/client/components/ui/icon-picker"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/client/components/ui/tooltip"
import { useFetch } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn, formatMoney } from "@/client/lib/utils"

export type BudgetItem = {
  categoryId: string
  name: string
  iconName: string | null
  budgetId: string | null
  amount: number | null
  spent: number
  count: number
  byWallet: { walletId: string; amount: number }[]
  average: number | null
}

export type Budgets = { currency: string; day: number; daysInMonth: number; total: number; items: BudgetItem[] }

export const useBudgets = () => useFetch<Budgets>("/api/budgets", { queryKey: ["budgets"] })

export const money = (value: number, currency: string) => formatMoney(value, currency)

/** Over, on the way to going over, or fine. A single large payment such as rent is not a pace. */
export function budgetState(item: BudgetItem, data: Budgets) {
  const limit = item.amount ?? 0
  if (item.spent > limit) return "over"
  const projected = (item.spent / data.day) * data.daysInMonth
  return item.count >= 3 && data.day >= 7 && projected > limit * 1.05 ? "fast" : "fine"
}

export function ShareTip({ children, name }: { children: React.ReactNode; name: string }) {
  const { t } = useTranslation("budgets")
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger type="button" className="cursor-help underline decoration-dotted underline-offset-2">{children}</TooltipTrigger>
        <TooltipContent className="max-w-60">{t("share_hint", { name })}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function Row({ item, data, onEdit }: { item: BudgetItem; data: Budgets; onEdit?: (item: BudgetItem) => void }) {
  const { t } = useTranslation("budgets")
  const color = useWalletColors()
  const limit = item.amount!
  const state = budgetState(item, data)
  // When overspent, the bar is the whole spend and the limit falls inside it
  const scale = Math.max(limit, item.spent)
  const share = data.total > 0 ? Math.round((item.spent / data.total) * 100) : null

  return (
    <li className="flex items-center gap-3 border-b py-4">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="flex items-center gap-2 truncate text-sm font-medium">
            {item.iconName && <Icon name={item.iconName} className="h-4 w-4 text-muted-foreground" />}
            {item.name}
          </span>
          <span className="font-mono text-sm">
            {money(item.spent, data.currency)}
            <span className="text-muted-foreground"> / {money(limit, data.currency)}</span>
          </span>
        </div>
        <div className="relative">
          <div className="flex h-2.5 w-full bg-muted">
            {item.byWallet.map((part) => (
              <span key={part.walletId} style={{ width: `${(part.amount / scale) * 100}%`, backgroundColor: color(part.walletId) }} />
            ))}
          </div>
          {/* Where an even month would be today, or the limit once it is passed */}
          <span
            aria-hidden
            className={cn("absolute -inset-y-1 w-0.5", state === "over" ? "bg-negative" : "bg-foreground")}
            style={{ left: `${state === "over" ? (limit / scale) * 100 : (data.day / data.daysInMonth) * 100}%` }}
          />
        </div>
        <p className={cn("text-xs", state === "over" ? "text-negative" : state === "fast" ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground")}>
          {state === "over"
            ? t("over", { amount: money(item.spent - limit, data.currency) })
            : state === "fast"
              ? t("fast", { amount: money((item.spent / data.day) * data.daysInMonth, data.currency) })
              : t("left", { amount: money(limit - item.spent, data.currency) })}
          {share !== null && <span className="text-muted-foreground"> · <ShareTip name={item.name}>{t("share", { percent: share === 0 && item.spent > 0 ? "<1" : share })}</ShareTip></span>}
        </p>
      </div>
      {onEdit && (
        <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={t("edit")} onClick={() => onEdit(item)}>
          <Pencil className="h-4 w-4" />
        </Button>
      )}
    </li>
  )
}

export function BudgetRows({ items, data, onEdit }: { items: BudgetItem[]; data: Budgets; onEdit?: (item: BudgetItem) => void }) {
  return (
    <ul>
      {items.map((item) => <Row key={item.categoryId} item={item} data={data} onEdit={onEdit} />)}
    </ul>
  )
}
