import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useAuth } from "@/client/hooks/use-auth"
import { QuickActions } from "@/client/components/dashboard/quick-actions/quick-actions"
import ShortcutAdd from "@/client/components/dashboard/shortcut-add"
import PagesHeader from "@/client/components/layout/pages-header"
import TotalBalance from "@/client/components/wallets/total-balance"
import { TransactionList } from "@/client/components/transactions/transaction-list"
import NetWorthChart from "@/client/components/stats/net-worth-chart"
import IncomeExpenseChart from "@/client/components/stats/income-expense-chart"
import { Navigate } from "@tanstack/react-router"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import FlowChart from "@/client/components/stats/flow-chart"
import BudgetsCard from "@/client/components/budgets/budgets-card"
import UpcomingCard from "@/client/components/recurring/upcoming-card"
import { AppLayout } from "@/client/components/app-layout"

export const Route = createFileRoute("/dashboard")({
  component: DashboardPage,
})

function DashboardPage() {
  const { data: session, isLoading } = useAuth()
  const { t: tBreadcrumbs } = useTranslation("breadcrumbs")

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <ShortcutAdd />
        <PageContainer>
          <PageHeading
            title={tBreadcrumbs("dashboard")}
            actions={<QuickActions className="hidden sm:flex" />}
          />

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5"><TotalBalance /></div>
            <div className="lg:col-span-7"><TransactionList /></div>
            <div className="min-w-0 lg:col-span-12"><FlowChart /></div>
            <BudgetsCard className="lg:col-span-12" />
            <UpcomingCard className="lg:col-span-12" />
            <div className="flex lg:col-span-6"><NetWorthChart className="w-full" /></div>
            <div className="flex lg:col-span-6"><IncomeExpenseChart className="w-full" /></div>
          </section>
        </PageContainer>
      </div>
    </AppLayout>
  )
}
