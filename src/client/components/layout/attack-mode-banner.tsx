
import { useEffect, useState, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/client/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog"

export function AttackModeBanner() {
  const { t } = useTranslation("general")
  const [isUnderAttack, setIsUnderAttack] = useState(false)
  const [isChecking, setIsChecking] = useState(false)

  const checkAttackStatus = useCallback(async () => {
    try {
      setIsChecking(true)
      const response = await fetch("/api/healthcheck")
      const data = await response.json()
      
      if (data.code === "under_attack") {
        setIsUnderAttack(true)
      } else {
        setIsUnderAttack(false)
      }
    } catch {
      setIsUnderAttack(false)
    } finally {
      setIsChecking(false)
    }
  }, [])

  useEffect(() => {
    void checkAttackStatus()
  }, [checkAttackStatus])

  useEffect(() => {
    const handleApiError = () => setIsUnderAttack(true)

    window.addEventListener("under-attack", handleApiError)
    return () => window.removeEventListener("under-attack", handleApiError)
  }, [])

  useEffect(() => {
    if (!isUnderAttack) return

    const interval = setInterval(() => {
      void checkAttackStatus()
    }, 60000)

    return () => clearInterval(interval)
  }, [isUnderAttack, checkAttackStatus])

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isUnderAttack) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
    }
  }, [isUnderAttack])

  return (
    <Dialog open={isUnderAttack} onOpenChange={() => {
      // Prevent closing - modal should only close when attack is resolved
    }}>
      <DialogContent 
        className="sm:max-w-[500px] border-2 border-destructive z-[10000] [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="h-6 w-6 text-negative" />
            </div>
            <DialogTitle className="text-2xl font-bold text-negative">
              {t("unavailable_title")}
            </DialogTitle>
          </div>
        </DialogHeader>
        <div className="pt-4">
          <DialogDescription asChild>
            <span className="text-base text-foreground mb-4 block">
              {t("unavailable_description")}
            </span>
          </DialogDescription>
          <div className="flex flex-col gap-2 mt-4">
            <Button
              variant="default"
              size="lg"
              onClick={checkAttackStatus}
              disabled={isChecking}
              className="w-full"
            >
              {isChecking ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  {t("unavailable_checking")}
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  {t("unavailable_check")}
                </>
              )}
            </Button>
            <p className="text-sm text-muted-foreground text-center mt-2">
              {t("unavailable_hint")}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

