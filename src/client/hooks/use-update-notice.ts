import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { useVersion } from "@/client/components/layout/version-label"

// Outside the hook: every page mounts its own layout, and the version to compare with is the one this tab started on
let loaded: string | undefined

export function useUpdateNotice() {
  const { t } = useTranslation("general")
  const { data } = useVersion()

  useEffect(() => {
    if (!data) return
    loaded ??= data.version
    if (data.version === loaded) return
    toast(t("new_version"), { id: "new-version", duration: Infinity, action: { label: t("reload"), onClick: () => window.location.reload() } })
  }, [data, t])
}
