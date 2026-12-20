import { X } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import CurrencySelect from "@/client/components/common/currency-select"
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import LoadingButton from "@/client/components/common/loading-button"
import { Button } from "@/client/components/ui/button"
import DatePicker from "@/client/components/common/date-picker"
import { Input } from "@/client/components/ui/input"
import { Segmented } from "@/client/components/ui/segmented"
import { Label } from "@/client/components/ui/label"
import WalletSelect from "@/client/components/wallets/wallet-select"
import { useMutation } from "@/client/hooks/use-api"
import { type Forecast } from "@/client/components/timeline/types"
import { type WishItem } from "./math"
import AmountInput from "@/client/components/common/amount-input"

type Draft = { name: string; price: string; currency: string; walletId: string; url: string; priority: number; targetDate: string }

export default function ItemForm({ open, onOpenChange, forecast, item }: { open: boolean; onOpenChange: (open: boolean) => void; forecast: Forecast; item?: WishItem }) {
  const { t } = useTranslation("timeline")
  const { t: tGeneral } = useTranslation("general")
  const { t: tService } = useTranslation("service")
  const [draft, setDraft] = useState<Draft>(() => start(forecast, item))
  const save = useMutation<Record<string, unknown>, WishItem>(
    () => (item ? `/api/wishlist/${item.id}` : "/api/wishlist"),
    "POST",
    { invalidates: [["wishlist"]] },
  )
  const valid = draft.name.trim() && Number(draft.price) > 0

  const submit = () => {
    if (!valid) return
    save.mutate(
      { name: draft.name.trim(), price: Number(draft.price), currency: draft.currency, walletId: draft.walletId === "all" ? null : draft.walletId, url: draft.url.trim() || null, priority: draft.priority, targetDate: draft.targetDate || null },
      { onSuccess: () => onOpenChange(false), onError: (error) => toast.error(error.message) },
    )
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent>
        <ModalHeader><ModalTitle>{t(item ? "wishlist.edit_item" : "wishlist.add_item")}</ModalTitle></ModalHeader>
        <ModalBody className="space-y-4">
          <div onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); submit() } }} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="wish-name">{t("wishlist.name")}</Label>
              <Input id="wish-name" autoFocus value={draft.name} maxLength={100} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="wish-price">{t("wishlist.price")}</Label>
                <AmountInput id="wish-price" currency={draft.currency} value={draft.price} onValueChange={(price) => setDraft({ ...draft, price })} />
              </div>
              <div className="space-y-1.5">
                <CurrencySelect selectedCurrency={draft.currency} setSelectedCurrency={(currency) => setDraft({ ...draft, currency: currency ?? draft.currency })} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <WalletSelect
                label={t("wishlist.pay_from")}
                allLabel={t("wishlist.any_wallet")}
                wallets={forecast.wallets.map((w) => ({ id: w.walletId, name: w.name, currency: w.currency }))}
                value={draft.walletId}
                onSelect={(walletId) => setDraft({ ...draft, walletId })}
              />
              <div className="min-w-0 space-y-1.5">
                <Label>{t("wishlist.want_by")}</Label>
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <DatePicker
                      value={draft.targetDate ? DateTime.fromISO(draft.targetDate).toJSDate() : undefined}
                      onChange={(picked) => setDraft({ ...draft, targetDate: picked ? DateTime.fromJSDate(picked).toISODate()! : "" })}
                      minDate={DateTime.fromISO(forecast.today).plus({ days: 1 }).toJSDate()}
                      placeholder={t("wishlist.no_date")}
                    />
                  </div>
                  {draft.targetDate && <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label={t("remove")} onClick={() => setDraft({ ...draft, targetDate: "" })}><X className="h-4 w-4" /></Button>}
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t("wishlist.priority")}</Label>
              <Segmented fill value={draft.priority} onChange={(priority) => setDraft({ ...draft, priority })} options={[{ value: 0, label: t("wishlist.must_have") }, { value: 1, label: t("wishlist.want") }, { value: 2, label: t("wishlist.maybe") }]} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wish-url">{t("wishlist.link")}</Label>
              <Input id="wish-url" type="url" inputMode="url" placeholder="https://" value={draft.url} maxLength={500} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
            </div>
          </div>
        </ModalBody>
        <ModalFooter className="flex flex-row flex-wrap items-center justify-end gap-2">
          {item && (
            <Button
              variant="ghost"
              className="mr-auto text-muted-foreground"
              onClick={() => save.mutate({ bought: true }, { onSuccess: () => onOpenChange(false), onError: (error) => toast.error(error.message) })}
            >
              {t("wishlist.mark_bought")}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tGeneral("cancel")}</Button>
          <LoadingButton onClick={submit} disabled={!valid} loading={save.isPending}>{tService("save")}</LoadingButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}

const start = (forecast: Forecast, item?: WishItem): Draft => ({
  name: item?.name ?? "",
  price: item ? String(Number(item.price)) : "",
  currency: item?.currency ?? forecast.currency,
  walletId: item?.walletId ?? "all",
  url: item?.url ?? "",
  priority: item?.priority ?? 1,
  targetDate: item?.targetDate ?? "",
})
