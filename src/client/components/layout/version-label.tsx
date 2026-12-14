import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { cn } from "@/client/lib/utils"

type Version = { version: string; update: { version: string; url: string } | null }

export const useVersion = () => useFetch<Version>("/api/version", { queryKey: ["version"] })

/** The running version (v0.2.2, a commit, or dev) and a link when a newer release is out. */
export function VersionLabel({ className }: { className?: string }) {
  const { t } = useTranslation("general")
  const { data } = useVersion()
  if (!data) return null

  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground", className)}>
      <span>{/^\d/.test(data.version) ? `v${data.version}` : data.version}</span>
      {data.update && (
        <a
          href={data.update.url}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-amber-600 underline-offset-2 hover:underline dark:text-amber-500"
        >
          {t("update_available", { version: data.update.version })}
        </a>
      )}
    </p>
  )
}
