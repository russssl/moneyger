export const SPENDING = "#D8602F"
export const RECURRING = "#6C63D9"
export const WEEKDAY = "#2F86D6"
export const WEEKEND = "#CF4F7B"
export const OTHER = "#7F8793"

export const SERIES = ["#6C63D9", "#2F86D6", "#D8602F", "#C08418", "#CF4F7B", "#6E9A2A"] as const
export const seriesColor = (rank: number) => SERIES[rank % SERIES.length]!

export const scoreColor = (points: number) => (points >= 75 ? "hsl(var(--positive))" : points >= 50 ? "#C08418" : "hsl(var(--negative))")
