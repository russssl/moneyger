import { type QueryKey } from "@tanstack/react-query"

export const LEDGER_KEYS: QueryKey[] = [
  ["transactions"],
  ["wallets"],
  ["stats"],
  ["digests"],
  ["analytics"],
  ["budgets"],
  ["forecast"],
  ["savings"],
  ["recurring"],
]
