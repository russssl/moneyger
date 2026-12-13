import { ArrowRightLeft, ChevronDown, Gift, Minus, PiggyBank, Plus, Repeat, Target, Wallet } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu"
import { cn } from "@/client/lib/utils"
import { useQuickAdd } from "./use-quick-add"

export function QuickActions({ className }: { className?: string }) {
  const { t } = useTranslation("quick_actions")
  const { choose, forms } = useQuickAdd({ keys: true })

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <Button size="sm" onClick={() => choose("expense")}>
        <Minus className="mr-1.5 h-4 w-4" />{t("add_expense")}
        <kbd className="ml-2 hidden font-sans text-[10px] opacity-60 lg:inline">E</kbd>
      </Button>
      <Button size="sm" variant="outline" onClick={() => choose("income")}>
        <Plus className="mr-1.5 h-4 w-4" />{t("add_income")}
        <kbd className="ml-2 hidden font-sans text-[10px] opacity-60 lg:inline">I</kbd>
      </Button>
      <Button size="sm" variant="outline" onClick={() => choose("transfer")}>
        <ArrowRightLeft className="mr-1.5 h-4 w-4" />{t("add_transfer")}
        <kbd className="ml-2 hidden font-sans text-[10px] opacity-60 lg:inline">T</kbd>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" aria-label={t("more")}>{t("more")}<ChevronDown className="ml-1.5 h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onSelect={() => choose("recurring")}><Repeat className="mr-2 h-4 w-4" />{t("add_recurring")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => choose("wallet")}><Wallet className="mr-2 h-4 w-4" />{t("add_wallet")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => choose("saving")}><PiggyBank className="mr-2 h-4 w-4" />{t("add_saving")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => choose("budget")}><Target className="mr-2 h-4 w-4" />{t("add_budget")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => choose("wishlist")}><Gift className="mr-2 h-4 w-4" />{t("add_wishlist")}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <p className="px-2 py-1.5 text-xs text-muted-foreground">{t("keys_hint")}</p>
        </DropdownMenuContent>
      </DropdownMenu>
      {forms}
    </div>
  )
}
