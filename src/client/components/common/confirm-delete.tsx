import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import LoadingButton from "@/client/components/common/loading-button"
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import { Button } from "@/client/components/ui/button"

type Options = {
  title: string
  description?: string
  /** Throw to keep the dialog open; the message is shown to the user */
  onConfirm: () => Promise<unknown>
}

/** Every delete asks first, in the same dialog. Render `dialog` once, call `ask` from the delete button. */
export function useConfirmDelete(): { ask: (options: Options) => void; dialog: ReactNode } {
  const { t } = useTranslation("general")
  const [options, setOptions] = useState<Options>()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)

  const close = () => { if (!pending) setOpen(false) }

  const confirm = async () => {
    setPending(true)
    try {
      await options?.onConfirm()
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("error"))
    }
    setPending(false)
  }

  const dialog = (
    <Modal open={open} onOpenChange={(next) => { if (!next) close() }}>
      <ModalContent>
        <ModalHeader><ModalTitle>{options?.title}</ModalTitle></ModalHeader>
        {options?.description && <ModalBody><p className="break-words text-sm">{options.description}</p></ModalBody>}
        <ModalFooter className="flex flex-row justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={close}>{t("cancel")}</Button>
          <LoadingButton variant="destructive" loading={pending} onClick={() => void confirm()}>{t("delete")}</LoadingButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )

  return { ask: (next) => { setOptions(next); setOpen(true) }, dialog }
}
