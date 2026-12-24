import { useTranslation } from "react-i18next"
import { useOpenChangelog } from "@/client/components/changelog/changelog-provider"
import { DropdownMenuItem } from "@/client/components/ui/dropdown-menu"
import { useVersion } from "@/client/hooks/use-version"

export function VersionLabel() {
  const { t } = useTranslation("general")
  const { data } = useVersion()
  const openChangelog = useOpenChangelog()
  if (!data) return null

  return (
    <>
      <DropdownMenuItem onSelect={openChangelog} className="justify-between text-xs text-muted-foreground">
        <span>{/^\d/.test(data.version) ? `v${data.version}` : data.version}</span>
        <span>{t("whats_new")}</span>
      </DropdownMenuItem>
      {data.update && (
        <DropdownMenuItem asChild className="text-xs font-medium text-amber-600 dark:text-amber-500">
          <a href={data.update.url} target="_blank" rel="noopener noreferrer">
            {t("update_available", { version: data.update.version })}
          </a>
        </DropdownMenuItem>
      )}
    </>
  )
}
