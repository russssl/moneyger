import { Download } from "lucide-react"
import { useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { installPrompt, isInstalled, isIos, subscribeToInstall } from "@/client/lib/install-prompt"

export default function InstallApp() {
  const { t } = useTranslation("settings")
  const prompt = useSyncExternalStore(subscribeToInstall, installPrompt)

  if (isInstalled() || (!prompt && !isIos())) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("install_title")}</CardTitle>
        <CardDescription>{t("install_description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {prompt ? (
          <Button variant="outline" onClick={() => void prompt.prompt()}><Download className="mr-1.5 h-4 w-4" />{t("install_button")}</Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t("install_ios")}</p>
        )}
      </CardContent>
    </Card>
  )
}
