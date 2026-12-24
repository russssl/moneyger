
import { Button } from "@/client/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import { ArrowLeft } from "lucide-react"
import LoadingButton from "@/client/components/common/loading-button"
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { requestPasswordReset } from "@/client/hooks/use-session";
import { ErrorAlert } from "@/client/components/common/error-alert"
import { useToast } from "@/client/hooks/use-toast"
import { useNavigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

export default function SendResetPasswordEmailForm() {
  const { t } = useTranslation("register_login");
  const navigate = useNavigate()
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const { toast } = useToast()

  const handleSubmit = async () => {
    try {
      // Basic email validation
      if (!email?.includes("@")) {
        setError(t("email_invalid"))
        return
      }

      setIsLoading(true)
      setError(null) // Clear previous errors
      const { error } = await requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      })
      if (error) {
        setError(error.message ?? t("reset_link_failed"))
        return
      }
      toast({
        title: t("reset_link_sent"),
        description: t("reset_link_sent_description"),
        variant: "success",
      })
      void navigate({ to: "/login" })
    } catch (error) {
      console.error(error)
      setError(t("reset_link_failed"))
    } finally {
      setIsLoading(false)
    }
  }
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-2xl font-bold">{t("reset_password")}</CardTitle>
        <CardDescription>
          {t("reset_link_description")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ErrorAlert error={error} className="mb-4"/>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault()
          await handleSubmit()
        }}>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="email">{t("email")}</Label>
              <Button variant="link" className="text-sm" asChild>
                <Link to="/login" className="px-0">
                  <ArrowLeft className="h-4 w-4" />
                  {t("back_to_login")}
                </Link>
              </Button>
            </div>
            <Input
              id="email"
              type="email"
              placeholder={t("enter_your_email")}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <LoadingButton loading={isLoading} className="w-full" type="submit">
            {t("send_reset_link")}
          </LoadingButton>
        </form>
      </CardContent>
    </Card>
  )
}