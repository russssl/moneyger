import { useTranslation } from "react-i18next"
import { formatMoney } from "@/client/lib/utils"
import { Layer, Rectangle, ResponsiveContainer, Sankey, Tooltip } from "recharts"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { Skeleton } from "@/client/components/ui/skeleton"
import { useFetch } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { OTHER, seriesColor } from "./colors"

type Flows = {
  currency: string
  wallets: { id: string; name: string }[]
  flows: { walletId: string; type: "income" | "expense"; category: string; amount: number }[]
}

type Node = { name: string; walletId?: string; side: "in" | "wallet" | "out"; color?: string }

const TOP = 7

/** Money in (left), the wallets it passes through, and where it goes (right). Balances out to the cent. */
function buildGraph(data: Flows, labels: { other: string; kept: string; fromBalance: string }) {
  const nodes: Node[] = []
  const index = new Map<string, number>()
  const node = (key: string, value: Node) => {
    if (!index.has(key)) index.set(key, nodes.push(value) - 1)
    return index.get(key)!
  }
  // Only the largest categories get their own node
  const largest = (type: "income" | "expense") => {
    const totals = new Map<string, number>()
    for (const f of data.flows) if (f.type === type) totals.set(f.category, (totals.get(f.category) ?? 0) + f.amount)
    return new Set([...totals].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([name]) => name))
  }
  const named = { income: largest("income"), expense: largest("expense") }
  // The same colours by size as the category ring
  const rank = new Map([...named.expense].map((name, i) => [name, seriesColor(i)]))
  const kinds = { kept: "hsl(var(--positive))", balance: "hsl(var(--negative))", income: "hsl(var(--positive))" }

  const links = new Map<string, { source: number; target: number; value: number; walletId: string }>()
  const link = (source: number, target: number, value: number, walletId: string) => {
    const key = `${source}-${target}`
    const existing = links.get(key)
    if (existing) existing.value += value
    else links.set(key, { source, target, value, walletId })
  }

  for (const wallet of data.wallets) {
    const own = data.flows.filter((f) => f.walletId === wallet.id)
    if (!own.length) continue
    const middle = node(`w:${wallet.id}`, { name: wallet.name, walletId: wallet.id, side: "wallet" })
    let balance = 0
    for (const flow of own) {
      const name = named[flow.type].has(flow.category) ? flow.category : labels.other
      if (flow.type === "income") link(node(`i:${name}`, { name, side: "in", color: kinds.income }), middle, flow.amount, wallet.id)
      else link(middle, node(`e:${name}`, { name, side: "out", color: rank.get(name) ?? OTHER }), flow.amount, wallet.id)
      balance += flow.type === "income" ? flow.amount : -flow.amount
    }
    if (balance > 0.005) link(middle, node("kept", { name: labels.kept, side: "out", color: kinds.kept }), balance, wallet.id)
    if (balance < -0.005) link(node("balance", { name: labels.fromBalance, side: "in", color: kinds.balance }), middle, -balance, wallet.id)
  }
  return { nodes, links: [...links.values()] }
}

export default function FlowChart({ className, from, to, walletId }: { className?: string; from?: Date; to?: Date; walletId?: string }) {
  const { t } = useTranslation("finances")
  const color = useWalletColors()
  const query = { from: from?.toISOString(), to: to?.toISOString(), walletId }
  const { data, isLoading, error } = useFetch<Flows>("/api/stats/flows", {
    queryKey: ["stats", "flows", query.from ?? "default", query.to ?? "default", walletId ?? "all"],
    query,
  })

  const graph = data && buildGraph(data, { other: t("flow.other"), kept: t("flow.kept"), fromBalance: t("flow.from_balance") })
  const money = (value: number) =>
    formatMoney(value, data?.currency ?? "USD", { digits: 0 })
  const height = Math.max(300, (graph?.nodes.filter((n) => n.side === "out").length ?? 0) * 44)

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-base">{t(from ? "flow.title" : "flow.title_recent")}</CardTitle>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorAlert error={error} />
        ) : isLoading ? (
          <Skeleton className="h-72 w-full" />
        ) : !graph?.links.length ? (
          <p className="py-10 text-sm text-muted-foreground">{t("no_data_yet")}</p>
        ) : (
          // Too many labels for a phone's width, so it scrolls there
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <ResponsiveContainer width="100%" height={height}>
                <Sankey
                  data={graph}
                  nodePadding={22}
                  nodeWidth={8}
                  margin={{ left: 120, right: 130, top: 8, bottom: 28 }}
                  link={(props: any) => (
                    <path
                      d={`M${props.sourceX},${props.sourceY}C${props.sourceControlX},${props.sourceY} ${props.targetControlX},${props.targetY} ${props.targetX},${props.targetY}`}
                      fill="none"
                      stroke={color((props.payload as { walletId: string }).walletId)}
                      strokeWidth={Math.max(1, Number(props.linkWidth))}
                      strokeOpacity={0.5}
                    />
                  )}
                  node={(props: any) => {
                    const item = props.payload as Node & { value: number }
                    const left = item.side === "in"
                    return (
                      <Layer>
                        <Rectangle x={props.x} y={props.y} width={props.width} height={props.height} fill={item.walletId ? color(item.walletId) : item.color ?? "hsl(var(--foreground))"} />
                        <text x={left ? props.x - 8 : props.x + props.width + 8} y={props.y + props.height / 2} textAnchor={left ? "end" : "start"} fontSize={12} fill="hsl(var(--foreground))">
                          <tspan x={left ? props.x - 8 : props.x + props.width + 8} dy="-0.2em">{item.name}</tspan>
                          <tspan x={left ? props.x - 8 : props.x + props.width + 8} dy="1.2em" className="font-mono" fill="hsl(var(--muted-foreground))">{money(item.value)}</tspan>
                        </text>
                      </Layer>
                    )
                  }}
                >
                  <Tooltip formatter={(value) => money(Number(value))} />
                </Sankey>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
