import { ArrowRightLeft, Minus, Gift, PiggyBank, Plus, Repeat, Target, Wallet, type LucideIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useQuickAdd, type Choice } from "@/client/components/dashboard/quick-actions/use-quick-add"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/client/components/ui/drawer"

export function BottomBarActionButton({ updateList }: { updateList: () => void }) {
  const { t } = useTranslation("quick_actions")
  const [menuOpen, setMenuOpen] = useState(false)
  const { choose: pick, forms } = useQuickAdd({ onSaved: updateList })

  const choose = (choice: Choice) => { setMenuOpen(false); pick(choice) }

  const item = (choice: Choice, Icon: LucideIcon, label: string, className: string) => (
    <button key={choice} type="button" onClick={() => choose(choice)} className={className}>
      <Icon className="h-5 w-5 shrink-0" />
      {label}
    </button>
  )
  const row = "flex w-full items-center gap-3 border-b py-4 text-left text-sm active:bg-muted"

  return (
    <>
      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerTrigger asChild>
          <button type="button" className="grid h-11 w-14 place-items-center bg-foreground text-background active:opacity-80">
            <Plus className="h-6 w-6" />
            <span className="sr-only">{t("title")}</span>
          </button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader className="px-4 pb-3 text-left">
            <DrawerTitle className="text-base">{t("title")}</DrawerTitle>
          </DrawerHeader>
          <div className="px-4 pb-6">
            {/* The three everyday entries get the largest targets */}
            <div className="grid grid-cols-3 border-y-2 border-foreground/80">
              {item("expense", Minus, t("add_expense"), "flex flex-col items-center gap-2 py-5 text-xs active:bg-muted")}
              {item("income", Plus, t("add_income"), "flex flex-col items-center gap-2 border-x py-5 text-xs active:bg-muted")}
              {item("transfer", ArrowRightLeft, t("add_transfer"), "flex flex-col items-center gap-2 py-5 text-xs active:bg-muted")}
            </div>
            {item("recurring", Repeat, t("add_recurring"), row)}
            {item("wallet", Wallet, t("add_wallet"), row)}
            {item("saving", PiggyBank, t("add_saving"), row)}
            {item("budget", Target, t("add_budget"), row)}
            {item("wishlist", Gift, t("add_wishlist"), row)}
          </div>
        </DrawerContent>
      </Drawer>
      {forms}
    </>
  )
}
