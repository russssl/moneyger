import { Area, AreaChart, CartesianGrid, XAxis } from "recharts"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { type Wallet } from "@/server/db/wallet"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/client/components/ui/chart"
import { Skeleton } from "@/client/components/ui/skeleton"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { useFetch } from "@/client/hooks/use-api"
import { StatCard, StatCardLabel, StatCardValue, StatCardDelta } from "@/client/components/ui/stat-card"
import { useTranslation } from "react-i18next"
import { cn, calendarDate } from "@/client/lib/utils"


type NetWorthPoint = {
  month: string
  netWorth: number
  wallets: Record<string, number>
}

export default function NetWorthChart({ className }: { className?: string | undefined }) {
  const { t } = useTranslation("finances")
  const chartConfig = {
    netWorth: {
      label: t("net_worth_over_time") + ":",
      color: "hsl(var(--chart-1))",
    },
  } satisfies ChartConfig

  const { data, isLoading, error } = useFetch<NetWorthPoint[]>("/api/stats/net-worth", {
    queryKey: ["stats", "net-worth"],
  })
  const { data: userData } = useFetch<{ currency?: string }>("/api/user/me", {
    queryKey: ["user", "me"],
  })
  const displayCurrency = userData?.currency ?? "USD"
  const color = useWalletColors()
  const { data: walletList } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("net_worth_over_time")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("net_worth_over_time")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={error} />
        </CardContent>
      </Card>
    )
  }

  const chartData =
    data?.map((point) => {
      const d = calendarDate(point.month)
      const label = Number.isNaN(d.getTime())
        ? point.month
        : `${d.toLocaleString(undefined, { month: "short" })} ${d.getFullYear()}`
      return { ...point, label }
    }) ?? []

  const latest = chartData[chartData.length - 1]
  const previous = chartData[chartData.length - 2]
  const delta =
    latest && previous ? latest.netWorth - previous.netWorth : undefined
  const trend: "up" | "down" | "flat" | undefined =
    delta === undefined ? undefined : delta > 0 ? "up" : delta < 0 ? "down" : "flat"

  return (
    <Card className={cn("h-full flex flex-col", className)}>
      <CardHeader>
        <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("net_worth_over_time")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6 flex-1 flex flex-col">
        {chartData.length > 0 && latest && (
          <StatCard className="border-0 p-0 shadow-none gap-1.5">
            <StatCardLabel>{t("current_net_worth")}</StatCardLabel>
            <div className="flex items-baseline gap-3">
              <StatCardValue className="text-2xl">
                {new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: displayCurrency,
                }).format(latest.netWorth)}
              </StatCardValue>
              {trend && delta !== undefined && (
                <StatCardDelta trend={trend}>
                  {delta > 0 ? "+" : ""}
                  {new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: displayCurrency,
                    maximumFractionDigits: 0,
                  }).format(delta)}{" "}
                  {t("vs_last_month")}
                </StatCardDelta>
              )}
            </div>
          </StatCard>
        )}
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p>
        ) : (
          <ChartContainer config={chartConfig} className="h-64 w-full flex-1">
            <AreaChart accessibilityLayer data={chartData} margin={{ left: 12, right: 12 }} stackOffset="sign">
              <CartesianGrid vertical={false} opacity={0.3} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
              {walletList?.map((wallet) => (
                <Area key={wallet.id} name={wallet.name} dataKey={(point: NetWorthPoint) => point.wallets[wallet.id] ?? 0} stackId="wallets" type="monotone" stroke={color(wallet.id)} fill={color(wallet.id)} fillOpacity={0.75} />
              ))}
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
