import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat, Trash2 } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import RecurringForm, { type RecurringDraft } from "@/client/components/recurring/recurring-form"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Icon } from "@/client/components/ui/icon-picker"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useConfirmDelete } from "@/client/components/common/confirm-delete"
import { LEDGER_KEYS } from "@/client/lib/ledger"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn, formatMoney } from "@/client/lib/utils"
import { type TransactionWithCategory } from "@/server/db/transaction"

const money = (type: string | null, amount: string, currency: string | null) =>
  formatMoney(type === "expense" ? -Math.abs(Number(amount)) : Math.abs(Number(amount)), currency ?? "USD")

function Row({ transaction, showDate, onEdit, onDelete, onRepeat }: {
  onEdit: (transaction: TransactionWithCategory) => void
  onRepeat: (transaction: TransactionWithCategory) => void
  transaction: TransactionWithCategory
  showDate: boolean
  onDelete: (transaction: TransactionWithCategory) => void
}) {
  const { t } = useTranslation("general")
  const { t: tRecurring } = useTranslation("recurring")
  const color = useWalletColors()
  const { type, category, wallet, transaction_date: date } = transaction
  const destination = transaction.transfers?.[0]?.toWallet?.name
  const TypeIcon = type === "income" ? ArrowDownLeft : type === "transfer" ? ArrowLeftRight : ArrowUpRight

  const parts = transaction.splits?.map((s) => s.category?.name).filter(Boolean).join(", ")
  const details = [
    category?.name ?? parts,
    destination ? `${wallet.name} → ${destination}` : wallet.name,
    showDate && date ? DateTime.fromJSDate(new Date(date)).toLocaleString({ day: "numeric", month: "short" }) : null,
  ].filter(Boolean).join(" · ")

  return (
    <li className="group relative flex items-center gap-3 py-3 pl-3">
      <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded" style={{ backgroundColor: color(transaction.walletId) }} />
      <span className="grid w-5 shrink-0 place-items-center text-muted-foreground">
        {category?.iconName ? <Icon name={category.iconName} className="h-4 w-4" /> : <TypeIcon className="h-4 w-4" />}
      </span>
      <button type="button" className="min-w-0 flex-1 text-left" title={t("edit")} onClick={() => onEdit(transaction)}>
        <p className="truncate text-sm font-medium">{transaction.description || category?.name || parts || (type ? t(type as "expense") : "")}</p>
        <p className="truncate text-xs text-muted-foreground">{details}</p>
      </button>
      <span className={cn("whitespace-nowrap font-mono text-sm font-medium", type === "transfer" && "text-muted-foreground", type === "income" && "text-positive")}>
        {money(type, transaction.amount, wallet.currency)}
      </span>
      {/* A transfer's destination isn't in the list data, so only income and expenses can be repeated from here */}
      {type !== "transfer" && (
        <Button
          variant="ghost"
          size="icon"
          className="hidden h-8 w-8 shrink-0 text-muted-foreground focus-visible:opacity-100 sm:inline-flex md:opacity-0 md:group-hover:opacity-100"
          aria-label={tRecurring("repeat")}
          title={tRecurring("repeat")}
          onClick={() => onRepeat(transaction)}
        >
          <Repeat className="h-4 w-4" />
        </Button>
      )}
      {/* Always visible on touch screens; on pointer devices it appears with the row */}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-negative focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        aria-label={t("delete")}
        onClick={() => onDelete(transaction)}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  )
}

/** Transactions as a list, optionally under a heading per day. */
export function TransactionRows({ transactions, groupByDay = false }: { transactions: TransactionWithCategory[]; groupByDay?: boolean }) {
  const { t } = useTranslation("finances")
  const queryClient = useQueryClient()
  const { ask, dialog: confirmDialog } = useConfirmDelete()
  const remove = (transaction: TransactionWithCategory) => ask({
    title: t("delete_transaction"),
    description: [
      transaction.description || transaction.category?.name,
      formatMoney(Number(transaction.amount), transaction.wallet.currency ?? "USD"),
      transaction.transaction_date ? DateTime.fromJSDate(new Date(transaction.transaction_date)).toLocaleString(DateTime.DATE_MED) : "",
    ].filter(Boolean).join(" · "),
    onConfirm: async () => {
      const response = await fetch(`/api/transactions/${transaction.id}`, { method: "DELETE" })
      if (!response.ok) throw new Error(t("failed_to_remove_transaction"))
      await Promise.all(LEDGER_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      toast.success(t("transaction_removed_successfully"))
    },
  })
  const [repeating, setRepeating] = useState<RecurringDraft>()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<TransactionWithCategory>()

  const repeat = (transaction: TransactionWithCategory) => {
    // The first copy is a month after the original, so the original isn't entered twice
    setRepeating({
      type: transaction.type as "income" | "expense",
      walletId: transaction.walletId,
      categoryId: transaction.categoryId ?? undefined,
      amount: transaction.amount,
      description: transaction.description ?? transaction.category?.name,
      startDate: DateTime.fromJSDate(new Date(transaction.transaction_date ?? Date.now())).plus({ months: 1 }).toISODate()!,
    })
    setFormOpen(true)
  }
  const rows = (items: TransactionWithCategory[]) => (
    <ul className="divide-y divide-border/60">
      {items.map((transaction) => (
        <Row key={transaction.id} transaction={transaction} showDate={!groupByDay} onEdit={setEditing} onDelete={remove} onRepeat={repeat} />
      ))}
    </ul>
  )

  const form = (
    <>
      <RecurringForm open={formOpen} onOpenChange={setFormOpen} draft={repeating} />
      {confirmDialog}
      <EditTransactionModal open={!!editing} onOpenChange={(open) => !open && setEditing(undefined)} transaction={editing} />
    </>
  )

  if (!groupByDay) return <>{rows(transactions)}{form}</>

  const days = new Map<string, TransactionWithCategory[]>()
  for (const transaction of transactions) {
    const day = transaction.transaction_date ? DateTime.fromJSDate(new Date(transaction.transaction_date)).toISODate()! : ""
    days.set(day, [...(days.get(day) ?? []), transaction])
  }

  return (
    <div className="space-y-5">
      {[...days].map(([day, items]) => (
        <section key={day}>
          <h2 className="border-b pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {day ? DateTime.fromISO(day).toLocaleString({ weekday: "short", day: "numeric", month: "long", year: "numeric" }) : "—"}
          </h2>
          {rows(items)}
        </section>
      ))}
      {form}
    </div>
  )
}
