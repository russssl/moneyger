import { Plus, X } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import CategorySelect from "./category-select"

export type SplitLine = { categoryId: string; amount: string }

const cents = (value: string | number) => Math.round(Number(value) * 100)

/** What the parts still miss of the total, in cents. */
export const unassigned = (total: number, lines: SplitLine[]) => cents(total) - lines.reduce((sum, line) => sum + cents(line.amount), 0)

export const splitReady = (total: number, lines: SplitLine[]) =>
  unassigned(total, lines) === 0 &&
  lines.every((line) => line.categoryId && cents(line.amount) > 0) &&
  new Set(lines.map((line) => line.categoryId)).size === lines.length

/** One amount divided over several categories. */
export default function SplitFields({ type, total, lines, onChange, onCancel }: {
  type: "income" | "expense"
  total: number
  lines: SplitLine[]
  onChange: (lines: SplitLine[]) => void
  onCancel: () => void
}) {
  const { t } = useTranslation("finances")
  const { t: tGeneral } = useTranslation("general")
  const left = unassigned(total, lines)
  const set = (index: number, changes: Partial<SplitLine>) => onChange(lines.map((line, i) => (i === index ? { ...line, ...changes } : line)))

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between">
        <Label>{t("categories_split")}</Label>
        <Button type="button" variant="ghost" size="sm" className="h-auto py-1 text-xs" onClick={onCancel}>{t("one_category")}</Button>
      </div>
      {lines.map((line, index) => (
        <div key={index} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <CategorySelect compact transactionType={type} selectedCategory={line.categoryId} onCategoryChange={(categoryId) => set(index, { categoryId })} />
          </div>
          <Input
            type="number" inputMode="decimal" min="0.01" step="0.01" className="w-28 shrink-0"
            aria-label={tGeneral("amount")} value={line.amount}
            onChange={(e) => set(index, { amount: e.target.value })}
            // An empty part starts with whatever is left
            onFocus={() => { if (!line.amount && left > 0) set(index, { amount: String(left / 100) }) }}
          />
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={tGeneral("delete")} disabled={lines.length <= 2} onClick={() => onChange(lines.filter((_, i) => i !== index))}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" className="h-auto px-0 py-1 text-xs" onClick={() => onChange([...lines, { categoryId: "", amount: "" }])}>
          <Plus className="mr-1 h-3 w-3" />{t("add_part")}
        </Button>
        {left !== 0 && (
          <span className="font-mono text-xs text-muted-foreground">
            {t(left > 0 ? "left_to_assign" : "over_by", { amount: (Math.abs(left) / 100).toFixed(2) })}
          </span>
        )}
      </div>
    </div>
  )
}
