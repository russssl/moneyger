import { useEffect, useState, type ComponentProps } from "react"
import { Input } from "@/client/components/ui/input"
import { cn } from "@/client/lib/utils"

function decimalsOf(currency?: string | null) {
  if (!currency) return 2
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

const normalize = (text: string) => text.replace(",", ".")
const numberOf = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(normalize(String(value)))
  return Number.isFinite(parsed) ? parsed : null
}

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
  onValueChange: (value: string) => void
  currency?: string | null
  addon?: string
  allowNegative?: boolean
}

export default function AmountInput({ value, onValueChange, currency, addon, allowNegative = false, className, onBlur, ...props }: Props) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value))

  useEffect(() => {
    if (numberOf(value) !== numberOf(text)) setText(value === null || value === undefined ? "" : String(value))
  }, [value, text])

  const decimals = decimalsOf(currency)
  const allowed = new RegExp(`^${allowNegative ? "-?" : ""}\\d*${decimals ? `([.,]\\d{0,${decimals}})?` : ""}$`)
  const set = (next: string) => {
    setText(next)
    onValueChange(normalize(next))
  }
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
