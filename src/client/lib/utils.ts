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
