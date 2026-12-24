
import { createFileRoute, useLocation } from "@tanstack/react-router"
import ResetPasswordForm from "@/client/components/auth/reset-password-form"
import { PublicLayout } from "@/client/components/public-layout"
import { useTranslation } from "react-i18next"

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { t } = useTranslation("register_login")
  const location = useLocation()
  const searchParams = new URLSearchParams(location.search)
  const token = searchParams.get("token")

  if (!token) {
    return (
      <PublicLayout>
        <div className="h-screen flex items-center justify-center overflow-hidden">
          {t("reset_link_invalid")}
        </div>
      </PublicLayout>
    )
  }

  return (
    <PublicLayout>
      <div className="fixed inset-0 flex items-center justify-center p-4 overflow-hidden">
        <ResetPasswordForm token={token} />
      </div>
    </PublicLayout>
  )
}
