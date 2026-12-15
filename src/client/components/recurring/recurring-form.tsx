import { DateTime } from "luxon"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { LEDGER_KEYS } from "@/client/lib/ledger"
import DatePicker from "@/client/components/common/date-picker"
import AddonInput from "@/client/components/common/addon-input"
import LoadingButton from "@/client/components/common/loading-button"
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import CategorySelect from "@/client/components/transactions/category-select"
import WalletSelect from "@/client/components/wallets/wallet-select"
import { Button } from "@/client/components/ui/button"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { Switch } from "@/client/components/ui/switch"
import { currencies } from "@/client/hooks/currencies"
import { useFetch, useMutation } from "@/client/hooks/use-api"
import { type Recurring, type RecurringItem } from "@/server/db/recurring"
import { type Wallet } from "@/server/db/wallet"

export type RecurringDraft = {
  type?: Recurring["type"]
  walletId?: string
  categoryId?: string
  amount?: string
  description?: string
  startDate?: string
}

function Choice({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full"><SelectValue placeholder={label} /></SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

export default function RecurringForm({ open, onOpenChange, draft, item }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft?: RecurringDraft
  /** Edit this one instead of adding. Changes apply from its next date on. */
  item?: RecurringItem
}) {
  const { t } = useTranslation("recurring")
  const { t: tGeneral } = useTranslation("general")
  const empty = () => item ? ({
    type: item.type,
    walletId: item.walletId,
    toWalletId: item.toWalletId ?? "",
    categoryId: item.categoryId ?? "",
    amount: item.amount,
    description: item.description,
    frequency: item.frequency,
    startDate: item.nextDate,
    autoPost: item.autoPost,
    flexible: item.flexible,
    variable: item.variable,
  }) : ({
    type: draft?.type ?? ("expense"),
    walletId: draft?.walletId ?? "",
    toWalletId: "",
    categoryId: draft?.categoryId ?? "",
    amount: draft?.amount ?? "",
    description: draft?.description ?? "",
    frequency: "monthly" as Recurring["frequency"],
    startDate: draft?.startDate ?? DateTime.now().toISODate(),
    autoPost: false,
    flexible: false,
    variable: false,
  })
  const [form, setForm] = useState(empty)
  const set = (changes: Partial<ReturnType<typeof empty>>) => setForm((previous) => ({ ...previous, ...changes }))

  useEffect(() => {
    if (open) setForm(empty())
  }, [open, item?.id])

  const { data: wallets } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })
  const create = useMutation<Record<string, unknown>, unknown>("/api/recurring", "POST", { invalidates: LEDGER_KEYS })
  const update = useMutation<Record<string, unknown>, unknown>((data) => `/api/recurring/${String(data.id)}`, "PUT", { invalidates: LEDGER_KEYS })
  const saving = create.isPending || update.isPending

  const symbol = currencies(wallets?.find((w) => w.id === form.walletId)?.currency ?? null)?.symbol
  const isTransfer = form.type === "transfer"
  const valid = form.walletId && Number(form.amount) > 0 && form.description.trim() && form.startDate &&
    (isTransfer ? form.toWalletId && form.toWalletId !== form.walletId : form.categoryId)

  const save = async () => {
    try {
      const { startDate, ...rest } = form
      const body = {
        ...rest,
        amount: Number(form.amount),
        toWalletId: isTransfer ? form.toWalletId : undefined,
        categoryId: isTransfer ? undefined : form.categoryId,
      }
      if (item) await update.mutateAsync({ ...body, id: item.id, nextDate: startDate })
      else await create.mutateAsync({ ...body, startDate })
      toast.success(t("saved"))
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tGeneral("error"))
    }
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent>
        <ModalHeader><ModalTitle>{item ? t("edit") : t("new")}</ModalTitle></ModalHeader>
        <ModalBody className="max-h-[65vh] space-y-4 overflow-y-auto">
          <Choice
            label={tGeneral("type")}
            value={form.type}
            onChange={(type) => set({ type: type as Recurring["type"], categoryId: "" })}
            options={(["expense", "income", "transfer"] as const).map((type) => ({ value: type, label: tGeneral(type) }))}
          />
          <div className="space-y-1.5">
            <Label htmlFor="recurring-description">{tGeneral("description")}</Label>
            <Input id="recurring-description" value={form.description} maxLength={255} placeholder={t("description_placeholder")} onChange={(e) => set({ description: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>{tGeneral("amount")}</Label>
            <AddonInput type="number" value={form.amount} setValue={(amount) => set({ amount })} addonText={symbol} />
          </div>
          <WalletSelect label={isTransfer ? tGeneral("from_wallet") : tGeneral("wallet")} wallets={wallets ?? []} value={form.walletId} onSelect={(walletId) => set({ walletId })} />
          {isTransfer ? (
            <WalletSelect label={tGeneral("to_wallet")} wallets={(wallets ?? []).filter((w) => w.id !== form.walletId)} value={form.toWalletId} onSelect={(toWalletId) => set({ toWalletId })} />
          ) : (
            <CategorySelect transactionType={form.type as "income" | "expense"} selectedCategory={form.categoryId} onCategoryChange={(categoryId) => set({ categoryId })} />
          )}
          <div className="grid grid-cols-2 gap-3">
            <Choice
              label={t("frequency")}
              value={form.frequency}
              onChange={(frequency) => set({ frequency: frequency as Recurring["frequency"] })}
              options={(["weekly", "monthly", "yearly"] as const).map((f) => ({ value: f, label: t(f) }))}
            />
            <div className="space-y-1.5">
              <Label>{item ? t("next_date") : t("first_date")}</Label>
              <DatePicker
                value={DateTime.fromISO(form.startDate).toJSDate()}
                onChange={(picked) => picked && set({ startDate: DateTime.fromJSDate(picked).toISODate()! })}
                // The server posts every past occurrence at once, so it only goes back a year
                minDate={DateTime.now().minus({ years: 1 }).startOf("day").toJSDate()}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <Label htmlFor="recurring-auto">{t("auto_post")}</Label>
              <p className="text-xs text-muted-foreground">{t("auto_post_hint")}</p>
            </div>
            <Switch id="recurring-auto" checked={form.autoPost} onCheckedChange={(autoPost) => set({ autoPost })} />
          </div>
          {!form.autoPost && (
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <Label htmlFor="recurring-flexible">{t("flexible")}</Label>
                <p className="text-xs text-muted-foreground">{t("flexible_hint")}</p>
              </div>
              <Switch id="recurring-flexible" checked={form.flexible} onCheckedChange={(flexible) => set({ flexible })} />
            </div>
          )}
          {!form.autoPost && !isTransfer && (
            <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div>
                <Label htmlFor="recurring-variable">{t("variable")}</Label>
                <p className="text-xs text-muted-foreground">{t("variable_hint")}</p>
              </div>
              <Switch id="recurring-variable" checked={form.variable} onCheckedChange={(variable) => set({ variable })} />
            </div>
          )}
        </ModalBody>
        <ModalFooter className="flex flex-row justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tGeneral("cancel")}</Button>
          <LoadingButton onClick={() => void save()} loading={saving} disabled={!valid || saving}>{tGeneral("save")}</LoadingButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
