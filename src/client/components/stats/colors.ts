// Statistics colours, taken from the wallet colours, which stay readable on light and dark backgrounds.
// Income and "kept" use the theme's positive colour; overspending its negative one.
export const SPENDING = "#D8602F"
export const RECURRING = "#6C63D9"
export const WEEKDAY = "#2F86D6"
export const WEEKEND = "#CF4F7B"
export const OTHER = "#7F8793"

// Categories by size, biggest first; green is left out so it never reads as income
export const SERIES = ["#6C63D9", "#2F86D6", "#D8602F", "#C08418", "#CF4F7B", "#6E9A2A"] as const
export const seriesColor = (rank: number) => SERIES[rank % SERIES.length]!

/** A 0-100 score as good, middling or poor. */
export const scoreColor = (points: number) => (points >= 75 ? "hsl(var(--positive))" : points >= 50 ? "#C08418" : "hsl(var(--negative))")
