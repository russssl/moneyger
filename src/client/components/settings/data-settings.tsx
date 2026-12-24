import { useQueryClient } from "@tanstack/react-query"
import { Download, Upload } from "lucide-react"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import LoadingButton from "@/client/components/common/loading-button"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import { decrypt, encrypt, isEncrypted } from "@/client/lib/backup-crypto"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/client/components/ui/card"
import { errorText } from "@/client/lib/errors"

type Result = { added: number; skipped: number; wallets: number; categories: number }

export default function DataSettings() {
  const { t } = useTranslation("settings")
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportPass, setExportPass] = useState("")
  // An encrypted file waiting for its passphrase
  const [locked, setLocked] = useState<{ bytes: Uint8Array; name: string }>()
  const [importPass, setImportPass] = useState("")
  const [outcome, setOutcome] = useState<{ result?: Result; error?: string }>({})

  const send = async (csv: string) => {
    setImporting(true)
    setOutcome({})
    try {
      const response = await fetch("/api/data/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      })
      const body = (await response.json()) as Result
      if (!response.ok) throw new Error(errorText(body))
      setOutcome({ result: body })
      await queryClient.invalidateQueries()
    } catch (error) {
      const message = error instanceof Error ? error.message : t("import_failed")
      setOutcome({ error: message })
      toast.error(message)
    } finally {
      setImporting(false)
    }
  }

  const importFile = async (file: File) => {
    setOutcome({})
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (isEncrypted(bytes)) {
      setLocked({ bytes, name: file.name })
      setImportPass("")
    } else {
      setLocked(undefined)
      await send(new TextDecoder().decode(bytes))
    }
  }

  const unlock = async () => {
    if (!locked) return
    let csv: string
    try {
      csv = await decrypt(locked.bytes, importPass)
    } catch {
      setOutcome({ error: t("wrong_passphrase") })
      return
    }
    setLocked(undefined)
    await send(csv)
  }

  const download = async () => {
    setExporting(true)
    try {
      const response = await fetch("/api/data/export")
      if (!response.ok) throw new Error(t("export_failed"))
      const csv = await response.text()
      const day = new Date().toISOString().slice(0, 10)
      const protectedFile = exportPass.length > 0
      const blob = protectedFile
        ? new Blob([(await encrypt(csv, exportPass)) as BlobPart], { type: "application/octet-stream" })
        : new Blob([csv], { type: "text/csv" })
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = `moneyger-${day}.${protectedFile ? "csv.enc" : "csv"}`
      link.click()
      URL.revokeObjectURL(link.href)
      setExportPass("")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("export_failed"))
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("export_data")}</CardTitle>
          <CardDescription>{t("export_description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="export-passphrase">{t("passphrase")}</Label>
            <Input
              id="export-passphrase"
              type="password"
              autoComplete="new-password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void download() }}
            />
            <p className="text-xs text-muted-foreground">{exportPass ? t("passphrase_warning") : t("passphrase_hint")}</p>
          </div>
          <LoadingButton variant="outline" loading={exporting} onClick={() => void download()}>
            <Download className="mr-2 h-4 w-4" />{exportPass ? t("download_encrypted") : t("download_csv")}
          </LoadingButton>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("import_data")}</CardTitle>
          <CardDescription>{t("import_description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <input
            ref={input}
            type="file"
            accept=".csv,.enc,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              // So choosing the same file again still counts
              e.target.value = ""
              if (file) void importFile(file)
            }}
          />
          <LoadingButton variant="outline" loading={importing} onClick={() => input.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />{t("choose_file")}
          </LoadingButton>
          {locked && (
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor="import-passphrase">{t("passphrase_for", { name: locked.name })}</Label>
              <div className="flex gap-2">
                <Input
                  id="import-passphrase"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  value={importPass}
                  onChange={(e) => setImportPass(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && importPass) void unlock() }}
                />
                <LoadingButton loading={importing} disabled={!importPass} onClick={() => void unlock()}>{t("unlock")}</LoadingButton>
              </div>
            </div>
          )}
          {outcome.result && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("import_done", outcome.result)}
            </p>
          )}
          {outcome.error && <p role="alert" className="border-l-2 border-destructive pl-3 text-sm">{outcome.error}</p>}
        </CardContent>
      </Card>
    </>
  )
}
