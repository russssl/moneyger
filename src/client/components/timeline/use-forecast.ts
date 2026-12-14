import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { type Forecast, type WhatIf } from "./types"

/** The forecast for the coming months, optionally with what-ifs applied. Nothing is saved. */
export function useForecast(months: 1 | 3 | 6, whatIf: WhatIf[] = [], staleTime = 0) {
  const { t } = useTranslation("timeline")
  return useQuery({
    queryKey: ["forecast", months, whatIf],
    queryFn: async () => {
      const response = await fetch("/api/forecast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months, whatIf }),
      })
      if (!response.ok) throw new Error(t("failed"))
      return (await response.json()) as Forecast
    },
    placeholderData: keepPreviousData,
    // Balances change from other pages, so by default recompute on every visit
    staleTime,
  })
}
