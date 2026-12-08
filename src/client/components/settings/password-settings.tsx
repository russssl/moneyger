import { useMemo, useState, useEffect } from "react"
import { Check, X } from "lucide-react"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/client/components/ui/card"
import { Label } from "@/client/components/ui/label"
import PasswordInput from "@/client/components/auth/password-input"
import LoadingButton from "@/client/components/common/loading-button"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { checkStrength, getStrengthText, getStrengthColor } from "@/client/hooks/passwordUtil"
import { useTranslation } from "react-i18next"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useMutation } from "@/client/hooks/use-api"
import { Button } from "@/client/components/ui/button"
import PasskeySettingsModal from "./passkey-settings-modal"
import { changePassword, passkey as passkeyClient } from "@/client/hooks/use-session"

interface PasswordSettingsProps {
  passwordExists?: boolean;
  [key: string]: any;
}

export default function PasswordSettings({ passwordExists, ...props }: PasswordSettingsProps) {
  const [oldPassword, setOldPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [error, setError] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordsMatch, setPasswordsMatch] = useState(false)

  const [openPasskeySettingsModal, setOpenPasskeySettingsModal] = useState(false)

  const {mutateAsync: registerPasswordMutation, isPending: isRegisteringPassword} = useMutation<any, any>("/api/user/setPassword");
  const [isPending, setPending] = useState(false)
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!newPassword) {
      setPasswordsMatch(true)
      return
    }
    setPasswordsMatch(newPassword === confirmPassword && (confirmPassword.length > 0 && newPassword.length > 0))
  }, [newPassword, confirmPassword])

  const strength = checkStrength(newPassword);
  const { t } = useTranslation("register_login");
  const { t: settingsT } = useTranslation("settings");
  const strengthScore = useMemo(() => {
    return strength.filter((req) => req.met).length;
  }, [strength]);

  const getPasskeys = async () => {
    const {data: passkeys, error} = await passkeyClient.listUserPasskeys();
    if (error) {
      return [];
    }
    return passkeys ?? [];
  }

  const savePassword = async () => {
    setError("")
    try {
      if (passwordExists) {
        setPending(true)
        const { error: failed } = await changePassword({ currentPassword: oldPassword, newPassword, revokeOtherSessions: true })
        if (failed) throw new Error(failed.message)
        await queryClient.invalidateQueries({ queryKey: ["sessions"] })
      } else await registerPasswordMutation({ password: newPassword, confirmPassword })
      setOldPassword("")
      setNewPassword("")
      setConfirmPassword("")
      toast.success(settingsT("password_updated_successfully"))
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t("failed_to_register_password"))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Card {...props}>
        <CardHeader>
          <CardTitle className="flex items-center">
            {passwordExists ? settingsT("password") : settingsT("set_password")}
          </CardTitle>
          <CardDescription>{passwordExists ? settingsT("password_description") : settingsT("set_password_description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <ErrorAlert error={error} />
          <div className="space-y-4">
            {passwordExists && (
              <div className="space-y-2">
                <Label htmlFor="current-password">{settingsT("current_password")}</Label>
                <PasswordInput password={oldPassword} setPassword={setOldPassword} placeholder={settingsT("current_password")} />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="new-password">{settingsT("new_password")}</Label>
              <PasswordInput password={newPassword} setPassword={setNewPassword} placeholder={settingsT("new_password")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">{settingsT("confirm_new_password")}</Label>
              <PasswordInput password={confirmPassword} setPassword={setConfirmPassword} placeholder={settingsT("confirm_new_password")} />
            </div>
            {newPassword && (
              <div>
                <div className="mb-4 mt-3 h-1 w-full overflow-hidden rounded bg-border" role="progressbar" aria-valuenow={strengthScore} aria-valuemin={0}
                  aria-valuemax={4} aria-label={settingsT("password_strength")}
                >
                  <div
                    className={`h-full ${getStrengthColor(strengthScore)} transition-all duration-500 ease-out`}
                    style={{ width: `${(strengthScore / 4) * 100}%` }}
                  ></div>
                </div>
                <p id="password-strength" className="mb-2 text-sm font-medium text-foreground">
                  {t(getStrengthText(strengthScore))}. {t("must_contain")}:
                </p>
                <ul className="space-y-1.5" aria-label="Password requirements">
                  <>
                    {strength.map((req, index) => (
                      <li key={index} className="flex items-center gap-2">
                        {req.met ? (
                          <Check size={16} className="text-positive" aria-hidden="true" />
                        ) : (
                          <X size={16} className="text-muted-foreground/80 text-negative" aria-hidden="true" />
                        )}
                        <span className={`text-xs ${req.met ? "text-positive" : "text-muted-foreground"}`}>
                          {t(req.text)}
                          <span className="sr-only">
                            {req.met ? settingsT("requirement_met") : settingsT("requirement_not_met")}
                          </span>
                        </span>
                      </li>
                    ))}
                    {/* passwords match */}
                    <li className="flex items-center gap-2">
                      {passwordsMatch ? (
                        <Check size={16} className="text-positive" aria-hidden="true" />
                      ) : (
                        <X size={16} className="text-muted-foreground/80 text-negative" aria-hidden="true" />
                      )}
                      <span className={`text-xs ${passwordsMatch ? "text-positive" : "text-muted-foreground"}`}>{settingsT("passwords_match")}</span>
                    </li>
                  </>
                </ul>
              </div>
            )}
          </div>
        </CardContent>
        <CardFooter>
          <LoadingButton
            variant="default"
            className="w-full sm:w-auto"
            onClick={() => void savePassword()}
            loading={isPending || isRegisteringPassword}
            disabled={!passwordsMatch || !newPassword || isPending || isRegisteringPassword || (passwordExists && !oldPassword)}
          >{settingsT("update_password")}
          </LoadingButton>
        </CardFooter>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
          <div className="space-y-1.5">
            <CardTitle>{settingsT("passkey_settings")}</CardTitle>
            <CardDescription>{settingsT("manage_passkeys_description")}</CardDescription>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => setOpenPasskeySettingsModal(true)}>
            {settingsT("manage")}
          </Button>
        </CardHeader>
      </Card>
      <PasskeySettingsModal open={openPasskeySettingsModal} onOpenChange={setOpenPasskeySettingsModal} getPasskeys={getPasskeys} />
    </>
  )
}