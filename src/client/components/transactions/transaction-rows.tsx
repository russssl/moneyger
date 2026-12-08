import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat, Trash2 } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import RecurringForm, { type RecurringDraft } from "@/client/components/recurring/recurring-form"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Icon } from "@/client/components/ui/icon-picker"
import { useMutation } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn } from "@/client/lib/utils"
import { type TransactionWithCategory } from "@/server/db/transaction"

const money = (amount: string, currency: string | null) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD" }).format(Math.abs(Number(amount)))

function useDeleteTransaction() {
  const { t } = useTranslation("finances")
  const mutation = useMutation<{ id: string }, unknown>(
    (data) => `/api/transactions/${data.id}`,
    "DELETE",
    { invalidates: [["budgets"], ["transactions"], ["wallets"], ["stats"], ["digests"], ["analytics"]] },
  )

  const remove = async (id: string) => {
    if (mutation.isPending || !window.confirm(t("confirm_delete_transaction"))) return
    const toastId = toast.loading(t("removing_transaction"))
    try {
      await mutation.mutateAsync({ id })
      toast.success(t("transaction_removed_successfully"), { id: toastId })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("failed_to_remove_transaction"), { id: toastId })
    }
  }

  return { remove, isDeleting: mutation.isPending }
}

function Row({ transaction, showDate, onEdit, onDelete, onRepeat, isDeleting }: {
  onEdit: (transaction: TransactionWithCategory) => void
  onRepeat: (transaction: TransactionWithCategory) => void
  transaction: TransactionWithCategory
  showDate: boolean
  onDelete: (id: string) => void
  isDeleting: boolean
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
      <span className={cn("whitespace-nowrap font-mono text-sm font-medium", type === "transfer" && "text-muted-foreground")}>
        {type === "income" ? "+" : type === "expense" ? "−" : ""}{money(transaction.amount, wallet.currency)}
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
        disabled={isDeleting}
        onClick={() => onDelete(transaction.id)}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  )
}

/** Transactions as a list, optionally under a heading per day. */
export function TransactionRows({ transactions, groupByDay = false }: { transactions: TransactionWithCategory[]; groupByDay?: boolean }) {
  const { remove, isDeleting } = useDeleteTransaction()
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
        <Row key={transaction.id} transaction={transaction} showDate={!groupByDay} onEdit={setEditing} onDelete={(id) => void remove(id)} onRepeat={repeat} isDeleting={isDeleting} />
      ))}
    </ul>
  )

  const form = (
    <>
      <RecurringForm open={formOpen} onOpenChange={setFormOpen} draft={repeating} />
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
