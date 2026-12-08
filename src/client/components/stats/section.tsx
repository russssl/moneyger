import { type ReactNode } from "react"
import { useFetch } from "@/client/hooks/use-api"

export type Range = { from: Date; to: Date; walletId?: string }

/** A part of the statistics page: a heavy rule, a title, the content. */
export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t-2 border-foreground/80 pt-3">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export const formatMoney = (value: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value)

export function useStats<T>(path: string, { from, to, walletId }: Range, extra: Record<string, string> = {}) {
  const query = { from: from.toISOString(), to: to.toISOString(), walletId, ...extra }
  return useFetch<T>(`/api/stats/${path}`, { queryKey: ["stats", path, query.from, query.to, walletId ?? "all"], query })
}
