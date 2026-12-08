import { ArrowRightLeft, Minus, PiggyBank, Plus, Repeat, Wallet, type LucideIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import RecurringForm from "@/client/components/recurring/recurring-form"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/client/components/ui/drawer"
import EditWalletModal from "@/client/components/wallets/edit-wallet-modal"

type Open = "expense" | "income" | "transfer" | "recurring" | "wallet" | "saving"

export function BottomBarActionButton({ updateList }: { updateList: () => void }) {
  const { t } = useTranslation("quick_actions")
  const [menuOpen, setMenuOpen] = useState(false)
  const [open, setOpen] = useState<Open>()
  // Kept after closing, so a form doesn't switch type while it animates away
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense")

  const choose = (choice: Open) => {
    setMenuOpen(false)
    if (choice === "expense" || choice === "income" || choice === "transfer") setType(choice)
    setOpen(choice)
  }
  const close = (isOpen: boolean) => { if (!isOpen) setOpen(undefined) }

  const item = (choice: Open, Icon: LucideIcon, label: string, className: string) => (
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
          </div>
        </DrawerContent>
      </Drawer>
      <EditTransactionModal
        key={type}
        open={open === "expense" || open === "income" || open === "transfer"}
        onOpenChange={close}
        onSave={updateList}
        defaultTab={type}
      />
      <RecurringForm open={open === "recurring"} onOpenChange={close} />
      <EditWalletModal
        open={open === "wallet" || open === "saving"}
        onOpenChange={close}
        // Nothing to delete: this menu only creates wallets
        onDelete={() => setOpen(undefined)}
        onSave={updateList}
        defaultIsSavingAccount={open === "saving"}
      />
    </>
  )
}
