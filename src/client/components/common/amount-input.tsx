import { useEffect, useState, type ComponentProps } from "react"
import { Input } from "@/client/components/ui/input"
import { cn } from "@/client/lib/utils"

/** How many decimals a currency is written with: 2 for most, 0 for JPY. */
function decimalsOf(currency?: string | null) {
  if (!currency) return 2
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

// A comma counts as the decimal point too, since many keyboards and habits use it
const normalize = (text: string) => text.replace(",", ".")
const numberOf = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(normalize(String(value)))
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Pasted text such as "$1,234.50" or "1 234,50 zł" made into an amount. With both marks, the last one is the decimal
 * point; one mark repeated, or once with exactly three digits after it, separates thousands.
 */
function cleanPasted(raw: string, allowNegative: boolean) {
  const negative = allowNegative && /^\s*-/.test(raw)
  let digits = raw.replace(/[^\d.,]/g, "")
  const marks = digits.match(/[.,]/g) ?? []
  const last = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","))
  const grouping = new Set(marks).size === 1 && (marks.length > 1 || digits.length - last - 1 === 3)
  if (grouping) digits = digits.replace(/[.,]/g, "")
  else if (marks.length > 1) digits = digits.slice(0, last).replace(/[.,]/g, "") + "." + digits.slice(last + 1)
  return (negative ? "-" : "") + digits
}

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string | number | null | undefined
  /** The amount as typed, with a dot as the decimal point; "" when empty */
  onValueChange: (value: string) => void
  /** Decides how many decimals the amount is shown with when the field is left */
  currency?: string | null
  /** Shown after the field, usually the currency symbol */
  addon?: string
  allowNegative?: boolean
}

/**
 * A money field. Takes digits and one decimal point (comma or dot), and when left writes the amount out in full:
 * 7 becomes 7.00, 7,5 becomes 7.50.
*/
export default function AmountInput({ value, onValueChange, currency, addon, allowNegative = false, className, onBlur, ...props }: Props) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value))

  // Follow changes from outside (a reset, a filled-in draft) without undoing what is being typed
  useEffect(() => {
    if (numberOf(value) !== numberOf(text)) setText(value === null || value === undefined ? "" : String(value))
  }, [value, text])

  const decimals = decimalsOf(currency)
  // No more decimals than the currency has, so 7.999 can't quietly become 8.00
  const allowed = new RegExp(`^${allowNegative ? "-?" : ""}\\d*${decimals ? `([.,]\\d{0,${decimals}})?` : ""}$`)
  const set = (next: string) => {
    setText(next)
    onValueChange(normalize(next))
  }
  // A paste or an autofill arrives all at once: clean it up rather than refuse it
  const change = (typed: string, pasted: boolean) => {
    const next = pasted && !allowed.test(typed) ? cleanPasted(typed, allowNegative) : typed
    if (pasted ? next === "" || numberOf(next) !== null : allowed.test(next)) set(next)
  }
  const finish = () => {
    const amount = numberOf(text)
    if (amount === null) return
    const written = amount.toFixed(decimals)
    if (written !== text) set(written)
  }

  const field = (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const { inputType, data } = e.nativeEvent as InputEvent
        change(e.target.value, inputType === "insertFromPaste" || inputType === "insertReplacementText" || (data?.length ?? 0) > 1)
      }}
      onBlur={(e) => {
        finish()
        onBlur?.(e)
      }}
      className={cn(addon && "-me-px rounded-e-none shadow-none", className)}
    />
  )
  if (!addon) return field
  return (
    <div className="flex">
      {field}
      <span className="-z-10 inline-flex items-center rounded-e-lg border border-input bg-background px-3 text-sm text-muted-foreground">{addon}</span>
    </div>
  )
}
