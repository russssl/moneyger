import { type ReactNode } from "react"
import { useFetch } from "@/client/hooks/use-api"
import { cn } from "@/client/lib/utils"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"

/** Where the money sits: each wallet's share of the total, in its color. */
export default function BalanceBar({ className = "h-3", fallback = null }: { className?: string; fallback?: ReactNode }) {
  const color = useWalletColors()
  const { data } = useFetch<{ wallets: { id: string; name: string; convertedBalance: number }[] }>("/api/stats/wallets", {
    queryKey: ["stats", "wallets-overview"],
  })
  // Overdrawn wallets hold nothing, so they have no segment
  const held = (data?.wallets ?? []).filter((w) => w.convertedBalance > 0).sort((a, b) => b.convertedBalance - a.convertedBalance)
  const total = held.reduce((sum, w) => sum + w.convertedBalance, 0)
  if (!total) return fallback

  const label = (w: (typeof held)[number]) => `${w.name} ${Math.round((w.convertedBalance / total) * 100)}%`

  return (
    <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-sm", className)} role="img" aria-label={held.map(label).join(", ")}>
      {held.map((wallet) => (
        <span key={wallet.id} title={label(wallet)} className="min-w-1" style={{ flexGrow: wallet.convertedBalance, backgroundColor: color(wallet.id) }} />
      ))}
    </div>
  )
}
