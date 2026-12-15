import { useEffect, useState } from "react"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"

/** Opens the add form when the app is started from its home screen shortcut (?add=expense). */
export default function ShortcutAdd() {
  const [type] = useState<"expense" | "income" | "transfer" | undefined>(() => {
    const add = new URLSearchParams(window.location.search).get("add")
    return add === "expense" || add === "income" || add === "transfer" ? add : undefined
  })
  const [open, setOpen] = useState(!!type)

  // So a reload doesn't open the form again
  useEffect(() => {
    if (type) window.history.replaceState(window.history.state, "", window.location.pathname)
  }, [type])

  if (!type) return null
  return <EditTransactionModal open={open} onOpenChange={setOpen} onSave={() => setOpen(false)} defaultTab={type} />
}
