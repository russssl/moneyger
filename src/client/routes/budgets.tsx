import { createFileRoute, Navigate } from "@tanstack/react-router"
import { Plus, Target } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppLayout } from "@/client/components/app-layout"
import BudgetForm from "@/client/components/budgets/budget-form"
import { BudgetRows, money, useBudgets, type BudgetItem } from "@/client/components/budgets/budget-rows"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { NoItems } from "@/client/components/common/no-items"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import PagesHeader from "@/client/components/layout/pages-header"
import { Button } from "@/client/components/ui/button"
import { Skeleton } from "@/client/components/ui/skeleton"
import { useAuth } from "@/client/hooks/use-auth"

export const Route = createFileRoute("/budgets")({
  component: BudgetsPage,
})

function BudgetsPage() {
  const { data: session, isLoading } = useAuth()

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <BudgetsContent />
      </div>
    </AppLayout>
  )
}

function BudgetsContent() {
  const { t } = useTranslation("budgets")
  const { data, isLoading, error } = useBudgets()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<BudgetItem>()

  const set = data?.items.filter((item) => item.amount !== null).sort((a, b) => b.spent / b.amount! - a.spent / a.amount!) ?? []
  const unbudgeted = data?.items.filter((item) => item.amount === null).reduce((sum, item) => sum + item.spent, 0) ?? 0
  const limit = set.reduce((sum, item) => sum + item.amount!, 0)
  const spent = set.reduce((sum, item) => sum + item.spent, 0)

  const create = () => { setEditing(undefined); setOpen(true) }

  return (
    <PageContainer>
      <PageHeading title={t("title")} actions={<Button size="sm" onClick={create}><Plus className="mr-1.5 h-4 w-4" />{t("new")}</Button>} />
      {error ? (
        <ErrorAlert error={error} />
      ) : isLoading || !data ? (
        <Skeleton className="h-48 w-full" />
      ) : !set.length ? (
        <NoItems icon={Target} title={t("empty")} description={t("empty_description")} button={{ text: t("new"), onClick: create }} />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <p className="font-mono text-4xl font-medium tracking-tight">{money(spent, data.currency)}</p>
            <p className="text-sm text-muted-foreground">{t("summary", { limit: money(limit, data.currency), days: data.daysInMonth - data.day })}</p>
          </div>
          <div className="border-t-2 border-foreground/80">
            <BudgetRows items={set} data={data} onEdit={(item) => { setEditing(item); setOpen(true) }} />
          </div>
          {unbudgeted > 0 && <p className="text-sm text-muted-foreground">{t("unbudgeted", { amount: money(unbudgeted, data.currency) })}</p>}
        </>
      )}
      {data && <BudgetForm open={open} onOpenChange={setOpen} data={data} editing={editing} />}
    </PageContainer>
  )
}
