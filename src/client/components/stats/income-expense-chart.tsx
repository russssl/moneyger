import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/client/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/client/components/ui/chart";
import { Skeleton } from "@/client/components/ui/skeleton";
import { ErrorAlert } from "@/client/components/common/error-alert";
import { useFetch } from "@/client/hooks/use-api";
import { useTranslation } from "react-i18next";
import { DateTime } from "luxon";
import { cn, calendarDate } from "@/client/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/client/components/ui/tooltip";
import { CircleHelp } from "lucide-react";

function CardHelp({ text }: { text: string }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Info"
            className="ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground dark:border-muted-foreground/20 dark:bg-muted/40"
          >
            <CircleHelp className="h-3 w-3" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="max-w-[300px] whitespace-normal border bg-popover text-xs leading-relaxed text-popover-foreground shadow-md"
        >
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

type PeriodSeriesPoint = {
  periodStart: string;
  periodEnd: string;
  income: number;
  expense: number;
  adjustment: number;
  net: number;
  count: number;
  incomeConverted?: number;
  expenseConverted?: number;
  netConverted?: number;
};

export default function IncomeExpenseChart({
  className,
  period = "month",
  walletId,
  from: fromProp,
  to: toProp,
}: {
  className?: string;
  period?: "day" | "week" | "month";
  walletId?: string;
  from?: Date;
  to?: Date;
}) {
  const { t } = useTranslation("finances");
  const now = DateTime.now();
  const from = fromProp ?? now.minus({ months: 6 }).startOf("month").toJSDate();
  const to = toProp ?? now.endOf("month").toJSDate();

  const query: Record<string, string> = {
    period,
    from: from.toISOString(),
    to: to.toISOString(),
  };
  if (walletId) query.walletId = walletId;

  const { data, isLoading, error } = useFetch<PeriodSeriesPoint[]>(
    "/api/digests/series",
    {
      queryKey: [
        "digests",
        "series",
        period,
        walletId ?? "all",
        from.toISOString(),
        to.toISOString(),
      ],
      query,
    },
  );

  const { data: userData } = useFetch<{ currency?: string }>("/api/user/me", {
    queryKey: ["user", "me"],
  });
  const displayCurrency = userData?.currency ?? "USD";

  const chartConfig = {
    income: { label: t("income"), color: "hsl(var(--chart-2))" },
    expense: { label: t("expense"), color: "hsl(var(--chart-5))" },
  } satisfies ChartConfig;

  const byPeriod = useMemo(() => {
    const map = new Map<string, PeriodSeriesPoint>();
    data?.forEach((p) => {
      const dt = DateTime.fromJSDate(calendarDate(p.periodStart));
      const key =
        period === "day"
          ? dt.toFormat("yyyy-MM-dd")
          : period === "week"
            ? dt.startOf("week").toFormat("yyyy-MM-dd")
            : dt.toFormat("yyyy-MM");
      map.set(key, p);
    });
    return map;
  }, [data, period]);

  const chartData = useMemo(() => {
    // Cap displayed points so long daily/weekly ranges don't overcrowd the chart.
    // We keep the MOST RECENT points (slice from the end), matching TrendsTab behavior,
    // instead of the previous bug that truncated to the first 12 (stale) periods.
    const maxPoints = 120;
    let cursor =
      period === "day"
        ? DateTime.fromJSDate(from).startOf("day")
        : period === "week"
          ? DateTime.fromJSDate(from).startOf("week")
          : DateTime.fromJSDate(from).startOf("month");
    const end =
      period === "day"
        ? DateTime.fromJSDate(to).startOf("day")
        : period === "week"
          ? DateTime.fromJSDate(to).startOf("week")
          : DateTime.fromJSDate(to).startOf("month");
    const points: { label: string; income: number; expense: number }[] = [];
    // Guard against unbounded loops if from/to are misordered.
    let guard = 0;
    while (cursor <= end && guard < 10000) {
      const key =
        period === "day"
          ? cursor.toFormat("yyyy-MM-dd")
          : period === "week"
            ? cursor.toFormat("yyyy-MM-dd")
            : cursor.toFormat("yyyy-MM");
      const p = byPeriod.get(key);
      const label =
        period === "day"
          ? cursor.toFormat("MMM dd")
          : period === "week"
            ? `W${cursor.weekNumber}`
            : cursor.toFormat("MMM");
      points.push({
        label,
        income: p ? (p.incomeConverted ?? p.income) : 0,
        expense: p ? (p.expenseConverted ?? p.expense) : 0,
      });
      if (period === "day") cursor = cursor.plus({ days: 1 });
      else if (period === "week") cursor = cursor.plus({ weeks: 1 });
      else cursor = cursor.plus({ months: 1 });
      guard++;
    }
    if (points.length > maxPoints) return points.slice(-maxPoints);
    return points;
  }, [byPeriod, from, to, period]);

  const totalIncome = chartData.reduce((acc, c) => acc + c.income, 0);
  const totalExpense = chartData.reduce((acc, c) => acc + c.expense, 0);

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            {t("income_vs_expense")}{" "}
            <CardHelp text={t("stats.help.income_vs_expense")} />
          </CardTitle>
          <CardDescription>
            {t("income_vs_expense_description")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            {t("income_vs_expense")}{" "}
            <CardHelp text={t("stats.help.income_vs_expense")} />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={error} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn("flex h-full flex-col", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg font-semibold">
          {t("income_vs_expense")}{" "}
          <CardHelp text={t("stats.help.income_vs_expense")} />
        </CardTitle>
        <CardDescription>
          {t("income_vs_expense_description")} • {displayCurrency} •{" "}
          <span className="font-medium text-emerald-600">
            +
            {new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: displayCurrency,
            }).format(totalIncome)}
          </span>{" "}
          /{" "}
          <span className="font-medium text-red-500">
            -
            {new Intl.NumberFormat(undefined, {
              style: "currency",
              currency: displayCurrency,
            }).format(totalExpense)}
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("no_data_yet")}</p>
        ) : (
          <ChartContainer config={chartConfig} className="h-64 w-full flex-1">
            <BarChart
              accessibilityLayer
              data={chartData}
              margin={{ left: 12, right: 12, top: 8 }}
              barCategoryGap="20%"
              barGap={4}
              maxBarSize={32}
            >
              <CartesianGrid
                vertical={false}
                strokeDasharray="3 3"
                opacity={0.3}
              />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                fontSize={11}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                fontSize={11}
                tickFormatter={(v) =>
                  new Intl.NumberFormat(undefined, {
                    notation: "compact",
                  }).format(v as number)
                }
              />
              <ChartTooltip
                cursor={false}
                content={<ChartTooltipContent indicator="dashed" />}
              />
              <Bar
                dataKey="income"
                fill="var(--color-income)"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
              <Bar
                dataKey="expense"
                fill="var(--color-expense)"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
