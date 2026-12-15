import { Pencil, Trash2 } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { LEDGER_KEYS } from "@/client/lib/ledger"
import RecurringForm from "@/client/components/recurring/recurring-form"
import { useConfirmDelete } from "@/client/components/common/confirm-delete"
import { Button } from "@/client/components/ui/button"
import { Input } from "@/client/components/ui/input"
import { useFetch, useMutation } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn, formatMoney } from "@/client/lib/utils"
import { type RecurringItem } from "@/server/db/recurring"

export const useRecurring = () => useFetch<RecurringItem[]>("/api/recurring", { queryKey: ["recurring"] })


function Row({ item, manage, onEdit }: { item: RecurringItem; manage: boolean; onEdit: () => void }) {
  const { t } = useTranslation("recurring")
  const { t: tGeneral } = useTranslation("general")
  const color = useWalletColors()
  const [amount, setAmount] = useState(item.estimate === null ? item.amount : item.estimate.toFixed(2))
  const confirm = useMutation<{ date: string; amount: number }, unknown>(`/api/recurring/${item.id}/confirm`, "POST", { invalidates: LEDGER_KEYS })
  const skip = useMutation<{ date: string }, unknown>(`/api/recurring/${item.id}/skip`, "POST", { invalidates: LEDGER_KEYS })
  const adopt = useMutation<{ amount: number }, unknown>(`/api/recurring/${item.id}/amount`, "POST", { invalidates: LEDGER_KEYS })
  const remove = useMutation<{ id: string }, unknown>(`/api/recurring/${item.id}`, "DELETE", { invalidates: LEDGER_KEYS })
  const { ask, dialog } = useConfirmDelete()
  const busy = confirm.isPending || skip.isPending || remove.isPending || adopt.isPending
  const waiting = item.due && !item.autoPost
  const shown = item.estimate ?? Number(item.amount)

  const run = (action: Promise<unknown>) =>
    void action.catch((error) => toast.error(error instanceof Error ? error.message : tGeneral("error")))

  return (
    <li className="relative flex flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-3">
      <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded" style={{ backgroundColor: color(item.walletId) }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.description}</p>
        <p className={cn("truncate text-xs", waiting ? "font-medium text-amber-600 dark:text-amber-500" : "text-muted-foreground")}>
          {[
            waiting ? t(item.early ? "around" : "due") : null,
            (item.flexible && !item.autoPost && !waiting ? `${t("around")} ` : "") + DateTime.fromISO(item.nextDate).toLocaleString({ day: "numeric", month: "short", year: "numeric" }),
            manage ? t(item.frequency) : null,
            item.toWalletName ? `${item.walletName} → ${item.toWalletName}` : item.walletName,
            manage && item.autoPost ? t("automatic") : null,
          ].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className={cn("whitespace-nowrap font-mono text-sm font-medium", item.type === "transfer" && "text-muted-foreground", item.type === "income" && "text-positive")}>
        {item.variable && "~"}{formatMoney(item.type === "expense" ? -shown : shown, item.currency)}
      </span>
      {manage && (
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={tGeneral("edit")} disabled={busy} onClick={onEdit}>
          <Pencil className="h-4 w-4" />
        </Button>
      )}
      {manage && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-negative"
          aria-label={tGeneral("delete")}
          disabled={busy}
          onClick={() => ask({ title: t("delete_title"), description: `${item.description}. ${t("delete_note")}`, onConfirm: () => remove.mutateAsync({ id: item.id }) })}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
      {dialog}
      {manage && item.suggestion !== null && (
        <div className="flex w-full items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>{t("suggestion", { amount: formatMoney(item.suggestion, item.currency), set: formatMoney(Number(item.amount), item.currency) })}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(adopt.mutateAsync({ amount: item.suggestion! }))}>{t("suggestion_apply", { amount: formatMoney(item.suggestion, item.currency) })}</Button>
        </div>
      )}
      {waiting && (
        <div className="flex w-full items-center justify-end gap-2">
          <Input type="number" inputMode="decimal" step="0.01" min="0.01" value={amount} aria-label={tGeneral("amount")} onChange={(e) => setAmount(e.target.value)} className="h-8 w-28" />
          <Button size="sm" disabled={busy || !(Number(amount) > 0)} onClick={() => run(confirm.mutateAsync({ date: item.nextDate, amount: Number(amount) }))}>{t("confirm")}</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(skip.mutateAsync({ date: item.nextDate }))}>{t("skip")}</Button>
        </div>
      )}
    </li>
  )
}

export function RecurringRows({ items, manage = false }: { items: RecurringItem[]; manage?: boolean }) {
  const [editing, setEditing] = useState<RecurringItem>()
  return (
    <>
      <ul className="divide-y divide-border/60">
        {/* The key includes the date, so the amount field resets after each occurrence */}
        {items.map((item) => <Row key={`${item.id}-${item.nextDate}`} item={item} manage={manage} onEdit={() => setEditing(item)} />)}
      </ul>
      {manage && <RecurringForm open={!!editing} item={editing} onOpenChange={(open) => { if (!open) setEditing(undefined) }} />}
    </>
  )
}
