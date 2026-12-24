import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Label } from "@/client/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { formatMoney } from "@/client/lib/utils"
import { type RecurringItem } from "@/server/db/recurring"

const NONE = "none"

const dayOf = (date: string) => {
  const day = DateTime.fromISO(date)
  return day.toLocaleString({ day: "numeric", month: "short", ...(day.year !== DateTime.now().year && { year: "numeric" }) })
}

export default function RecurringSelect({ items, value, onSelect }: {
  items: RecurringItem[]
  value?: string
  onSelect: (item?: RecurringItem) => void
}) {
  const { t } = useTranslation("finances")
  const selected = items.find((item) => item.id === value)

  return (
    <div className="min-w-0 space-y-1.5">
      <Label>{t("pays_recurring")}</Label>
      <Select value={selected?.id ?? NONE} onValueChange={(id) => onSelect(items.find((item) => item.id === id))}>
        <SelectTrigger aria-label={t("pays_recurring")} className="w-full shadow-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("pays_recurring_none")}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.description} · {dayOf(item.nextDate)} · {formatMoney(item.estimate ?? Number(item.amount), item.currency)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected && <p className="text-xs text-muted-foreground">{t("pays_recurring_hint", { date: dayOf(selected.nextDate) })}</p>}
    </div>
  )
}
