import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Modal, ModalBody, ModalContent, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import { type Forecast } from "./types"
import { money, shortDate } from "./wallet-lane"

/** "How far off is it usually?" in money, with the past months behind it. */
export default function Accuracy({ forecast }: { forecast: Forecast }) {
  const { t } = useTranslation("timeline")
  const [open, setOpen] = useState(false)
  const months = forecast.accuracy
  if (!months.length) return null

  // The middle miss, so one odd month doesn't set the figure
  const misses = months.map((m) => Math.abs(m.actual - m.predicted)).sort((a, b) => a - b)
  const usual = misses[Math.floor(misses.length / 2)]!

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-left text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
        {t("usually_off", { amount: money(usual, forecast.currency) })}
      </button>
      <Modal open={open} onOpenChange={setOpen}>
        <ModalContent>
          <ModalHeader><ModalTitle>{t("past_months")}</ModalTitle></ModalHeader>
          <ModalBody>
            <p className="mb-2 text-sm text-muted-foreground">{t("past_months_note")}</p>
            <ul className="pr-3">
              {[...months].reverse().map((m) => {
                const difference = m.actual - m.predicted
                return (
                  <li key={m.date} className="border-b py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium">{shortDate(m.date)}</span>
                      <span className="text-sm">
                        {Math.abs(difference) < 1
                          ? t("exact")
                          : t(difference > 0 ? "more" : "less", { amount: money(Math.abs(difference), forecast.currency) })}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {t("said_had", { said: money(m.predicted, forecast.currency), had: money(m.actual, forecast.currency) })}
                    </p>
                  </li>
                )
              })}
            </ul>
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  )
}
