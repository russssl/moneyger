import { useState } from "react"
import { useTranslation } from "react-i18next"
import Markdown from "react-markdown"
import { Modal, ModalBody, ModalContent, ModalDescription, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import { Button } from "@/client/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { type Release } from "@/client/lib/changelog"

export default function ChangelogModal({ releases, onClose }: { releases: Release[]; onClose: () => void }) {
  const { t } = useTranslation("general")
  const { t: tService } = useTranslation("service")
  const [version, setVersion] = useState(releases[0]?.version)
  const release = releases.find((r) => r.version === version)
  if (!release) return null

  return (
    <Modal open onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalContent>
        <ModalHeader>
          <ModalTitle>{t("whats_new")}</ModalTitle>
          <ModalDescription className="sr-only">{release.title}</ModalDescription>
        </ModalHeader>
        <Select value={release.version} onValueChange={setVersion}>
          <SelectTrigger aria-label={t("version")} className="w-full shrink-0 shadow-none [&>span]:truncate">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
            {releases.map((r) => <SelectItem key={r.version} value={r.version}>v{r.version}{r.title && ` · ${r.title}`}</SelectItem>)}
          </SelectContent>
        </Select>
        <ModalBody key={release.version} className="mt-3 break-words text-sm leading-relaxed sm:mt-0 sm:max-h-[50vh] [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-xs [&_h2:first-child]:mt-0 [&_h2]:mb-1.5 [&_h2]:mt-4 [&_h2]:font-semibold [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
          <Markdown>{release.body}</Markdown>
        </ModalBody>
        <ModalFooter>
          <Button onClick={onClose}>{tService("close")}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
