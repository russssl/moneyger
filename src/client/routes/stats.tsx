import { Segmented } from "@/client/components/ui/segmented"
import { createFileRoute, Navigate } from "@tanstack/react-router"
import { DateTime } from "luxon"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppLayout } from "@/client/components/app-layout"
import BudgetHistory from "@/client/components/budgets/budget-history"
import BudgetsCard from "@/client/components/budgets/budgets-card"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import PagesHeader from "@/client/components/layout/pages-header"
import Categories from "@/client/components/stats/categories"
import FlowChart from "@/client/components/stats/flow-chart"
import Habits from "@/client/components/stats/habits"
import HealthSection from "@/client/components/stats/health"
import Months from "@/client/components/stats/months"
import NetWorthChart from "@/client/components/stats/net-worth-chart"
import RecurringCard from "@/client/components/stats/recurring-card"
import { DateRangePicker } from "@/client/components/ui/date-range-picker"
import WalletSelect from "@/client/components/wallets/wallet-select"
import { useAuth } from "@/client/hooks/use-auth"
import { useFetch } from "@/client/hooks/use-api"
import { cn } from "@/client/lib/utils"
import { type Wallet } from "@/server/db/wallet"

export const Route = createFileRoute("/stats")({
  component: StatsPage,
})

const PRESETS = [1, 3, 6, 12] as const

function StatsPage() {
  const { data: session, isLoading } = useAuth()
  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <Stats />
      </div>
    </AppLayout>
  )
}

function Stats() {
  const { t } = useTranslation("finances")
  const { t: tGeneral } = useTranslation("general")
  const [months, setMonths] = useState<(typeof PRESETS)[number] | null>(6)
  const [custom, setCustom] = useState<{ from: Date; to: Date }>()
  const [walletId, setWalletId] = useState("all")
  const { data: wallets } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })
  const { data: user } = useFetch<{ currency?: string }>("/api/user/me", { queryKey: ["user", "me"] })
  const currency = user?.currency ?? "USD"

  // Whole days, so the dates (and the queries) don't change on every render
  const today = DateTime.now().endOf("day")
  const from = months || !custom ? today.startOf("month").minus({ months: (months ?? 6) - 1 }) : DateTime.fromJSDate(custom.from).startOf("day")
  const to = months || !custom ? today : DateTime.fromJSDate(custom.to).endOf("day")
  const wallet = walletId === "all" ? undefined : walletId
  // Within one month, anything drawn per month would be a single column
  const oneMonth = from.hasSame(to, "month")
  const thisMonth = oneMonth && from.hasSame(today, "month")
  const range = { from: from.toJSDate(), to: to.toJSDate(), walletId: wallet }
  // The same stretch just before, so a month that is half over is compared with half a month
  const shift = months ? { months } : { days: Math.ceil(to.diff(from, "days").days) }
  const before = { from: from.minus(shift).toJSDate(), to: to.minus(shift).toJSDate(), walletId: wallet }

  return (
    <PageContainer>
      <PageHeading title={t("statistics")} />

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Segmented
          value={months ?? "custom"}
          onChange={(value) => setMonths(value === "custom" ? null : value)}
          options={[
            ...PRESETS.map((m) => ({ value: m, label: m === 1 ? t("stats.page.this_month") : t("stats.page.months", { count: m }) })),
            { value: "custom" as const, label: t("stats.page.custom") },
          ]}
        />
        {months === null && (
          <div className="sm:w-72">
            <DateRangePicker value={custom} onValueChange={(picked) => picked?.from && picked.to && setCustom({ from: picked.from, to: picked.to })} />
          </div>
        )}
        <div className="sm:ml-auto sm:w-56">
          <WalletSelect allLabel={tGeneral("all_wallets")} wallets={wallets ?? []} value={walletId} onSelect={setWalletId} />
        </div>
      </div>

      <Months range={range} daily={oneMonth} />
      <div className={cn("grid grid-cols-1 gap-8", !oneMonth && "lg:grid-cols-2")}>
        <Categories range={range} before={before} currency={currency} oneMonth={oneMonth} />
        {/* Always the last 12 months, so it has no place in a one-month view */}
        {!oneMonth && <NetWorthChart />}
      </div>
      <FlowChart from={range.from} to={range.to} walletId={wallet} />
      {/* Budgets cover every wallet, so they are only shown unfiltered */}
      {!wallet && !oneMonth && <BudgetHistory from={range.from} to={range.to} />}
      {!wallet && thisMonth && <BudgetsCard />}
      <RecurringCard from={range.from} to={range.to} walletId={wallet} />
      <Habits range={range} currency={currency} />
      {!oneMonth && <HealthSection walletId={wallet} />}
    </PageContainer>
  )
}
