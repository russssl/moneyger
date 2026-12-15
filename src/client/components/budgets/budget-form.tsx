import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import LoadingButton from "@/client/components/common/loading-button"
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import { useConfirmDelete } from "@/client/components/common/confirm-delete"
import { Button } from "@/client/components/ui/button"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { useMutation } from "@/client/hooks/use-api"
import { money, type BudgetItem, type Budgets } from "./budget-rows"

/** Creates a budget, or edits `editing`. */
export default function BudgetForm({ open, onOpenChange, data, editing }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  data: Budgets
  editing?: BudgetItem
}) {
  const { t } = useTranslation("budgets")
  const { t: tGeneral } = useTranslation("general")
  const [categoryId, setCategoryId] = useState("")
  const [amount, setAmount] = useState("")
  const save = useMutation<{ categoryId: string; amount: number }, unknown>("/api/budgets", "PUT", { invalidates: [["budgets"]] })
  const { ask, dialog } = useConfirmDelete()
  const remove = useMutation<{ id: string }, unknown>((input) => `/api/budgets/${input.id}`, "DELETE", { invalidates: [["budgets"]] })

  useEffect(() => {
    if (!open) return
    setCategoryId(editing?.categoryId ?? "")
    setAmount(editing?.amount ? String(editing.amount) : "")
  }, [open, editing])

  const choices = data.items.filter((item) => item.amount === null || item.categoryId === editing?.categoryId)
  const chosen = data.items.find((item) => item.categoryId === categoryId)

  const run = async (action: Promise<unknown>) => {
    try {
      await action
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tGeneral("error"))
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent>
        <ModalHeader><ModalTitle>{editing ? t("edit") : t("new")}</ModalTitle></ModalHeader>
        <ModalBody className="space-y-4">
          <div className="space-y-1.5">
            <Label>{tGeneral("category")}</Label>
            <Select value={categoryId} onValueChange={setCategoryId} disabled={!!editing}>
              <SelectTrigger className="w-full"><SelectValue placeholder={tGeneral("category")} /></SelectTrigger>
              <SelectContent>
                {choices.map((item) => <SelectItem key={item.categoryId} value={item.categoryId}>{item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="budget-amount">{t("monthly_limit", { currency: data.currency })}</Label>
            <Input id="budget-amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {chosen?.average != null && (
              <button type="button" className="text-xs text-muted-foreground underline underline-offset-4" onClick={() => setAmount(String(Math.ceil(chosen.average!)))}>
                {t("use_average", { amount: money(chosen.average, data.currency) })}
              </button>
            )}
          </div>
        </ModalBody>
        <ModalFooter className="flex flex-row justify-end gap-2">
          {editing?.budgetId && (
            <Button variant="outline" className="mr-auto text-negative hover:text-negative" disabled={remove.isPending} onClick={() => ask({ title: t("delete_title"), description: editing.name, onConfirm: async () => { await remove.mutateAsync({ id: editing.budgetId! }); onOpenChange(false) } })}>
              {t("remove")}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tGeneral("cancel")}</Button>
          <LoadingButton loading={save.isPending} disabled={!categoryId || !(Number(amount) > 0) || save.isPending} onClick={() => void run(save.mutateAsync({ categoryId, amount: Number(amount) }))}>
            {tGeneral("save")}
          </LoadingButton>
        </ModalFooter>
      </ModalContent>
      {dialog}
    </Modal>
  )
}
