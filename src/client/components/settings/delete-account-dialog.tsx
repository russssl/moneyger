
import { useState, useEffect } from "react"
import { Button } from "@/client/components/ui/button"
import { Modal, ModalContent, ModalDescription, ModalFooter, ModalHeader, ModalTitle, ModalTrigger, ModalBody } from "@/client/components/common/modal"
import { Alert, AlertDescription, AlertTitle } from "@/client/components/ui/alert"
import { AlertTriangle } from "lucide-react"
import { Input } from "@/client/components/ui/input"
import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { deleteUser } from "@/client/hooks/use-session"
import PasswordInput from "@/client/components/auth/password-input"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useNavigate } from "@tanstack/react-router"
import LoadingButton from "@/client/components/common/loading-button"

export default function DeleteAccountDialog() {
  const { t } = useTranslation("settings")
  const { t: tService } = useTranslation("service")
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [confirmationText, setConfirmationText] = useState("")

  const [password, setPassword] = useState("")
  const [pending, setPending] = useState(false)
  const queryClient = useQueryClient()
  // Every sign-in method; with a password it confirms the deletion
  const { data: accounts } = useFetch<{ providerId: string }[]>(open ? "/api/user/accounts" : null, { queryKey: ["accounts", "all"], query: { providerId: "none" } })
  const hasPassword = !!accounts?.some((a) => a.providerId === "credential")

  const confirmationWord = t("delete_account_confirmation_word")
  const isConfirmed = confirmationText === confirmationWord && !!accounts && (!hasPassword || !!password)

  useEffect(() => {
    if (!open) {
      setConfirmationText("")
      setPassword("")
    }
  }, [open])

  const handleDelete = async () => {
    if (!isConfirmed) {
      return
    }
    setPending(true)
    try {
      const { error } = await deleteUser(hasPassword ? { password } : {})
      if (error) throw new Error(error.code === "SESSION_EXPIRED" ? t("delete_account_sign_in_again") : error.message)
      queryClient.clear()
      toast.success(t("delete_account_success") || "Account deleted successfully")
      setOpen(false)
      setConfirmationText("")
      void navigate({ to: "/login" })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("unknown_error") || "Failed to delete account")
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal open={open} onOpenChange={setOpen}>
      <ModalTrigger asChild>
        <Button variant="destructive">{t("delete_account")}</Button>
      </ModalTrigger>
      <ModalContent>
        <ModalHeader>
          <ModalTitle>{t("delete_account_confirm_title")}</ModalTitle>
          <ModalDescription>
            {t("delete_account_confirm_description")}
          </ModalDescription>
        </ModalHeader>
        <ModalBody>
          <div className="space-y-4">
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t("delete_account_warning")}</AlertTitle>
              <AlertDescription>
                {t("delete_account_warning_description")}
              </AlertDescription>
            </Alert>
            {hasPassword && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{t("current_password")}</label>
                <PasswordInput password={password} setPassword={setPassword} placeholder={t("current_password")} />
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t("delete_account_confirmation_label")}
              </label>
              <Input
                placeholder={confirmationWord}
                value={confirmationText}
                onChange={(e) => setConfirmationText(e.target.value)}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t("delete_account_confirmation_hint")}
              </p>
            </div>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending} className="w-full sm:w-auto">
            {tService("cancel")}
          </Button>
          <LoadingButton
            loading={pending}
            onClick={handleDelete}
            disabled={!isConfirmed || pending}
            variant="destructive"
            className="w-full sm:w-auto"
          >
            {t("delete_account")}
          </LoadingButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
