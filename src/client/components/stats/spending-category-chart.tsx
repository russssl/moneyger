import { Pie, PieChart, Cell } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/client/components/ui/chart"
import { Skeleton } from "@/client/components/ui/skeleton"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { useFetch } from "@/client/hooks/use-api"
import { useTranslation } from "react-i18next"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/client/components/ui/tooltip"
import { CircleHelp } from "lucide-react"
import { useState } from "react"

function CardHelp({ text }: { text: string }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="Info" className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:bg-muted hover:text-foreground dark:bg-muted/40 dark:border-muted-foreground/20 transition-colors shrink-0 shadow-sm">
            <CircleHelp className="h-3 w-3" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[300px] whitespace-normal text-xs leading-relaxed bg-popover text-popover-foreground border shadow-md">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

type SpendingPoint = { category: string | null; totalSpent: number }

const PALETTE = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(25 95% 53%)",
  "hsl(173 58% 39%)",
  "hsl(199 89% 48%)",
  "hsl(43 96% 56%)",
  "hsl(262 83% 58%)",
  "hsl(346 77% 49%)",
  "hsl(142 71% 45%)",
]

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash)
  return Math.abs(hash)
}

function getCategoryColor(name: string): string {
  return PALETTE[hashString(name) % PALETTE.length]!
}

export default function SpendingCategoryChart({
  className,
  startDate,
  endDate,
  walletId,
}: {
  className?: string
  startDate?: Date | null
  endDate?: Date | null
  walletId?: string | null
}) {
  const { t } = useTranslation("finances")
  const query: Record<string, string> = {}
  if (startDate) query.startDate = startDate.toISOString()
  if (endDate) query.endDate = endDate.toISOString()
  if (walletId) query.walletId = walletId

  const { data, isLoading, error } = useFetch<SpendingPoint[]>("/api/stats/spendings", {
    queryKey: ["stats", "spendings", startDate?.toISOString() ?? "all", endDate?.toISOString() ?? "all", walletId ?? "all"],
    query,
  })

  const { data: userData } = useFetch<{ currency?: string }>("/api/user/me", { queryKey: ["user", "me"] })
  const displayCurrency = userData?.currency ?? "USD"

  const chartData =
    data?.
      filter((d) => d.totalSpent > 0)
      .map((d) => {
        const name = d.category ?? t("uncategorized")
        return { name, value: Number(d.totalSpent), fill: getCategoryColor(name) }
      })
      .sort((a, b) => b.value - a.value) ?? []

  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const toggle = (name: string) =>
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })

  const visibleData = chartData.filter((c) => !hidden.has(c.name))
  const total = chartData.reduce((acc, c) => acc + c.value, 0)
  const visibleTotal = visibleData.reduce((acc, c) => acc + c.value, 0)

  const chartConfig = chartData.reduce((acc, cur) => {
    acc[cur.name] = { label: cur.name, color: cur.fill }
    return acc
  }, {} as ChartConfig)

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("spending_by_category")} <CardHelp text={t("stats.help.spending_by_category")} /></CardTitle>
          <CardDescription>{t("spending_by_category_description")}</CardDescription>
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
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("spending_by_category")} <CardHelp text={t("stats.help.spending_by_category")} /></CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={error} />
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("spending_by_category")} <CardHelp text={t("stats.help.spending_by_category")} /></CardTitle>
        <CardDescription>
          {t("spending_by_category_description")} • {chartData.length} {t("categories").toLowerCase()} •{" "}
          {new Intl.NumberFormat(undefined, { style: "currency", currency: displayCurrency }).format(total)}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p>
        ) : visibleData.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 gap-3">
            <p className="text-sm text-muted-foreground">All categories hidden</p>
            <button onClick={() => setHidden(new Set())} className="text-xs underline underline-offset-4 text-primary">
              Show all
            </button>
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="mx-auto h-[220px] w-full [&_.recharts-wrapper]:!h-[220px]">
            <PieChart margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
              <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
              <Pie
                data={visibleData}
                dataKey="value"
                nameKey="name"
                innerRadius={52}
                outerRadius={82}
                paddingAngle={visibleData.length === 1 ? 0 : 2}
                strokeWidth={0}
                isAnimationActive={false}
              >
                {visibleData.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} stroke="var(--background)" strokeWidth={1} />
                ))}
              </Pie>
            </PieChart>
          </ChartContainer>
        )}
        {chartData.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            {chartData.slice(0, 6).map((c) => {
              const isHidden = hidden.has(c.name)
              return (
                <button
                  key={c.name}
                  onClick={() => toggle(c.name)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left transition hover:bg-muted/50 ${isHidden ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`h-2 w-2 rounded-full shrink-0 ${isHidden ? "opacity-30" : ""}`} style={{ background: c.fill }} />
                    <span className={`truncate ${isHidden ? "line-through text-muted-foreground" : ""}`}>{c.name}</span>
                  </div>
                  <span className={`font-mono font-medium shrink-0 ${isHidden ? "line-through text-muted-foreground" : ""}`}>
                    {new Intl.NumberFormat(undefined, { style: "currency", currency: displayCurrency, maximumFractionDigits: 0 }).format(c.value)}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        {hidden.size > 0 && chartData.length > 0 && (
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              {hidden.size} hidden • {new Intl.NumberFormat(undefined, { style: "currency", currency: displayCurrency }).format(visibleTotal)} /{" "}
              {new Intl.NumberFormat(undefined, { style: "currency", currency: displayCurrency }).format(total)}
            </span>
            <button onClick={() => setHidden(new Set())} className="underline underline-offset-4 hover:text-foreground">
              Show all
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
