import { Pencil, Trash2, Zap } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { LEDGER_KEYS } from "@/client/lib/ledger"
import RecurringForm from "@/client/components/recurring/recurring-form"
import { useConfirmDelete } from "@/client/components/common/confirm-delete"
import { Button } from "@/client/components/ui/button"
import { useFetch, useMutation } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn, formatMoney } from "@/client/lib/utils"
import { type RecurringItem } from "@/server/db/recurring"
import AmountInput from "@/client/components/common/amount-input"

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
  const next = DateTime.fromISO(item.nextDate)
  const loose = item.flexible && !item.autoPost && !waiting

  const run = (action: Promise<unknown>) =>
    void action.catch((error) => toast.error(error instanceof Error ? error.message : tGeneral("error")))

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <div
        title={next.toLocaleString(DateTime.DATE_FULL)}
        className={cn("flex w-11 shrink-0 flex-col items-center rounded-md border py-1 leading-none", waiting && "border-amber-500/60 text-amber-600 dark:text-amber-500")}
      >
        <span className="font-mono text-sm font-medium">{loose && "~"}{next.day}</span>
        <span className="mt-0.5 text-[10px] uppercase text-muted-foreground">{next.toFormat(next.year === DateTime.now().year ? "LLL" : "LLL ''yy")}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.description}</p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {waiting && <span className="font-medium text-amber-600 dark:text-amber-500">{t(item.early ? "around" : "due")} ·</span>}
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color(item.walletId) }} />
          <span className="truncate">{item.walletName}</span>
          {item.toWalletId && item.toWalletName && (
            <>
              <span aria-hidden>→</span>
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color(item.toWalletId) }} />
              <span className="truncate">{item.toWalletName}</span>
            </>
          )}
        </p>
      </div>
      <div className="flex flex-col items-end">
        <span className={cn("whitespace-nowrap font-mono text-sm font-medium", item.type === "transfer" && "text-muted-foreground", item.type === "income" && "text-positive")}>
          {item.variable && <span className="text-muted-foreground" title={t("variable")}>≈ </span>}{formatMoney(item.type === "expense" ? -shown : shown, item.currency)}
        </span>
        {manage && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {item.autoPost && <Zap className="size-3" aria-label={t("automatic")}><title>{t("automatic")}</title></Zap>}
            {t(item.frequency)}
          </span>
        )}
      </div>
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
          <AmountInput currency={item.currency} value={amount} aria-label={tGeneral("amount")} onValueChange={setAmount} className="h-8 w-28" />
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
        {items.map((item) => <Row key={`${item.id}-${item.nextDate}`} item={item} manage={manage} onEdit={() => setEditing(item)} />)}
      </ul>
      {manage && <RecurringForm open={!!editing} item={editing} onOpenChange={(open) => { if (!open) setEditing(undefined) }} />}
    </>
  )
}
