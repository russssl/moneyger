import { useEffect, useState, type ReactNode } from "react"
import RecurringForm from "@/client/components/recurring/recurring-form"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import EditWalletModal from "@/client/components/wallets/edit-wallet-modal"
import BudgetForm from "@/client/components/budgets/budget-form"
import { useBudgets } from "@/client/components/budgets/budget-rows"
import { useForecast } from "@/client/components/timeline/use-forecast"
import ItemForm from "@/client/components/wishlist/item-form"

export type Choice = "expense" | "income" | "transfer" | "recurring" | "wallet" | "saving" | "budget" | "wishlist"
type Kind = "expense" | "income" | "transfer"

const isKind = (c: Choice): c is Kind => c === "expense" || c === "income" || c === "transfer"
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))

// These two need data, so they only load it once opened
function BudgetHost({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { data } = useBudgets()
  return data ? <BudgetForm open onOpenChange={onOpenChange} data={data} /> : null
}
function WishlistHost({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { data } = useForecast(3, [], 60_000)
  return data ? <ItemForm open onOpenChange={onOpenChange} forecast={data} /> : null
}

/** Everything the add menus share: which form is open and the E / I / T keys. */
export function useQuickAdd({ onSaved, keys = false }: { onSaved?: () => void; keys?: boolean }) {
  const [open, setOpen] = useState<Choice>()
  // Kept after closing, so a form doesn't switch type while it animates away
  const [type, setType] = useState<Kind>("expense")

  const choose = (choice: Choice) => {
    if (isKind(choice)) setType(choice)
    setOpen(choice)
  }
  useEffect(() => {
    if (!keys) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || typing(e.target) || document.querySelector("[role=dialog], [role=listbox], [role=menu]")) return
      const choice = ({ e: "expense", i: "income", t: "transfer" } as const)[e.key.toLowerCase() as "e" | "i" | "t"]
      if (!choice) return
      e.preventDefault()
      choose(choice)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [keys])

  const close = (isOpen: boolean) => { if (!isOpen) setOpen(undefined) }

  const forms: ReactNode = (
    <>
      <EditTransactionModal
        key={type}
        open={open === "expense" || open === "income" || open === "transfer"}
        onOpenChange={close}
        onSave={() => { setOpen(undefined); onSaved?.() }}
        defaultTab={type}
      />
      <RecurringForm open={open === "recurring"} onOpenChange={close} />
      {open === "budget" && <BudgetHost onOpenChange={close} />}
      {open === "wishlist" && <WishlistHost onOpenChange={close} />}
      <EditWalletModal
        open={open === "wallet" || open === "saving"}
        onOpenChange={close}
        // Nothing to delete: these menus only create wallets
        onDelete={() => setOpen(undefined)}
        onSave={() => { setOpen(undefined); onSaved?.() }}
        defaultIsSavingAccount={open === "saving"}
      />
    </>
  )

  return { choose, forms }
}
