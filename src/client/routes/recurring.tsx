import { createFileRoute, Navigate } from "@tanstack/react-router"
import { Plus, Repeat } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppLayout } from "@/client/components/app-layout"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { NoItems } from "@/client/components/common/no-items"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import PagesHeader from "@/client/components/layout/pages-header"
import RecurringForm from "@/client/components/recurring/recurring-form"
import { RecurringRows, useRecurring } from "@/client/components/recurring/recurring-rows"
import { Button } from "@/client/components/ui/button"
import { Card, CardContent } from "@/client/components/ui/card"
import { Skeleton } from "@/client/components/ui/skeleton"
import { useAuth } from "@/client/hooks/use-auth"

export const Route = createFileRoute("/recurring")({
  component: RecurringPage,
})

function RecurringPage() {
  const { data: session, isLoading } = useAuth()

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <RecurringContent />
      </div>
    </AppLayout>
  )
}

function RecurringContent() {
  const { t } = useTranslation("recurring")
  const [open, setOpen] = useState(false)
  const { data, isLoading, error } = useRecurring()

  return (
    <PageContainer>
      <PageHeading
        title={t("title")}
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />{t("new")}</Button>}
      />
      {error ? (
        <ErrorAlert error={error} />
      ) : isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : data?.length ? (
        <Card><CardContent><RecurringRows items={data} manage /></CardContent></Card>
      ) : (
        <NoItems icon={Repeat} title={t("empty")} description={t("empty_description")} button={{ text: t("new"), onClick: () => setOpen(true) }} />
      )}
      <RecurringForm open={open} onOpenChange={setOpen} />
    </PageContainer>
  )
}
