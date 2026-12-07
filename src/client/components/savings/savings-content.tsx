import { Link } from "@tanstack/react-router"
import { ArrowRight, PiggyBank } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { NoItems } from "@/client/components/common/no-items"
import { Button } from "@/client/components/ui/button"
import { Skeleton } from "@/client/components/ui/skeleton"
import EditWalletModal from "@/client/components/wallets/edit-wallet-modal"
import { useFetch } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { type Wallet } from "@/server/db/wallet"

type Savings = { wallets: Wallet[]; totalBalance: number; amountLeftToGoal: number; userMainCurrency: string | null }

const money = (value: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value)

const percent = (part: number, whole: number) => Math.round(Math.max(0, Math.min(1, part / whole)) * 100)

/** One bar for all goals together: each wallet's share of the combined target, in its color. */
function Total({ data }: { data: Savings }) {
  const { t } = useTranslation("finances")
  const color = useWalletColors()
  const currency = data.userMainCurrency ?? "USD"
  const goal = data.totalBalance + data.amountLeftToGoal
  const { data: overview } = useFetch<{ wallets: { id: string; convertedBalance: number }[] }>("/api/stats/wallets", {
    queryKey: ["stats", "wallets-overview"],
  })
  const saved = new Map(overview?.wallets.map((w) => [w.id, w.convertedBalance]))

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <p className="font-mono text-4xl font-medium tracking-tight">{money(data.totalBalance, currency)}</p>
        <p className="text-sm text-muted-foreground">
          {data.amountLeftToGoal > 0
            ? t("savings_of_goal", { goal: money(goal, currency), left: money(data.amountLeftToGoal, currency) })
            : t("all_goals_reached")}
        </p>
      </div>
      {goal > 0 && (
        <div className="flex h-3 w-full gap-px overflow-hidden bg-muted" role="img" aria-label={`${percent(data.totalBalance, goal)}% ${t("complete")}`}>
          {data.wallets.map((wallet) => (
            <span key={wallet.id} title={wallet.name} style={{ width: `${percent(saved.get(wallet.id) ?? 0, goal)}%`, backgroundColor: color(wallet.id) }} />
          ))}
        </div>
      )}
    </section>
  )
}

function Row({ wallet, onEdit }: { wallet: Wallet; onEdit: () => void }) {
  const { t } = useTranslation("finances")
  const color = useWalletColors()
  const balance = Number(wallet.balance)
  const goal = Number(wallet.savingAccountGoal ?? 0)

  return (
    <li className="flex items-center gap-4 border-b py-4">
      <span aria-hidden className="w-1 self-stretch" style={{ backgroundColor: color(wallet.id) }} />
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 space-y-2 text-left">
        <span className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="truncate font-medium">{wallet.name}</span>
          <span className="font-mono">
            {money(balance, wallet.currency)}
            {goal > 0 && <span className="text-muted-foreground"> / {money(goal, wallet.currency)}</span>}
          </span>
        </span>
        {goal > 0 ? (
          <>
            <span className="block h-1.5 w-full bg-muted">
              <span className="block h-full" style={{ width: `${percent(balance, goal)}%`, backgroundColor: color(wallet.id) }} />
            </span>
            <span className="flex justify-between text-xs text-muted-foreground">
              <span>{percent(balance, goal)}% {t("complete")}</span>
              <span>{balance >= goal ? t("goal_reached") : `${money(goal - balance, wallet.currency)} ${t("to_go")}`}</span>
            </span>
          </>
        ) : (
          <span className="block text-xs text-muted-foreground">{t("no_goal")}</span>
        )}
      </button>
      <Button asChild variant="ghost" size="icon" className="shrink-0 text-muted-foreground">
        <Link to="/transactions" search={{ walletId: wallet.id }} aria-label={t("show_details")}><ArrowRight className="h-4 w-4" /></Link>
      </Button>
    </li>
  )
}

export default function SavingsPageContent() {
  const { t } = useTranslation("finances")
  const { data, isLoading, error, refetch } = useFetch<Savings>("/api/savings")
  const [editing, setEditing] = useState<string>()

  if (error) return <ErrorAlert error={error} />
  if (isLoading || !data) return <Skeleton className="h-48 w-full" />
  if (!data.wallets.length) {
    return <NoItems icon={PiggyBank} title={t("no_savings_accounts")} description={t("no_savings_accounts_desc")} />
  }

  return (
    <>
      {/* With one wallet the total would only repeat its row */}
      {data.wallets.length > 1 && <Total data={data} />}
      <ul className="border-t-2 border-foreground/80">
        {data.wallets.map((wallet) => <Row key={wallet.id} wallet={wallet} onEdit={() => setEditing(wallet.id)} />)}
      </ul>
      <EditWalletModal
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        onSave={() => void refetch()}
        id={editing}
        onDelete={() => window.location.reload()}
      />
    </>
  )
}
