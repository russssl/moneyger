import { useState } from "react";
import PasswordsInput from "./passwords-input";
import { Card, CardHeader, CardTitle, CardContent } from "@/client/components/ui/card";
import LoadingButton from "@/client/components/common/loading-button";
import { resetPassword } from "@/client/hooks/use-session";
import { Button } from "@/client/components/ui/button";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import {ErrorAlert} from "@/client/components/common/error-alert";
import { useToast } from "@/client/hooks/use-toast";
import { useNavigate } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

export default function ResetPasswordForm({ token }: { token: string }) {
  const { t } = useTranslation("register_login")
  const navigate = useNavigate()
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const { toast } = useToast();
  const handleSubmit = async () => {
    try {
      setIsLoading(true)
      const { error } = await resetPassword({
        newPassword: password,
        token,
      })
      if (error) {
        setError(error.message ?? t("reset_failed"))
        return;
      }
      toast({
        title: t("reset_done"),
        description: t("reset_done_description"),
        variant: "success",
      })
      void navigate({ to: "/login" })
    } catch (error) {
      console.error(error)
      setError(t("reset_failed"))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="flex justify-between items-center">
          <div>{t("reset_password")}</div>
          <Button variant="link" className="text-sm px-0" asChild>
            <Link to="/login" className="px-0">
              <ArrowLeft className="h-4 w-4" />
              {t("back_to_login")}
            </Link>
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ErrorAlert error={error} className="mb-4"/>
        <PasswordsInput setPassword={setPassword} />
        <LoadingButton variant="success" loading={isLoading} className="w-full mt-4" type="submit" onClick={handleSubmit}>
          {t("reset_password")}
        </LoadingButton>
      </CardContent>
    </Card>
  )
}