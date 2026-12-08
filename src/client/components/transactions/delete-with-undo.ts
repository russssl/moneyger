import { useQueryClient } from "@tanstack/react-query"
import { useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

const WAIT = 5000
const AFFECTED = ["budgets", "transactions", "wallets", "stats", "digests", "analytics"]

// Outside React, so leaving the page doesn't lose a delete that is still waiting
let hidden: ReadonlySet<string> = new Set()
const waiting = new Map<string, () => void>()
const listeners = new Set<() => void>()

function setHidden(id: string, hide: boolean) {
  const next = new Set(hidden)
  if (hide) next.add(id)
  else next.delete(id)
  hidden = next
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

// Closing the tab means the undo was not taken
window.addEventListener("pagehide", () => waiting.forEach((commit) => commit()))

/** Hides a transaction at once and deletes it a few seconds later, unless undone. */
export function useDeleteWithUndo() {
  const { t } = useTranslation("finances")
  const queryClient = useQueryClient()

  const remove = (id: string) => {
    if (hidden.has(id)) return
    setHidden(id, true)

    const commit = () => {
      clearTimeout(timer)
      waiting.delete(id)
      toast.dismiss(id)
      void (async () => {
        try {
          const response = await fetch(`/api/transactions/${id}`, { method: "DELETE", keepalive: true })
          if (!response.ok) throw new Error()
          await Promise.all(AFFECTED.map((key) => queryClient.invalidateQueries({ queryKey: [key] })))
        } catch {
          toast.error(t("failed_to_remove_transaction"))
        }
        setHidden(id, false)
      })()
    }
    const timer = setTimeout(commit, WAIT)
    waiting.set(id, commit)

    toast(t("transaction_removed_successfully"), {
      id,
      duration: Infinity,
      action: {
        label: t("undo"),
        onClick: () => {
          clearTimeout(timer)
          waiting.delete(id)
          setHidden(id, false)
        },
      },
    })
  }

  return { remove, hidden: useSyncExternalStore(subscribe, () => hidden) }
}
