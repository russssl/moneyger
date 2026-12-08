import { useCallback, useMemo } from "react"
import { useFetch } from "@/client/hooks/use-api"
import { type Wallet } from "@/server/db/wallet"
import { WALLET_COLORS } from "@/walletColors"

/** A wallet's color: the one it was given, otherwise one by the order wallets were created. */
export function useWalletColors() {
  const { data } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })
  const colors = useMemo(() => {
    const byAge = [...(data ?? [])].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || a.name.localeCompare(b.name))
    return new Map(byAge.map((wallet, i) => [wallet.id, wallet.color ?? WALLET_COLORS[i % WALLET_COLORS.length]!]))
  }, [data])

  // A wallet that has since been deleted gets a neutral color
  return useCallback((walletId: string) => colors.get(walletId) ?? "hsl(var(--border))", [colors])
}
