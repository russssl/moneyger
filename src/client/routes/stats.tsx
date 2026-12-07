/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-explicit-any */
import { createFileRoute, Navigate } from "@tanstack/react-router"
import { useAuth } from "@/client/hooks/use-auth"
import { AppLayout } from "@/client/components/app-layout"
import PagesHeader from "@/client/components/layout/pages-header"
import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { useState, useMemo } from "react"
import { DateTime } from "luxon"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/client/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { Button } from "@/client/components/ui/button"
import { Badge } from "@/client/components/ui/badge"
import { Separator } from "@/client/components/ui/separator"
import { Progress } from "@/client/components/ui/progress"
import { Skeleton } from "@/client/components/ui/skeleton"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/client/components/ui/chart"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/client/components/ui/tooltip"
import {
  SlidersHorizontal, Wallet as WalletIcon, Calendar, X, RotateCcw, TrendingUp, TrendingDown, PiggyBank, Target, Activity, Clock, Shield, Wallet2, Tag, BarChart3, Coins, LayoutDashboard, ArrowLeftRight, Receipt, HandCoins, Layers, Brain, Sparkles, Flame, Timer, Scale, Zap, Hourglass, CalendarDays, HeartPulse
, CircleHelp } from "lucide-react"
import { DateRangePicker } from "@/client/components/ui/date-range-picker"
import NetWorthChart from "@/client/components/stats/net-worth-chart"
import IncomeExpenseChart from "@/client/components/stats/income-expense-chart"
import SpendingCategoryChart from "@/client/components/stats/spending-category-chart"
import CashflowChart from "@/client/components/stats/cashflow-chart"
import type { Wallet } from "@/server/db/wallet"
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis, Line, LineChart, Pie, PieChart, Cell, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from "recharts"


function CardHelp({ text }: { text: string }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Info"
            className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:bg-muted hover:text-foreground dark:bg-muted/40 dark:border-muted-foreground/20 transition-colors shrink-0 shadow-sm"
          >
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

export const Route = createFileRoute("/stats")({
  component: StatsPage,
})

type TabValue = "overview" | "trends" | "spending" | "income" | "wallets" | "insights"
function useTabsMeta() {
  const { t } = useTranslation("finances")
  return [
    { value: "overview" as const, label: t("stats.tabs.overview"), icon: LayoutDashboard, desc: t("stats.tabs.overview_desc") },
    { value: "trends" as const, label: t("stats.tabs.trends"), icon: TrendingUp, desc: t("stats.tabs.trends_desc") },
    { value: "spending" as const, label: t("stats.tabs.spending"), icon: Receipt, desc: t("stats.tabs.spending_desc") },
    { value: "income" as const, label: t("stats.tabs.income_flow"), icon: HandCoins, desc: t("stats.tabs.income_flow_desc") },
    { value: "wallets" as const, label: t("stats.tabs.wallets"), icon: Layers, desc: t("stats.tabs.wallets_desc") },
    { value: "insights" as const, label: t("stats.tabs.insights"), icon: Brain, desc: t("stats.tabs.insights_desc") },
  ]
}

function StatsPage() {
  const { data: session, isLoading } = useAuth()
  const { t } = useTranslation("finances")
  const { t: tGeneral } = useTranslation("general")
  const { t: tBreadcrumbs } = useTranslation("breadcrumbs")

  const [period, setPeriod] = useState<"day" | "week" | "month">("month")
  const [walletId, setWalletId] = useState<string>("all")
  const [from, setFrom] = useState<string>(() => DateTime.now().minus({ months: 6 }).toFormat("yyyy-MM-dd"))
  const [to, setTo] = useState<string>(() => DateTime.now().toFormat("yyyy-MM-dd"))
  const [activeTab, setActiveTab] = useState<TabValue>("overview")

  const TAB_META = useTabsMeta()
  const { data: wallets } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })

  const rawFromDate = useMemo(() => (from ? DateTime.fromISO(from).toJSDate() : null), [from])
  const rawToDate = useMemo(() => (to ? DateTime.fromISO(to).toJSDate() : null), [to])
  const pickerValue = useMemo(() => (rawFromDate && rawToDate ? { from: rawFromDate, to: rawToDate } : undefined), [rawFromDate, rawToDate])

  const fromDate = useMemo(() => {
    if (!from) return null
    const dt = DateTime.fromISO(from)
    if (period === "day") return dt.startOf("day").toJSDate()
    if (period === "week") return dt.startOf("week").toJSDate()
    return dt.startOf("month").toJSDate()
  }, [from, period])
  const toDate = useMemo(() => {
    if (!to) return null
    const dt = DateTime.fromISO(to)
    if (period === "day") return dt.endOf("day").toJSDate()
    if (period === "week") return dt.endOf("week").toJSDate()
    return dt.endOf("month").toJSDate()
  }, [to, period])
  const periodLabel = period === "day" ? t("daily") : period === "week" ? t("weekly") : t("monthly")

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  const resetFilters = () => {
    setPeriod("month")
    setWalletId("all")
    setFrom(DateTime.now().minus({ months: 6 }).toFormat("yyyy-MM-dd"))
    setTo(DateTime.now().toFormat("yyyy-MM-dd"))
  }

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <main className="max-w-[1700px] mx-auto px-3 sm:px-4 md:px-6 py-3 sm:py-6 md:py-8 pb-20 md:pb-12" aria-label={tBreadcrumbs("statistics") ?? "Statistics"}>
          <header className="mb-4 sm:mb-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-semibold tracking-tight flex items-center gap-2.5">
                  <span className="h-8 w-8 rounded-lg bg-primary text-primary-foreground grid place-items-center"><BarChart3 className="h-5 w-5" /></span>
                  {t("statistics")}
                </h1>
                <p className="text-muted-foreground text-sm sm:text-base mt-1.5">{t("statistics_description")}</p>
              </div>
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5" /> {t("stats.filters.multi_page_analytics")} • {periodLabel.toLowerCase()} • {wallets?.length ?? 0} {(wallets?.length === 1 ? tGeneral("wallet") : `${tGeneral("wallet")}s`).toLowerCase()}
              </div>
            </div>
          </header>

          <Card className="mb-4 sm:mb-6 overflow-hidden border shadow-sm sticky top-0 z-10 backdrop-blur supports-[backdrop-filter]:bg-card/95">
            <CardContent className="p-0">
              <div className="flex items-center justify-between px-3 sm:px-5 py-2.5 sm:py-3 bg-muted/30 border-b gap-2">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-primary/10 hidden sm:flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="h-4 w-4 text-primary" />
                  </div>
                  <Separator orientation="vertical" className="h-6 hidden sm:block" />
                  <div className="hidden lg:flex items-center gap-1.5">
                    <Badge variant="secondary" className="font-mono text-[11px] px-1.5 py-0 h-5">{periodLabel}</Badge>
                    {walletId !== "all" && (
                      <Badge variant="outline" className="text-xs px-1.5 py-0 h-5 gap-1">
                        <WalletIcon className="h-3 w-3" />{wallets?.find((w) => w.id === walletId)?.name ?? walletId.slice(0, 6)}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-xs font-mono px-1.5 py-0 h-5 gap-1">
                      <Calendar className="h-3 w-3" />{fromDate?.toLocaleDateString()} – {toDate?.toLocaleDateString()}
                    </Badge>
                  </div>
                  <div className="lg:hidden flex items-center gap-1.5">
                    <Badge variant="secondary" className="text-[11px] h-5">{periodLabel}</Badge>
                    <Badge variant="outline" className="text-[11px] h-5 font-mono">{fromDate?.toLocaleDateString()} – {toDate?.toLocaleDateString()}</Badge>
                  </div>
                </div>
                <Button variant="ghost" size="sm" onClick={resetFilters} className="h-7 text-xs gap-1.5 text-muted-foreground hover:text-foreground shrink-0">
                  <RotateCcw className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t("reset_filters")}</span><span className="sm:hidden">{t("reset_filters")}</span>
                </Button>
              </div>

              <div className="p-3 sm:p-4 md:p-5">
                <div className="flex flex-col lg:flex-row gap-3 sm:gap-4 lg:items-end">
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{t("period")}</p>
                    <div className="inline-flex items-center rounded-full border bg-muted/50 p-1 gap-0.5">
                      {(["day", "week", "month"] as const).map((p) => (
                        <button key={p} onClick={() => setPeriod(p)} className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${period === p ? "bg-background shadow-sm border text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                          {p === "day" ? t("daily") : p === "week" ? t("weekly") : t("monthly")}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5 min-w-[160px] flex-1 lg:max-w-[240px]">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase flex items-center gap-1"><WalletIcon className="h-3 w-3" /> {tGeneral("wallet")}</p>
                    <Select value={walletId} onValueChange={setWalletId}>
                      <SelectTrigger className="h-9 bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{tGeneral("all_wallets")}</SelectItem>
                        {wallets?.map((w) => (
                          <SelectItem key={w.id} value={w.id}>{w.name} <span className="text-muted-foreground">· {w.currency}</span></SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5 flex-1 lg:max-w-[360px]">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase flex items-center gap-1"><Calendar className="h-3 w-3" /> {t("stats.filters.date_range")}</p>
                    <DateRangePicker
                      value={pickerValue}
                      onValueChange={(range) => {
                        if (!range?.from && !range?.to) { setFrom(DateTime.now().minus({ months: 6 }).toFormat("yyyy-MM-dd")); setTo(DateTime.now().toFormat("yyyy-MM-dd")); return }
                        if (range?.from) setFrom(DateTime.fromJSDate(range.from).toFormat("yyyy-MM-dd"))
                        if (range?.to) setTo(DateTime.fromJSDate(range.to).toFormat("yyyy-MM-dd"))
                      }}
                    />
                  </div>
                </div>
                {(walletId !== "all" || period !== "month") && (
                  <div className="mt-3 sm:mt-4 flex flex-wrap items-center gap-2 pt-3 border-t">
                    <span className="text-xs text-muted-foreground mr-1">{t("stats.filters.active")}</span>
                    {period !== "month" && (
                      <Badge variant="secondary" className="gap-1.5 pr-1 font-normal">{periodLabel}<button onClick={() => setPeriod("month")} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5"><X className="h-3 w-3" /></button></Badge>
                    )}
                    {walletId !== "all" && (
                      <Badge variant="secondary" className="gap-1.5 pr-1 font-normal"><WalletIcon className="h-3 w-3" />{wallets?.find((w) => w.id === walletId)?.name}<button onClick={() => setWalletId("all")} className="ml-1 rounded-full hover:bg-foreground/10 p-0.5"><X className="h-3 w-3" /></button></Badge>
                    )}
                    <button onClick={resetFilters} className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 ml-1">{t("stats.filters.clear_all")}</button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)} className="space-y-4">
            <div className="overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 scrollbar-none">
              <TabsList className="inline-flex h-auto p-1 gap-1 bg-muted/60 rounded-xl w-max min-w-full sm:min-w-0">
                {TAB_META.map((tab) => (
                  <TabsTrigger key={tab.value} value={tab.value} className="gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 sm:py-2 data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-lg text-xs sm:text-sm whitespace-nowrap">
                    <tab.icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.label.split(" ")[0]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <p className="text-xs text-muted-foreground -mt-2 px-1 hidden sm:block">{TAB_META.find(t => t.value === activeTab)?.desc} • {fromDate?.toLocaleDateString()} → {toDate?.toLocaleDateString()} • {periodLabel.toLowerCase()}</p>

            <TabsContent value="overview" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "overview" && <OverviewTab period={period} walletId={walletId} fromDate={fromDate} toDate={toDate} wallets={wallets} />}
            </TabsContent>

            <TabsContent value="trends" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "trends" && <TrendsTab period={period} walletId={walletId} fromDate={fromDate} toDate={toDate} />}
            </TabsContent>

            <TabsContent value="spending" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "spending" && <SpendingTab period={period} walletId={walletId} fromDate={fromDate} toDate={toDate} />}
            </TabsContent>

            <TabsContent value="income" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "income" && <IncomeFlowTab period={period} walletId={walletId} fromDate={fromDate} toDate={toDate} />}
            </TabsContent>

            <TabsContent value="wallets" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "wallets" && <WalletsTab walletId={walletId} />}
            </TabsContent>

            <TabsContent value="insights" className="space-y-4 md:space-y-6 mt-4">
              {activeTab === "insights" && <InsightsTab period={period} walletId={walletId} fromDate={fromDate} toDate={toDate} />}
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </AppLayout>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Overview Tab – KPIs + 4 core charts
// ──────────────────────────────────────────────────────────────────────────────
function OverviewTab({ period, walletId, fromDate, toDate, wallets: _wallets }: { period: string; walletId: string; fromDate: Date | null; toDate: Date | null; wallets?: Wallet[] | null }) {
  const { t } = useTranslation("finances")
  const qFrom = fromDate?.toISOString() ?? "all"
  const qTo = toDate?.toISOString() ?? "all"
  const qWallet = walletId ?? "all"
  const { data: snapshot } = useFetch<any>("/api/stats/snapshot", { queryKey: ["stats", "snapshot", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString() } })
  const cur = snapshot?.currency ?? "USD"
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n)

  return (
    <div className="space-y-4 md:space-y-6">
      <section>
        <h2 className="text-xs font-semibold tracking-widest uppercase text-muted-foreground mb-3 flex items-center gap-2"><Coins className="h-4 w-4" /> {t("stats.overview.global_snapshot")} <CardHelp text={t("stats.help.global_snapshot")} /></h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-3">
          {[
            { label: t("stats.overview.net_worth"), value: snapshot ? fmt(snapshot.totalNetWorth) : "—", sub: t("stats.overview.savings_rate_sub", { rate: snapshot?.savingsRate ?? 0 }), icon: Wallet2, accent: "text-primary" },
            { label: t("stats.overview.total_income"), value: snapshot ? fmt(snapshot.totalIncome) : "—", sub: t("stats.overview.selected_period"), icon: TrendingUp, accent: "text-emerald-600" },
            { label: t("stats.overview.total_expenses"), value: snapshot ? fmt(snapshot.totalExpense) : "—", sub: t("stats.overview.selected_period"), icon: TrendingDown, accent: "text-red-500" },
            { label: t("stats.overview.net_flow"), value: snapshot ? fmt(snapshot.netFlow) : "—", sub: snapshot ? (snapshot.netFlow >= 0 ? t("stats.overview.positive") : t("stats.overview.negative")) : "", icon: Activity, accent: snapshot?.netFlow >= 0 ? "text-emerald-600" : "text-red-500" },
            { label: t("stats.overview.savings_rate"), value: snapshot ? `${snapshot.savingsRate}%` : "—", sub: t("stats.overview.net_income_ratio"), icon: PiggyBank, accent: "text-violet-600" },
          ].map((s) => (
            <Card key={s.label} className="overflow-hidden hover:shadow-md transition-shadow">
              <CardContent className="p-3 sm:p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{s.label}</p>
                  <div className={`h-7 w-7 rounded-md bg-muted flex items-center justify-center ${s.accent}`}><s.icon className="h-3.5 w-3.5" /></div>
                </div>
                <p className="text-base sm:text-lg font-semibold tracking-tight">{s.value}</p>
                <p className="text-xs text-muted-foreground truncate">{s.sub}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6">
        <div className="lg:col-span-6"><NetWorthChart /></div>
        <div className="lg:col-span-6"><IncomeExpenseChart period={period as any} walletId={walletId === "all" ? undefined : walletId} from={fromDate ?? undefined} to={toDate ?? undefined} /></div>
        <div className="lg:col-span-6"><CashflowChart period={period as any} walletId={walletId === "all" ? null : walletId} from={fromDate ?? undefined} to={toDate ?? undefined} /></div>
        <div className="lg:col-span-6"><SpendingCategoryChart startDate={fromDate} endDate={toDate} walletId={walletId === "all" ? null : walletId} /></div>
      </div>

      {snapshot && (
        <Card className="border-primary/10 bg-primary/[0.02]">
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Scale className="h-4 w-4" /> {t("stats.overview.flow_breakdown")} <CardHelp text={t("stats.help.flow_breakdown")} /></CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("stats.overview.income_label")}</span><span className="font-mono font-medium text-emerald-600">{fmt(snapshot.totalIncome)}</span></div>
            <div className="flex justify-between text-sm"><span className="text-muted-foreground">{t("stats.overview.expenses_label")}</span><span className="font-mono font-medium text-red-500">{fmt(snapshot.totalExpense)}</span></div>
            <Separator />
            <div className="flex justify-between text-sm font-medium"><span>{t("stats.overview.net_label")}</span><span className={`font-mono ${snapshot.netFlow >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(snapshot.netFlow)}</span></div>
            <Progress value={Math.max(0, Math.min(100, snapshot.savingsRate))} className="h-1.5 mt-2" />
            <p className="text-xs text-muted-foreground">{t("stats.overview.percent_saved", { rate: snapshot.savingsRate })}</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Trends Tab – Time momentum, savings rate, burn, counts
// ──────────────────────────────────────────────────────────────────────────────
function TrendsTab({ period, walletId, fromDate, toDate }: { period: string; walletId: string; fromDate: Date | null; toDate: Date | null }) {
  const { t } = useTranslation("finances")
  const query = { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined, period }
  const qFrom = fromDate?.toISOString() ?? "all"
  const qTo = toDate?.toISOString() ?? "all"
  const qWallet = walletId ?? "all"
  const { data: snapshot } = useFetch<any>("/api/stats/snapshot", { queryKey: ["stats", "snapshot", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString() } })
  const { data: timeOverview } = useFetch<any>("/api/stats/time", { queryKey: ["stats", "time", period, qFrom, qTo, qWallet], query })
  const { data: cashflow } = useFetch<any>("/api/stats/analytics/cashflow", { queryKey: ["analytics", "cashflow", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const cur = snapshot?.currency ?? "USD"
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n)
  const fmt2 = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(n)

  const displaySummaries = useMemo(() => {
    const s = timeOverview?.summaries ?? []
    if (period === "day" && s.length > 30) return s.slice(-30)
    return s
  }, [timeOverview, period])

  const savingsRateSeries = useMemo(() => {
    const rawSeries = displaySummaries.map((p: any, idx: number) => {
      const label = (() => {
        try { const d = new Date(p.periodStart); return period === "day" ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : period === "week" ? `W${DateTime.fromJSDate(d).weekNumber}` : d.toLocaleString(undefined, { month: "short" }) } catch { return `P${idx + 1}` }
      })()
      const inc = Number(p.income ?? 0)
      const net = Number(p.net ?? 0)
      const raw = inc > 0 ? net / inc * 100 : 0
      return { label, inc, net, raw }
    })
    if (period === "day" && rawSeries.length > 7) {
      return rawSeries.map((_: any, idx: number) => {
        const win = rawSeries.slice(Math.max(0, idx - 6), idx + 1)
        const sumInc = win.reduce((a: number, c: any) => a + c.inc, 0)
        const sumNet = win.reduce((a: number, c: any) => a + c.net, 0)
        const agg = sumInc > 0 ? (sumNet / sumInc) * 100 : 0
        // For daily, clamp less aggressively and smooth: if still -100, it means 7d sum is still huge negative, keep but will show as -100 block – better to hide? Keep as is.
        const rate = Math.max(-100, Math.min(300, agg))
        return { label: rawSeries[idx]!.label, rate: Number(rate.toFixed(1)), net: rawSeries[idx]!.net, income: rawSeries[idx]!.inc }
      })
    }
    return rawSeries.map((r: any) => {
      const rate = Math.max(-100, Math.min(300, r.raw))
      return { label: r.label, rate: Number(rate.toFixed(1)), net: r.net, income: r.inc }
    })
  }, [displaySummaries, period])

  const netFlowSeries = useMemo(() => {
    return displaySummaries.map((p: any) => {
      const d = new Date(p.periodStart)
      const label = period === "day" ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : period === "week" ? `W${DateTime.fromJSDate(d).weekNumber}` : d.toLocaleString(undefined, { month: "short" })
      return { label, net: Number(p.net ?? 0), income: Number(p.income ?? 0), expense: Number(p.expense ?? 0) }
    })
  }, [displaySummaries, period])

  const countSeries = useMemo(() => {
    return displaySummaries.map((p: any) => {
      const d = new Date(p.periodStart)
      const label = period === "day" ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : period === "week" ? `W${DateTime.fromJSDate(d).weekNumber}` : d.toLocaleString(undefined, { month: "short" })
      return { label, count: Number(p.count ?? 0) }
    })
  }, [displaySummaries, period])

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="hover:shadow-md transition-shadow">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide flex items-center gap-1.5"><TrendingUp className="h-3 w-3" /> {t("stats.trends.mom_change")}</p>
            <p className={`text-2xl font-semibold mt-1 ${timeOverview?.mom >= 0 ? "text-emerald-600" : "text-red-500"}`}>{timeOverview ? `${timeOverview.mom > 0 ? "+" : ""}${timeOverview.mom}%` : "—"}</p>
            <p className="text-xs text-muted-foreground mt-1 truncate">{timeOverview ? `${fmt(timeOverview.previousNet)} → ${fmt(timeOverview.currentNet)}` : t("stats.trends.mom_desc")}</p>
            <Progress value={timeOverview ? Math.min(100, Math.abs(timeOverview.mom)) : 0} className="h-1 mt-3" />
          </CardContent>
        </Card>
        <Card className="hover:shadow-md transition-shadow">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide flex items-center gap-1.5"><CalendarDays className="h-3 w-3" /> {t("stats.trends.yoy_change")}</p>
            <p className={`text-2xl font-semibold mt-1 ${timeOverview?.yoy >= 0 ? "text-emerald-600" : "text-red-500"}`}>{timeOverview ? `${timeOverview.yoy > 0 ? "+" : ""}${timeOverview.yoy}%` : "—"}</p>
            <p className="text-xs text-muted-foreground mt-1 truncate">{timeOverview ? `${fmt(timeOverview.yoyNet)} → ${fmt(timeOverview.currentNet)}` : t("stats.trends.yoy_desc")}</p>
            <Progress value={timeOverview ? Math.min(100, Math.abs(timeOverview.yoy)) : 0} className="h-1 mt-3" />
          </CardContent>
        </Card>
        <Card className="hover:shadow-md transition-shadow">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide flex items-center gap-1.5"><Activity className="h-3 w-3" /> {t("stats.trends.periods")} <CardHelp text={t("stats.help.periods")} /></p>
            <p className="text-2xl font-semibold mt-1">{timeOverview?.summaries?.length ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">{period} • {timeOverview?.summaries?.length ?? 0} {t("stats.trends.periods").toLowerCase()} • {cashflow ? t("stats.trends.burn", { amount: fmt(cashflow.burnRate) }) : "—"} • {t("stats.trends.runway", { value: cashflow?.runwayMonths ?? "∞" })}</p>
            <div className="flex gap-1.5 mt-3 flex-wrap">
              <Badge variant={cashflow?.avgNet >= 0 ? "secondary" : "destructive"} className="text-[11px]">{cashflow?.avgNet >= 0 ? t("stats.trends.surplus") : t("stats.trends.deficit")}</Badge>
              <Badge variant="outline" className="text-[11px]">{t("stats.trends.positive_ratio", { positive: cashflow?.cycles.positiveMonths ?? 0, total: cashflow?.cycles.total ?? 0 })}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* MoM vs YoY bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><BarChart3 className="h-4 w-4" /> {t("stats.trends.mom_yoy_momentum")} <CardHelp text={t("stats.help.mom_yoy_momentum")} /></CardTitle><CardDescription>{t("stats.trends.net_flow_comparison")}</CardDescription></CardHeader>
          <CardContent>
            {!timeOverview ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ mom: { label: "MoM %", color: "hsl(var(--chart-1))" }, yoy: { label: "YoY %", color: "hsl(var(--chart-2))" } }} className="h-56 w-full">
                <BarChart data={[{ name: "Growth", mom: timeOverview.mom, yoy: timeOverview.yoy }]} barCategoryGap="30%">
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="mom" fill="var(--color-mom)" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="yoy" fill="var(--color-yoy)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><PiggyBank className="h-4 w-4" /> {t("stats.trends.savings_rate_over_time")} <CardHelp text={t("stats.help.savings_rate")} /></CardTitle><CardDescription>{period === "day" ? "7-day rolling • last 30 days" : t("stats.trends.net_income_per_period", { period })}</CardDescription></CardHeader>
          <CardContent>
            {!timeOverview ? <Skeleton className="h-56 w-full" /> : period === "day" ? (
              <div className="flex flex-col items-center justify-center py-8 text-center gap-3">
                <p className="text-sm font-medium">{t("stats.trends.daily_savings_na")}</p>
                <p className="text-xs text-muted-foreground max-w-[320px]">{t("stats.trends.daily_savings_na_desc")}</p>
              </div>
            ) : savingsRateSeries.length === 0 ? <p className="text-sm text-muted-foreground py-8 text-center">{t("stats.trends.no_period_data")}</p> : (
              <ChartContainer config={{ rate: { label: "Savings %", color: "hsl(var(--chart-3))" } }} className="h-56 w-full">
                <LineChart data={savingsRateSeries} margin={{ left: 12, right: 12 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} fontSize={11} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Line dataKey="rate" type="monotone" stroke="var(--color-rate)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><ArrowLeftRight className="h-4 w-4" /> {t("stats.trends.net_flow_per_period")} <CardHelp text={t("stats.help.net_flow")} /></CardTitle><CardDescription>{period === "day" ? "Last 30 days" : t("stats.trends.surplus_deficit_desc")}</CardDescription></CardHeader>
        <CardContent>
          {!timeOverview ? <Skeleton className="h-64 w-full" /> : netFlowSeries.length === 0 ? <p className="text-sm text-muted-foreground py-8 text-center">{t("stats.trends.no_data")}</p> : (
            <ChartContainer config={{ net: { label: "Net", color: "hsl(var(--chart-1))" } }} className="h-64 w-full">
              <BarChart data={netFlowSeries}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="net" radius={[6, 6, 0, 0]}>
                  {netFlowSeries.map((entry: any, idx: number) => (
                    <Cell key={idx} fill={entry.net >= 0 ? "hsl(var(--chart-2))" : "hsl(var(--chart-5))"} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4" /> {t("stats.trends.transactions_per_period")} <CardHelp text={t("stats.help.transactions_per_period")} /></CardTitle><CardDescription>{period === "day" ? "Last 30 days" : t("stats.trends.volume_trend")}</CardDescription></CardHeader>
          <CardContent>
            {!timeOverview ? <Skeleton className="h-56 w-full" /> : countSeries.length === 0 ? <p className="text-sm text-muted-foreground py-8 text-center">{t("stats.trends.no_data")}</p> : (
              <ChartContainer config={{ count: { label: "Count", color: "hsl(var(--chart-4))" } }} className="h-56 w-full">
                <AreaChart data={countSeries} margin={{ left: 12, right: 12 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area dataKey="count" type="monotone" stroke="var(--color-count)" fill="var(--color-count)" fillOpacity={0.15} strokeWidth={2} dot={false} />
                </AreaChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Timer className="h-4 w-4" /> {t("stats.trends.burn_and_runway")} <CardHelp text={t("stats.help.burn_and_runway")} /></CardTitle><CardDescription>{t("stats.trends.based_on_last_period")}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {!cashflow ? <Skeleton className="h-40 w-full" /> : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="border rounded-lg p-3">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Flame className="h-3 w-3" /> {t("stats.trends.burn_rate")}</p>
                    <p className="text-lg font-semibold font-mono">{fmt2(cashflow.burnRate)}/mo</p>
                    <p className="text-xs text-muted-foreground">{t("stats.trends.avg_monthly_expense")}</p>
                  </div>
                  <div className="border rounded-lg p-3">
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><Hourglass className="h-3 w-3" /> {t("stats.trends.runway_label")}</p>
                    <p className="text-lg font-semibold">{cashflow.runwayMonths ?? "∞"} <span className="text-xs font-normal text-muted-foreground">{t("stats.trends.months")}</span></p>
                    <p className="text-xs text-muted-foreground">{fmt2(cashflow.currentNetWorth)} {t("stats.trends.current")}</p>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{t("stats.trends.positive_months")}</span><span className="font-medium">{cashflow.cycles.positiveMonths}/{cashflow.cycles.total} ({cashflow.cycles.positiveRatio}%)</span></div>
                  <Progress value={cashflow.cycles.positiveRatio} className="h-2" />
                </div>
                <div className="flex gap-2">
                  <div className="flex items-center gap-2 text-xs"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> {cashflow.cycles.positiveMonths} {t("stats.trends.positive_label")}</div>
                  <div className="flex items-center gap-2 text-xs"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> {cashflow.cycles.negativeMonths} {t("stats.trends.negative_label")}</div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Spending Tab – categories, volatility, spikes, distribution
// ──────────────────────────────────────────────────────────────────────────────
function SpendingTab({ period: _period, walletId, fromDate, toDate }: { period: string; walletId: string; fromDate: Date | null; toDate: Date | null }) {
  const { t } = useTranslation("finances")
  const qFrom = fromDate?.toISOString() ?? "all"
  const qTo = toDate?.toISOString() ?? "all"
  const qWallet = walletId ?? "all"
  const { data: categoryOverview } = useFetch<any>("/api/stats/categories", { queryKey: ["stats", "categories", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const { data: spending } = useFetch<any>("/api/stats/analytics/spending", { queryKey: ["analytics", "spending", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const cur = "USD"
  // try to get real currency from snapshot fallback
  const { data: snapshot } = useFetch<any>("/api/stats/snapshot", { queryKey: ["stats", "snapshot", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString() } })
  const currency = snapshot?.currency ?? cur
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(n)
  const fmt2 = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n)

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6">
        <div className="lg:col-span-6"><SpendingCategoryChart startDate={fromDate} endDate={toDate} walletId={walletId === "all" ? null : walletId} /></div>
        <Card className="lg:col-span-6">
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Tag className="h-4 w-4" /> {t("stats.spending.top_spending_bar")} <CardHelp text={t("stats.help.top_spending")} /></CardTitle><CardDescription>{t("stats.spending.share_of_total")}</CardDescription></CardHeader>
          <CardContent>
            {!categoryOverview ? <Skeleton className="h-64 w-full" /> : (
              <ChartContainer config={{ total: { label: "Spent", color: "hsl(var(--chart-5))" } }} className="h-64 w-full">
                <BarChart data={[...(categoryOverview.top ?? [])].slice(0, 6).reverse().map((c: any) => ({ name: c.category.length > 14 ? c.category.slice(0, 14) + "…" : c.category, total: Number(c.totalSpent), share: c.share }))} layout="vertical" margin={{ left: 8, right: 24 }}>
                  <CartesianGrid horizontal={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} fontSize={11} width={90} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="total" fill="var(--color-total)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" /> {t("stats.spending.fastest_growing")} <CardHelp text={t("stats.help.fastest_growing")} /></CardTitle><CardDescription>{t("stats.spending.last_30_vs_prev")}</CardDescription></CardHeader>
          <CardContent>
            {!categoryOverview ? <Skeleton className="h-56 w-full" /> : (categoryOverview.fastestGrowing?.length ? (
              <ChartContainer config={{ growth: { label: "Growth %", color: "hsl(var(--chart-2))" } }} className="h-56 w-full">
                <BarChart data={categoryOverview.fastestGrowing.map((c: any) => ({ name: c.category.length > 12 ? c.category.slice(0, 12) + "…" : c.category, growth: c.growth }))}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => `${v}%`} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="growth" radius={[6, 6, 0, 0]}>
                    {categoryOverview.fastestGrowing.map((_: any, idx: number) => (
                      <Cell key={idx} fill={categoryOverview.fastestGrowing[idx].growth >= 0 ? "hsl(var(--chart-5))" : "hsl(var(--chart-2))"} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            ) : <p className="text-xs text-muted-foreground py-8 text-center">{t("stats.spending.no_growth_data")}</p>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4" /> {t("stats.spending.most_volatile")} <CardHelp text={t("stats.help.most_volatile")} /></CardTitle><CardDescription>{t("stats.spending.cv_desc")}</CardDescription></CardHeader>
          <CardContent>
            {!categoryOverview ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ cv: { label: "CV %", color: "hsl(var(--chart-4))" } }} className="h-56 w-full">
                <BarChart data={(categoryOverview.mostVolatile ?? []).map((c: any) => ({ name: c.category.length > 12 ? c.category.slice(0, 12) + "…" : c.category, cv: c.cv }))}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => `${v}%`} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="cv" fill="var(--color-cv)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Receipt className="h-4 w-4" /> {t("stats.spending.averages_distribution")} <CardHelp text={t("stats.help.spending_avg")} /></CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!spending ? <Skeleton className="h-40 w-full" /> : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="border rounded-lg p-3 text-center bg-muted/30"><p className="text-[11px] text-muted-foreground uppercase">{t("stats.spending.per_day")}</p><p className="font-mono font-semibold mt-1">{fmt(spending.avgPerDay)}</p></div>
                  <div className="border rounded-lg p-3 text-center bg-muted/30"><p className="text-[11px] text-muted-foreground uppercase">{t("stats.spending.per_week")}</p><p className="font-mono font-semibold mt-1">{fmt(spending.avgPerWeek)}</p></div>
                  <div className="border rounded-lg p-3 text-center bg-muted/30"><p className="text-[11px] text-muted-foreground uppercase">{t("stats.spending.per_month")}</p><p className="font-mono font-semibold mt-1">{fmt(spending.avgPerMonth)}</p></div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.spending.mean")}</p><p className="font-mono font-medium">{fmt2(spending.mean)}</p></div>
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.spending.median")}</p><p className="font-mono font-medium">{fmt2(spending.median)}</p></div>
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.spending.std_dev")}</p><p className="font-mono font-medium">{fmt2(spending.std)}</p></div>
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.spending.count")}</p><p className="font-medium">{spending.count} {t("stats.spending.tx")}</p></div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">{t("stats.spending.min_max", { min: fmt2(spending.distribution.min), max: fmt2(spending.distribution.max) })}</span>
                  <Separator orientation="vertical" className="h-4" />
                  <span className="font-mono">{fmt2(spending.totalExpense)} {t("stats.spending.total_label")}</span>
                </div>
                <ChartContainer config={{ avg: { label: "Avg", color: "hsl(var(--chart-1))" } }} className="h-28 w-full">
                  <BarChart data={[{ name: "Per day", v: spending.avgPerDay }, { name: "Per week", v: spending.avgPerWeek }, { name: "Per month", v: spending.avgPerMonth }]}>
                    <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="v" fill="var(--color-avg)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ChartContainer>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Zap className="h-4 w-4" /> {t("stats.spending.spikes_irregular")} <CardHelp text={t("stats.help.spikes")} /></CardTitle><CardDescription>{t("stats.spending.spikes_threshold", { threshold: spending ? fmt2(spending.mean + 2 * spending.std) : "—" })}</CardDescription></CardHeader>
          <CardContent>
            {!spending ? <Skeleton className="h-40 w-full" /> : spending.spikes?.length ? (
              <>
                <ChartContainer config={{ amount: { label: "Amount", color: "hsl(var(--chart-5))" } }} className="h-36 w-full">
                  <BarChart data={spending.spikes.slice(0, 6).map((s: any, i: number) => ({ name: `#${i + 1}`, amount: Number(s.amount) }))}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="amount" fill="var(--color-amount)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ChartContainer>
                <div className="mt-3 space-y-1.5 max-h-[120px] overflow-auto pr-1">
                  {spending.spikes.slice(0, 5).map((s: any) => (
                    <div key={s.id} className="flex justify-between text-xs border rounded-md px-2 py-1.5">
                      <span className="truncate pr-2">{s.description ?? "—"} • {s.transaction_date ? new Date(s.transaction_date).toLocaleDateString() : ""}</span>
                      <span className="font-mono font-medium shrink-0">{fmt(Number(s.amount))}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : <p className="text-xs text-muted-foreground py-8 text-center">{t("stats.spending.no_spikes")}</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Income & Flow Tab
// ──────────────────────────────────────────────────────────────────────────────
function IncomeFlowTab({ period, walletId, fromDate, toDate }: { period: string; walletId: string; fromDate: Date | null; toDate: Date | null }) {
  const { t } = useTranslation("finances")
  const qFrom = fromDate?.toISOString() ?? "all"
  const qTo = toDate?.toISOString() ?? "all"
  const qWallet = walletId ?? "all"
  const { data: income } = useFetch<any>("/api/stats/analytics/income", { queryKey: ["analytics", "income", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const { data: cashflow } = useFetch<any>("/api/stats/analytics/cashflow", { queryKey: ["analytics", "cashflow", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const { data: snapshot } = useFetch<any>("/api/stats/snapshot", { queryKey: ["stats", "snapshot", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString() } })
  const cur = snapshot?.currency ?? "USD"
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n)
  const fmt2 = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur }).format(n)

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6">
        <div className="lg:col-span-6"><IncomeExpenseChart period={period as any} walletId={walletId === "all" ? undefined : walletId} from={fromDate ?? undefined} to={toDate ?? undefined} /></div>
        <div className="lg:col-span-6"><CashflowChart period={period as any} walletId={walletId === "all" ? null : walletId} from={fromDate ?? undefined} to={toDate ?? undefined} /></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><HandCoins className="h-4 w-4" /> {t("stats.income_flow.income_overview")} <CardHelp text={t("stats.help.income_overview")} /></CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!income ? <Skeleton className="h-36 w-full" /> : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="border rounded-lg p-3"><p className="text-xs text-muted-foreground">{t("stats.income_flow.total")}</p><p className="font-mono font-semibold">{fmt(income.totalIncome)}</p><p className="text-xs text-muted-foreground">{t("stats.income_flow.transactions", { count: income.count })}</p></div>
                  <div className="border rounded-lg p-3"><p className="text-xs text-muted-foreground">{t("stats.income_flow.avg")}</p><p className="font-mono font-semibold">{fmt(income.avg)}</p><p className="text-xs text-muted-foreground">{t("stats.income_flow.between", { days: income.frequency })}</p></div>
                </div>
                <div className="border rounded-lg p-3 bg-muted/20">
                  <p className="text-xs font-medium flex items-center gap-1.5"><Shield className="h-3 w-3" /> {t("stats.income_flow.stability", { score: income.stabilityScore })}</p>
                  <Progress value={income.stabilityScore} className="h-1.5 mt-2" />
                  <p className="text-xs text-muted-foreground mt-1">{t("stats.income_flow.cv_std", { cv: income.cv, std: fmt2(income.std) })}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={income.salaryDetected ? "default" : "secondary"} className="text-xs">{income.salaryDetected ? t("stats.income_flow.salary_detected") : t("stats.income_flow.no_salary_pattern")}</Badge>
                  {income.salaryPattern?.length ? <Badge variant="outline" className="text-xs">{t("stats.income_flow.days_label", { days: income.salaryPattern.join(", ") })}</Badge> : null}
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" /> {t("stats.income_flow.irregular_income")} <CardHelp text={t("stats.help.irregular_income")} /></CardTitle><CardDescription>{t("stats.income_flow.irregular_threshold")}</CardDescription></CardHeader>
          <CardContent>
            {!income ? <Skeleton className="h-36 w-full" /> : income.irregular?.length ? (
              <div className="space-y-2">
                <ChartContainer config={{ amount: { label: "Amount", color: "hsl(var(--chart-2))" } }} className="h-32 w-full">
                  <BarChart data={income.irregular.map((r: any, i: number) => ({ name: `#${i + 1}`, amount: Number(r.amount) }))}>
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="amount" fill="var(--color-amount)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ChartContainer>
                <div className="space-y-1 max-h-[100px] overflow-auto pr-1">
                  {income.irregular.map((r: any, idx: number) => (
                    <div key={idx} className="flex justify-between text-xs border rounded px-2 py-1"><span>{r.date ? new Date(r.date).toLocaleDateString() : `#${idx + 1}`}</span><span className="font-mono">{fmt(Number(r.amount))}</span></div>
                  ))}
                </div>
              </div>
            ) : <p className="text-xs text-muted-foreground py-8 text-center">{t("stats.income_flow.no_irregular")}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4" /> {t("stats.income_flow.cash_flow_health")} <CardHelp text={t("stats.help.cash_flow_health")} /></CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {!cashflow ? <Skeleton className="h-36 w-full" /> : (
              <>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.income_flow.avg_net")}</p><p className={`font-mono font-semibold ${cashflow.avgNet >= 0 ? "text-emerald-600" : "text-red-500"}`}>{fmt(cashflow.avgNet)}</p></div>
                  <div className="border rounded-md p-2"><p className="text-muted-foreground">{t("stats.income_flow.current_net_worth")}</p><p className="font-mono font-semibold">{fmt(cashflow.currentNetWorth)}</p></div>
                </div>
                <ChartContainer config={{ net: { label: "Net", color: "hsl(var(--chart-1))" } }} className="h-32 w-full">
                  <BarChart data={(cashflow.netFlow ?? []).slice(-8).map((p: any) => ({ name: new Date(p.periodStart).toLocaleString(undefined, { month: "short" }), net: Number(p.net) }))}>
                    <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={10} />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="net" radius={[6, 6, 0, 0]}>
                      {(cashflow.netFlow ?? []).slice(-8).map((p: any, i: number) => <Cell key={i} fill={Number(p.net) >= 0 ? "hsl(var(--chart-2))" : "hsl(var(--chart-5))"} />)}
                    </Bar>
                  </BarChart>
                </ChartContainer>
                <div className="flex gap-1.5 flex-wrap text-xs">
                  <Badge variant={cashflow.avgNet >= 0 ? "secondary" : "destructive"}>{cashflow.avgNet >= 0 ? "Surplus" : "Deficit"}</Badge>
                  <Badge variant="outline">{cashflow.cycles.positiveMonths} / {cashflow.cycles.total} positive months</Badge>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {cashflow?.netFlow && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><ArrowLeftRight className="h-4 w-4" /> {t("stats.income_flow.cumulative_trajectory")} <CardHelp text={t("stats.help.cumulative")} /></CardTitle><CardDescription>{t("stats.income_flow.running_sum")}</CardDescription></CardHeader>
          <CardContent>
            <ChartContainer config={{ cum: { label: "Cumulative", color: "hsl(var(--chart-1))" } }} className="h-56 w-full">
              <AreaChart data={(() => { let acc = 0; return (cashflow.netFlow ?? []).map((p: any) => { acc += Number(p.net); const d = new Date(p.periodStart); return { label: d.toLocaleString(undefined, { month: "short" }), cum: Number(acc.toFixed(2)) } }) })()} margin={{ left: 12, right: 12 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Area dataKey="cum" type="monotone" stroke="var(--color-cum)" fill="var(--color-cum)" fillOpacity={0.12} strokeWidth={2} dot={false} />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────────
// Wallets Tab
// ──────────────────────────────────────────────────────────────────────────────
function WalletsTab({ walletId: _walletId }: { walletId: string }) {
  const { t } = useTranslation("finances")
  const { data: walletOverview } = useFetch<any>("/api/stats/wallets", { queryKey: ["stats", "wallets-overview"] })
  const { data: snapshot } = useFetch<any>("/api/stats/snapshot", { queryKey: ["stats", "snapshot", "all", "all", "all"], query: {} })
  const cur = snapshot?.currency ?? walletOverview?.currency ?? "USD"
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n)

  const pieData = useMemo(() => (walletOverview?.wallets ?? []).slice(0, 6).map((w: any, idx: number) => ({ name: w.name, value: Number(w.convertedBalance), fill: `hsl(var(--chart-${(idx % 5) + 1}))` })), [walletOverview])
  const barData = useMemo(() => [...(walletOverview?.wallets ?? [])].sort((a: any, b: any) => b.convertedBalance - a.convertedBalance).slice(0, 6).map((w: any) => ({ name: w.name.length > 12 ? w.name.slice(0, 12) + "…" : w.name, balance: Number(w.convertedBalance) })), [walletOverview])

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:items-stretch">
        <Card className="lg:col-span-2 flex flex-col overflow-hidden lg:h-[520px]">
          <CardHeader className="pb-3 shrink-0"><CardTitle className="text-sm flex items-center gap-2"><WalletIcon className="h-4 w-4" /> {t("stats.wallets_tab.balance_per_wallet")} <CardHelp text={t("stats.help.balance_per_wallet")} /></CardTitle><CardDescription>{t("stats.wallets_tab.contribution_to_total", { total: fmt(walletOverview?.totalWealth ?? 0) })}</CardDescription></CardHeader>
          <CardContent className="space-y-2 flex-1 overflow-auto pr-1 min-h-0 pt-1 pb-2">
            {!walletOverview ? <Skeleton className="h-64 w-full" /> : walletOverview.wallets?.length === 0 ? <p className="text-sm text-muted-foreground py-8 text-center">{t("stats.wallets_tab.no_wallets")}</p> : walletOverview.wallets.map((w: any) => (
              <div key={w.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/30 transition-colors">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{w.name} <span className="text-muted-foreground">· {w.currency}</span> {w.isSavingAccount ? <Badge variant="secondary" className="ml-1 text-[10px] h-4 px-1">{t("stats.wallets_tab.savings")}</Badge> : null}</p>
                  <p className="text-xs text-muted-foreground">{w.transactionCount} tx • {w.contribution}%</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-mono font-medium">{fmt(w.convertedBalance)}</p>
                  <Progress value={w.contribution} className="h-1 w-24 ml-auto mt-1" />
                  <p className="text-[11px] text-muted-foreground font-mono">{new Intl.NumberFormat(undefined, { style: "currency", currency: w.currency }).format(Number(w.balance))}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="flex flex-col gap-4 lg:h-[520px]">
          <Card className="flex-1 flex flex-col overflow-hidden">
            <CardHeader className="pb-3 shrink-0"><CardTitle className="text-sm flex items-center gap-2"><Layers className="h-4 w-4" /> {t("stats.wallets_tab.ranking_usage")} <CardHelp text={t("stats.help.ranking_usage")} /></CardTitle></CardHeader>
            <CardContent className="space-y-4 text-xs flex-1 overflow-auto min-h-0">
              <div>
                <p className="font-medium mb-2 flex items-center gap-1.5"><TrophyMini /> {t("stats.wallets_tab.top_by_balance")}</p>
                {!walletOverview ? <Skeleton className="h-16 w-full" /> : walletOverview.ranking?.slice(0, 4).map((r: any) => (
                  <div key={r.walletId} className="flex justify-between py-1.5 border-b last:border-0"><span className="truncate pr-2">#{r.rank} {r.name}</span><span className="font-mono shrink-0">{fmt(r.convertedBalance)}</span></div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><p className="font-medium mb-1">{t("stats.wallets_tab.most_used")}</p>{walletOverview?.mostUsed?.map((w: any) => <div key={w.walletId} className="flex justify-between py-1"><span className="truncate pr-1">{w.name}</span><span className="font-mono">{w.count}</span></div>) ?? <Skeleton className="h-8 w-full" />}</div>
                <div><p className="font-medium mb-1">{t("stats.wallets_tab.least_used")}</p>{walletOverview?.leastUsed?.map((w: any) => <div key={w.walletId} className="flex justify-between py-1"><span className="truncate pr-1">{w.name}</span><span className="font-mono">{w.count}</span></div>)}</div>
              </div>
            </CardContent>
          </Card>
          <Card className="flex-1 flex flex-col overflow-hidden">
            <CardHeader className="pb-3 shrink-0"><CardTitle className="text-sm">{t("stats.wallets_tab.wealth_composition")} <CardHelp text={t("stats.help.wealth_composition")} /></CardTitle></CardHeader>
            <CardContent className="flex-1 overflow-auto min-h-0">
              {!walletOverview ? <Skeleton className="h-48 w-full" /> : pieData.length === 0 ? <p className="text-xs text-muted-foreground py-4 text-center">{t("stats.wallets_tab.no_data")}</p> : (
                <ChartContainer config={pieData.reduce((acc: any, cur: any) => { acc[cur.name] = { label: cur.name, color: cur.fill }; return acc }, {})} className="h-48 w-full">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                    <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={2} strokeWidth={0}>
                      {pieData.map((e: any) => <Cell key={e.name} fill={e.fill} />)}
                    </Pie>
                  </PieChart>
                </ChartContainer>
              )}
              <div className="mt-3 space-y-1">
                {pieData.map((p: any) => (
                  <div key={p.name} className="flex items-center justify-between text-xs"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.fill }} />{p.name}</div><span className="font-mono">{fmt(p.value)}</span></div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><BarChart3 className="h-4 w-4" /> {t("stats.wallets_tab.ranked_bar")} <CardHelp text={t("stats.help.ranked_bar")} /></CardTitle></CardHeader>
          <CardContent>
            {!walletOverview ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ balance: { label: "Balance", color: "hsl(var(--chart-1))" } }} className="h-56 w-full">
                <BarChart data={barData}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="balance" fill="var(--color-balance)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4" /> {t("stats.wallets_tab.transactions_per_wallet")} <CardHelp text={t("stats.help.tx_per_wallet")} /></CardTitle><CardDescription>{t("stats.wallets_tab.usage_intensity")}</CardDescription></CardHeader>
          <CardContent>
            {!walletOverview ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ cnt: { label: "Tx", color: "hsl(var(--chart-3))" } }} className="h-56 w-full">
                <BarChart data={(walletOverview.wallets ?? []).slice(0, 6).map((w: any) => ({ name: w.name.length > 10 ? w.name.slice(0, 10) + "…" : w.name, cnt: w.transactionCount }))}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="cnt" fill="var(--color-cnt)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function TrophyMini() { return <span className="h-4 w-4 rounded-full bg-amber-500/20 text-amber-600 grid place-items-center text-[10px]">🏆</span> }

// ──────────────────────────────────────────────────────────────────────────────
// Insights Tab – Behavioral + Health
// ──────────────────────────────────────────────────────────────────────────────
function InsightsTab({ walletId, fromDate, toDate }: { period: string; walletId: string; fromDate: Date | null; toDate: Date | null }) {
  const { t } = useTranslation("finances")
  const qFrom = fromDate?.toISOString() ?? "all"
  const qTo = toDate?.toISOString() ?? "all"
  const qWallet = walletId ?? "all"
  const { data: behavioral } = useFetch<any>("/api/stats/analytics/behavioral", { queryKey: ["analytics", "behavioral", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const { data: health } = useFetch<any>("/api/stats/analytics/health", { queryKey: ["analytics", "health", qFrom, qTo, qWallet], query: { from: fromDate?.toISOString(), to: toDate?.toISOString(), walletId: walletId !== "all" ? walletId : undefined } })
  const cur = health?.details?.global?.currency ?? "USD"
  const fmt = (n: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n)

  const healthRadarData = useMemo(() => health ? [
    { subject: "Stability", A: health.financialStabilityScore, fullMark: 100 },
    { subject: "Savings", A: health.savingsConsistencyScore, fullMark: 100 },
    { subject: "Volatility", A: health.expenseVolatilityScore, fullMark: 100 },
    { subject: "Discipline", A: health.budgetDisciplineScore, fullMark: 100 },
  ] : [], [health])

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Clock className="h-4 w-4" /> {t("stats.insights.spending_by_hour")} <CardHelp text={t("stats.help.spending_by_hour")} /></CardTitle><CardDescription>{behavioral ? t("stats.insights.transactions_in_range", { count: behavioral.totalTransactions }) : t("stats.insights.hourly_distribution")}</CardDescription></CardHeader>
          <CardContent>
            {!behavioral ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ total: { label: "Total", color: "hsl(var(--chart-1))" } }} className="h-56 w-full">
                <BarChart data={behavioral.byHour.map((b: any) => ({ hour: `${b.hour}h`, total: Number(b.total) }))}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="hour" tickLine={false} axisLine={false} fontSize={10} interval={2} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
            {behavioral && <p className="text-xs text-muted-foreground mt-2">{t("stats.insights.peak_hour", { hour: behavioral.byHour.reduce((max: any, cur: any) => cur.total > max.total ? cur : max, { hour: 0, total: 0 }).hour })} • {t("stats.insights.emotional_spikes", { count: behavioral.emotionalSpending.length })}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><CalendarDays className="h-4 w-4" /> {t("stats.insights.by_weekday")} <CardHelp text={t("stats.help.by_weekday")} /></CardTitle><CardDescription>{t("stats.insights.weekday_desc")}</CardDescription></CardHeader>
          <CardContent>
            {!behavioral ? <Skeleton className="h-56 w-full" /> : (
              <ChartContainer config={{ total: { label: "Total", color: "hsl(var(--chart-2))" } }} className="h-56 w-full">
                <BarChart data={behavioral.byWeekday.map((w: any, idx: number) => ({ day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][idx], total: w.total }))}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} tickFormatter={(v) => new Intl.NumberFormat(undefined, { notation: "compact" }).format(v as number)} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="total" fill="var(--color-total)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Scale className="h-4 w-4" /> {t("stats.insights.weekday_vs_weekend")} <CardHelp text={t("stats.help.weekday_vs_weekend")} /></CardTitle></CardHeader>
          <CardContent>
            {!behavioral ? <Skeleton className="h-64 w-full" /> : (
              <>
                <ChartContainer config={{ weekday: { label: t("stats.insights.weekday"), color: "hsl(var(--chart-1))" }, weekend: { label: t("stats.insights.weekend"), color: "hsl(var(--chart-5))" } }} className="h-44 w-full">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                    <Pie data={[{ name: t("stats.insights.weekday"), value: Math.abs(behavioral.weekdayVsWeekend.weekday.total), fill: "hsl(var(--chart-1))" }, { name: t("stats.insights.weekend"), value: Math.abs(behavioral.weekdayVsWeekend.weekend.total), fill: "hsl(var(--chart-5))" }]} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3} strokeWidth={0} />
                  </PieChart>
                </ChartContainer>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between border rounded-md px-2.5 py-2"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-1))]" />{t("stats.insights.weekday")}</span><span className="font-mono">{fmt(behavioral.weekdayVsWeekend.weekday.total)} • {t("stats.insights.tx_count_avg", { count: behavioral.weekdayVsWeekend.weekday.count, avg: fmt(behavioral.weekdayVsWeekend.weekday.avg) })}</span></div>
                  <div className="flex justify-between border rounded-md px-2.5 py-2"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[hsl(var(--chart-5))]" />{t("stats.insights.weekend")}</span><span className="font-mono">{fmt(behavioral.weekdayVsWeekend.weekend.total)} • {t("stats.insights.tx_count_avg", { count: behavioral.weekdayVsWeekend.weekend.count, avg: fmt(behavioral.weekdayVsWeekend.weekend.avg) })}</span></div>
                  <p className="text-muted-foreground">{t("stats.insights.weekend_ratio", { ratio: behavioral.weekdayVsWeekend.ratio })}</p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><HandCoins className="h-4 w-4" /> {t("stats.insights.payday_vs_non")} <CardHelp text={t("stats.help.payday")} /></CardTitle><CardDescription>{behavioral?.payday ? t("stats.insights.payday_desc", { day: (behavioral.payday as any).day }) : t("stats.insights.payday_not_set")}</CardDescription></CardHeader>
          <CardContent>
            {!behavioral ? <Skeleton className="h-64 w-full" /> : !behavioral.payday ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                <p className="text-sm text-muted-foreground max-w-[260px]">{t("stats.insights.payday_not_set_desc")}</p>
                <Button variant="outline" size="sm" asChild>
                  <a href="/settings?category=account">{t("stats.insights.payday_set_action")}</a>
                </Button>
              </div>
            ) : (
              <>
                <ChartContainer config={{ payday: { label: t("stats.insights.payday"), color: "hsl(var(--chart-2))" }, nonPayday: { label: t("stats.insights.off_payday"), color: "hsl(var(--chart-3))" } }} className="h-44 w-full">
                  <BarChart data={[{ name: "Avg", payday: behavioral.payday.payday.avg, nonPayday: behavioral.payday.nonPayday.avg }]} layout="vertical">
                    <CartesianGrid horizontal={false} strokeDasharray="3 3" opacity={0.3} />
                    <XAxis type="number" tickLine={false} axisLine={false} fontSize={11} />
                    <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="payday" fill="var(--color-payday)" radius={[0, 6, 6, 0]} />
                    <Bar dataKey="nonPayday" fill="var(--color-nonPayday)" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ChartContainer>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between"><span className="text-muted-foreground">{t("stats.insights.payday")}</span><span className="font-mono">{fmt(behavioral.payday.payday.total)} • {t("stats.insights.tx_count_avg", { count: behavioral.payday.payday.count, avg: fmt(behavioral.payday.payday.avg) })}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">{t("stats.insights.non_payday")}</span><span className="font-mono">{fmt(behavioral.payday.nonPayday.total)} • {t("stats.insights.tx_count_avg", { count: behavioral.payday.nonPayday.count, avg: fmt(behavioral.payday.nonPayday.avg) })}</span></div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Zap className="h-4 w-4" /> {t("stats.insights.emotional_spending")} <CardHelp text={t("stats.help.emotional")} /></CardTitle><CardDescription>{t("stats.insights.emotional_desc")}</CardDescription></CardHeader>
          <CardContent>
            {!behavioral ? <Skeleton className="h-64 w-full" /> : behavioral.emotionalSpending.length === 0 ? <p className="text-xs text-muted-foreground py-10 text-center">{t("stats.insights.no_emotional")}</p> : (
              <div className="space-y-2">
                <ChartContainer config={{ amount: { label: "Amount", color: "hsl(var(--chart-5))" } }} className="h-32 w-full">
                  <BarChart data={behavioral.emotionalSpending.slice(0, 5).map((e: any, i: number) => ({ name: `#${i + 1}`, amount: Number(e.amount) }))}>
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis hide />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="amount" fill="var(--color-amount)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ChartContainer>
                <div className="space-y-1 max-h-[140px] overflow-auto pr-1">
                  {behavioral.emotionalSpending.slice(0, 6).map((e: any, idx: number) => (
                    <div key={idx} className="flex justify-between text-xs border rounded px-2 py-1.5"><span>{e.date ? new Date(e.date).toLocaleString() : `#${idx + 1}`}</span><span className="font-mono">{fmt(Number(e.amount))}</span></div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-primary/20 bg-primary/[0.02]">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2"><HeartPulse className="h-4 w-4" /> {health ? t("stats.insights.financial_health", { score: health.overall }) : t("stats.insights.financial_health", { score: "—" })} <CardHelp text={t("stats.help.health")} /></CardTitle>
          <CardDescription>{t("stats.insights.health_desc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!health ? <Skeleton className="h-64 w-full" /> : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <ChartContainer config={{ A: { label: "Score", color: "hsl(var(--chart-1))" } }} className="h-64 w-full">
                  <RadarChart data={healthRadarData}>
                    <PolarGrid />
                    <PolarAngleAxis dataKey="subject" fontSize={12} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} fontSize={10} />
                    <Radar name="Score" dataKey="A" stroke="var(--color-A)" fill="var(--color-A)" fillOpacity={0.25} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                  </RadarChart>
                </ChartContainer>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { label: t("stats.insights.stability"), value: health.financialStabilityScore, icon: Shield },
                      { label: t("stats.insights.savings_consistency"), value: health.savingsConsistencyScore, icon: PiggyBank },
                      { label: t("stats.insights.expense_volatility"), value: health.expenseVolatilityScore, icon: Activity },
                      { label: t("stats.insights.budget_discipline"), value: health.budgetDisciplineScore, icon: Target },
                    ].map((s) => (
                      <div key={s.label} className="border rounded-lg p-3 bg-background">
                        <div className="flex items-center justify-between mb-1"><p className="text-xs text-muted-foreground leading-none">{s.label}</p><s.icon className="h-3.5 w-3.5 text-muted-foreground" /></div>
                        <p className="text-lg font-semibold">{s.value}/100</p>
                        <Progress value={s.value} className="h-1.5 mt-2" />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 border rounded-lg p-3 bg-background">
                    <div className="flex-1">
                      <p className="text-xs text-muted-foreground">{t("stats.insights.overall")}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <Progress value={health.overall} className="h-2 flex-1" />
                        <span className="font-mono font-semibold text-sm">{health.overall}/100</span>
                      </div>
                    </div>
                    {health.overall >= 75 ? <Badge className="bg-emerald-600">{t("stats.insights.healthy")}</Badge> : health.overall >= 50 ? <Badge variant="secondary">{t("stats.insights.stable")}</Badge> : <Badge variant="destructive">{t("stats.insights.at_risk")}</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{t("stats.insights.health_tip")}</p>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
