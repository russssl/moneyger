import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Trash2 } from "lucide-react"
import { DateTime } from "luxon"
import { toast } from "sonner"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Icon } from "@/client/components/ui/icon-picker"
import { useMutation } from "@/client/hooks/use-api"
import { cn } from "@/client/lib/utils"
import { type TransactionWithCategory } from "@/server/db/transaction"

const money = (amount: string, currency: string | null) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD" }).format(Math.abs(Number(amount)))

function useDeleteTransaction() {
  const { t } = useTranslation("finances")
  const mutation = useMutation<{ id: string }, unknown>(
    (data) => `/api/transactions/${data.id}`,
    "DELETE",
    { invalidates: [["transactions"], ["wallets"], ["stats"], ["digests"], ["analytics"]] },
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

function Row({ transaction, showDate, onDelete, isDeleting }: {
  transaction: TransactionWithCategory
  showDate: boolean
  onDelete: (id: string) => void
  isDeleting: boolean
}) {
  const { t } = useTranslation("general")
  const { type, category, wallet, transaction_date: date } = transaction
  const destination = transaction.transfers?.[0]?.toWallet?.name
  const TypeIcon = type === "income" ? ArrowDownLeft : type === "transfer" ? ArrowLeftRight : ArrowUpRight

  const details = [
    category?.name,
    destination ? `${wallet.name} → ${destination}` : wallet.name,
    showDate && date ? DateTime.fromJSDate(new Date(date)).toLocaleString({ day: "numeric", month: "short" }) : null,
  ].filter(Boolean).join(" · ")

  return (
    <li className="group flex items-center gap-3 py-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
        {category?.iconName ? <Icon name={category.iconName} className="h-4 w-4" /> : <TypeIcon className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{transaction.description || category?.name || (type ? t(type as "expense") : "")}</p>
        <p className="truncate text-xs text-muted-foreground">{details}</p>
      </div>
      <span className={cn("whitespace-nowrap text-sm font-medium tabular-nums", type === "income" && "text-emerald-600 dark:text-emerald-400", type === "transfer" && "text-muted-foreground")}>
        {type === "income" ? "+" : type === "expense" ? "−" : ""}{money(transaction.amount, wallet.currency)}
      </span>
      {/* Always visible on touch screens; on pointer devices it appears with the row */}
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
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
  const rows = (items: TransactionWithCategory[]) => (
    <ul className="divide-y divide-border/60">
      {items.map((transaction) => (
        <Row key={transaction.id} transaction={transaction} showDate={!groupByDay} onDelete={(id) => void remove(id)} isDeleting={isDeleting} />
      ))}
    </ul>
  )

  if (!groupByDay) return rows(transactions)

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
    </div>
  )
}
