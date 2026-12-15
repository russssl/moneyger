import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** A "YYYY-MM[-DD]" calendar date from the API, as the same date in the browser's zone. */
export function calendarDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number)
  return new Date(year!, month! - 1, day ?? 1)
}

/**
 * An amount with its currency, the same way everywhere. Currencies without a symbol of their own
 * are written as their code with the sign next to the number: "PLN -90.00", not "-PLN 90.00".
 */
export function formatMoney(value: number, currency: string, options: { digits?: number; sign?: boolean } = {}) {
  const format = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    signDisplay: options.sign ? "exceptZero" : "auto",
    ...(options.digits === undefined ? {} : { minimumFractionDigits: options.digits, maximumFractionDigits: options.digits }),
  })
  const parts = format.formatToParts(value)
  const symbol = parts.find((part) => part.type === "currency")
  if (!symbol || !/^[A-Z]{3}$/.test(symbol.value)) return format.format(value)

  const sign = parts.find((part) => part.type === "minusSign" || part.type === "plusSign")?.value ?? ""
  const number = parts
    .filter((part) => !["currency", "literal", "minusSign", "plusSign"].includes(part.type))
    .map((part) => part.value)
    .join("")
  return `${symbol.value} ${sign}${number}`
}
