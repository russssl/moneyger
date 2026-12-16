/** itemId is set when it came from the wishlist */
export type WhatIf = { walletId: string; date: string; amount: number; label: string; itemId?: string }

export type Lane = {
  walletId: string
  name: string
  currency: string
  goal: number
  isSaving: boolean
  history: { date: string; balance: number }[]
  points: { date: string; expected: number; low: number; high: number }[]
  events: { date: string; amount: number; label: string; kind: string }[]
  lowest: { date: string; expected: number }
  risk: number
  runsOut: string | null
  goalDate: string | null
  baseline: number[] | null
  /** What earlier forecasts predicted, replayed from the data known then */
  replay: {
    line: { date: string; expected: number }[]
    checkpoints: { from: string; date: string; predicted: number; actual: number }[]
  }
}

export type Forecast = {
  currency: string
  /** What one unit of each currency in use is worth in the main currency */
  toMain: Record<string, number>
  /** What all wallets together were predicted to hold a month ahead, and held */
  accuracy: { date: string; predicted: number; actual: number }[]
  today: string
  historyDays: number
  enoughHistory: boolean
  hasIncome: boolean
  safeToSpend: { amount: number; available: number; committed: number; usual: number; payday: string }
  /** Everything that isn't savings added up in the main currency, from the same runs, without what-ifs */
  spendable: { date: string; expected: number; low: number; high: number }[] | null
  wallets: Lane[]
}
