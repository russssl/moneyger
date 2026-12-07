import { calendarDate } from "@/client/lib/utils"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/client/components/ui/chart"
import { Skeleton } from "@/client/components/ui/skeleton"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { useFetch } from "@/client/hooks/use-api"
import { useTranslation } from "react-i18next"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/client/components/ui/tooltip"
import { CircleHelp } from "lucide-react"
import { DateTime } from "luxon"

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

type PeriodSeriesPoint = {
  periodStart: string
  income: number
  expense: number
  net: number
  incomeConverted?: number
  expenseConverted?: number
  netConverted?: number
}

export default function CashflowChart({
  className,
  period = "month",
  walletId,
  from,
  to,
}: {
  className?: string
  period?: "day" | "week" | "month"
  walletId?: string | null
  from?: Date
  to?: Date
}) {
  const { t } = useTranslation("finances")
  const defaultFrom = DateTime.now().minus({ months: 6 }).startOf("month").toJSDate()
  const defaultTo = DateTime.now().endOf("month").toJSDate()
  const f = from ?? defaultFrom
  const tt = to ?? defaultTo

  const query: Record<string, string> = {
    period,
    from: f.toISOString(),
    to: tt.toISOString(),
  }
  if (walletId) query.walletId = walletId

  const { data, isLoading, error } = useFetch<PeriodSeriesPoint[]>("/api/digests/series", {
    queryKey: ["digests", "series", period, walletId ?? "all", f.toISOString(), tt.toISOString()],
    query,
  })

  const { data: userData } = useFetch<{ currency?: string }>("/api/user/me", { queryKey: ["user", "me"] })
  const displayCurrency = userData?.currency ?? "USD"

  const chartConfig = {
    net: { label: t("net_cashflow"), color: "hsl(var(--chart-1))" },
    income: { label: t("income"), color: "hsl(var(--chart-2))" },
    expense: { label: t("expense"), color: "hsl(var(--chart-5))" },
  } satisfies ChartConfig

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("cashflow")} <CardHelp text={t("stats.help.cashflow")} /></CardTitle>
          <CardDescription>{t("cashflow_description")}</CardDescription>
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
          <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("cashflow")} <CardHelp text={t("stats.help.cashflow")} /></CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={error} />
        </CardContent>
      </Card>
    )
  }

  const chartData =
    data?.map((p) => {
      const d = calendarDate(p.periodStart)
      const label = period === "day" ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : period === "week" ? `W${DateTime.fromJSDate(d).weekNumber}` : d.toLocaleString(undefined, { month: "short" })
      return {
        label,
        net: p.netConverted ?? p.net,
        income: p.incomeConverted ?? p.income,
        expense: -(p.expenseConverted ?? p.expense),
      }
    }) ?? []

  const totalNet = chartData.reduce((acc, c) => acc + c.net, 0)

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-lg font-semibold flex items-center gap-2">{t("cashflow")} <CardHelp text={t("stats.help.cashflow")} /></CardTitle>
        <CardDescription>
          {t("cashflow_description")} • {period} •{" "}
          <span className={totalNet >= 0 ? "text-emerald-600 font-medium" : "text-red-500 font-medium"}>
            {new Intl.NumberFormat(undefined, { style: "currency", currency: displayCurrency }).format(totalNet)}
          </span>{" "}
          {t("total_net")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p>
        ) : (
          <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
            <AreaChart accessibilityLayer data={chartData} margin={{ left: 12, right: 12 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
              <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
              <Area dataKey="net" type="monotone" fill="var(--color-net)" fillOpacity={0.2} stroke="var(--color-net)" strokeWidth={2} />
              <Area dataKey="income" type="monotone" fill="var(--color-income)" fillOpacity={0.1} stroke="var(--color-income)" strokeWidth={1.5} />
              <Area dataKey="expense" type="monotone" fill="var(--color-expense)" fillOpacity={0.1} stroke="var(--color-expense)" strokeWidth={1.5} />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
