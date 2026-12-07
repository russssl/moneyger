
import { createFileRoute, Navigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useAuth } from "@/client/hooks/use-auth"
import PagesHeader from "@/client/components/layout/pages-header"
import SavingsPageContent from "@/client/components/savings/savings-content"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import { AppLayout } from "@/client/components/app-layout"

export const Route = createFileRoute("/savings")({
  component: SavingsPage,
})

function SavingsPage() {
  const { data: session, isLoading: isPending } = useAuth()
  const { t } = useTranslation("finances")

  if (isPending) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <PageContainer>
          <PageHeading title={t("savings_title")} description={t("savings_description")} />
          <SavingsPageContent />
        </PageContainer>
      </div>
    </AppLayout>
  )
}
