import { type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { cn, formatMoney } from "@/client/lib/utils"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"

/** Where the money sits: each wallet's share of the total, in its color. */
export default function BalanceBar({ className = "h-3", fallback = null, showOverdrawn = false }: { className?: string; fallback?: ReactNode; showOverdrawn?: boolean }) {
  const { t } = useTranslation("finances")
  const color = useWalletColors()
  const { data } = useFetch<{ wallets: { id: string; name: string; currency: string; balance: number; convertedBalance: number }[] }>("/api/stats/wallets", {
    queryKey: ["stats", "wallets-overview"],
  })
  // Overdrawn wallets hold nothing, so they have no segment
  const held = (data?.wallets ?? []).filter((w) => w.convertedBalance > 0).sort((a, b) => b.convertedBalance - a.convertedBalance)
  const total = held.reduce((sum, w) => sum + w.convertedBalance, 0)
  // Below zero they have no segment, so they are named next to the bar
  const overdrawn = showOverdrawn ? (data?.wallets ?? []).filter((w) => w.balance < 0) : []
  const note = overdrawn.length > 0 && (
    <p className="text-xs text-negative">
      {t("overdrawn")}: {overdrawn.map((w) => `${w.name} ${formatMoney(w.balance, w.currency)}`).join(", ")}
    </p>
  )
  if (!total) return note || fallback

  const label = (w: (typeof held)[number]) => `${w.name} ${Math.round((w.convertedBalance / total) * 100)}%`

  const bar = (
    <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-sm", className)} role="img" aria-label={held.map(label).join(", ")}>
      {held.map((wallet) => (
        <span key={wallet.id} title={label(wallet)} className="min-w-1" style={{ flexGrow: wallet.convertedBalance, backgroundColor: color(wallet.id) }} />
      ))}
    </div>
  )
  return note ? <div className="space-y-1.5">{bar}{note}</div> : bar
}
