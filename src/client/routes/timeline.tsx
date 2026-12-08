import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { Plus, X } from "lucide-react"
import { DateTime } from "luxon"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { AppLayout } from "@/client/components/app-layout"
import DatePicker from "@/client/components/common/date-picker"
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle } from "@/client/components/common/modal"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import PagesHeader from "@/client/components/layout/pages-header"
import Accuracy from "@/client/components/timeline/accuracy"
import { type Forecast, type WhatIf } from "@/client/components/timeline/types"
import WalletLane, { money, shortDate } from "@/client/components/timeline/wallet-lane"
import { Button } from "@/client/components/ui/button"
import { Input } from "@/client/components/ui/input"
import { Label } from "@/client/components/ui/label"
import { Skeleton } from "@/client/components/ui/skeleton"
import WalletSelect from "@/client/components/wallets/wallet-select"
import { useAuth } from "@/client/hooks/use-auth"
import { cn } from "@/client/lib/utils"

export const Route = createFileRoute("/timeline")({
  component: TimelinePage,
})

function TimelinePage() {
  const { data: session, isLoading } = useAuth()

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <Timeline />
      </div>
    </AppLayout>
  )
}

function WhatIfModal({ open, onOpenChange, forecast, onAdd }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  forecast: Forecast
  onAdd: (item: WhatIf) => void
}) {
  const { t } = useTranslation("timeline")
  const { t: tGeneral } = useTranslation("general")
  const [label, setLabel] = useState("")
  const [amount, setAmount] = useState("")
  const [walletId, setWalletId] = useState(forecast.wallets[0]?.walletId ?? "")
  const [date, setDate] = useState(DateTime.fromISO(forecast.today).plus({ weeks: 2 }).toISODate()!)
  const [direction, setDirection] = useState<"out" | "in">("out")
  const valid = Number(amount) > 0 && walletId && date > forecast.today

  const add = () => {
    if (!valid) return
    onAdd({ walletId, date, amount: Number(amount) * (direction === "out" ? -1 : 1), label: label.trim() || t("what_if") })
    setLabel("")
    setAmount("")
    onOpenChange(false)
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent>
        <ModalHeader><ModalTitle>{t("what_if")}</ModalTitle></ModalHeader>
        <ModalBody className="space-y-4">
          <div className="grid grid-cols-2 border-b">
            {(["out", "in"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={direction === value}
                onClick={() => setDirection(value)}
                className={cn("-mb-px border-b-2 py-2 text-sm", direction === value ? "border-foreground font-medium" : "border-transparent text-muted-foreground")}
              >
                {t(value === "out" ? "i_spend" : "i_receive")}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="what-if-amount">{t("amount")}</Label>
            <Input id="what-if-amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="what-if-name">{t("label_placeholder")}</Label>
            <Input id="what-if-name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} />
          </div>
          <WalletSelect
            label={t("wallet")}
            wallets={forecast.wallets.map((w) => ({ id: w.walletId, name: w.name, currency: w.currency }))}
            value={walletId}
            onSelect={setWalletId}
          />
          <div className="space-y-1.5">
            <Label>{t("date")}</Label>
            <DatePicker
              value={DateTime.fromISO(date).toJSDate()}
              onChange={(picked) => picked && setDate(DateTime.fromJSDate(picked).toISODate()!)}
              minDate={DateTime.fromISO(forecast.today).plus({ days: 1 }).toJSDate()}
            />
          </div>
        </ModalBody>
        <ModalFooter className="flex flex-row justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{tGeneral("cancel")}</Button>
          <Button onClick={add} disabled={!valid}>{t("add")}</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}

function Timeline() {
  const { t } = useTranslation("timeline")
  const [months, setMonths] = useState<1 | 3 | 6>(3)
  const [whatIf, setWhatIf] = useState<WhatIf[]>([])
  const [trying, setTrying] = useState(false)
  const { data, error, isFetching } = useQuery({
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
    // Balances change from other pages, so recompute on every visit
    staleTime: 0,
  })

  const safe = data?.safeToSpend

  return (
    <PageContainer>
      <PageHeading
        title={t("title")}
        actions={
          <div className="inline-flex gap-0.5 bg-muted p-1">
            {([1, 3, 6] as const).map((m) => (
              <button key={m} onClick={() => setMonths(m)} aria-pressed={months === m} className={cn("px-3 py-1 text-xs", months === m ? "bg-background font-medium" : "text-muted-foreground")}>
                {t("months", { count: m })}
              </button>
            ))}
          </div>
        }
      />
      {error ? (
        <ErrorAlert error={error} />
      ) : !data || !safe ? (
        <Skeleton className="h-96 w-full" />
      ) : !data.wallets.length ? (
        <p className="text-sm text-muted-foreground">{t("no_wallets")}</p>
      ) : (
        <>
          <div title={t("safe_breakdown", { available: money(safe.available, data.currency), committed: money(safe.committed, data.currency), usual: money(safe.usual, data.currency) })}>
            <p className={cn("font-mono text-4xl font-medium tracking-tight", safe.amount < 0 && "text-negative")}>{money(safe.amount, data.currency)}</p>
            <p className="text-sm text-muted-foreground">{t("safe_until", { date: shortDate(safe.payday) })}</p>
            <Accuracy forecast={data} />
          </div>

          {!data.hasIncome && (
            <p className="border-l-2 border-amber-500 pl-3 text-sm">
              {t("no_income")} <Link to="/recurring" className="underline underline-offset-4">{t("add_recurring")}</Link>
            </p>
          )}

          {!data.enoughHistory && <p className="border-l-2 border-amber-500 pl-3 text-sm">{t("little_history", { days: data.historyDays })}</p>}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setTrying(true)}>
                <Plus className="mr-1.5 h-4 w-4" />{t("what_if")}
              </Button>
              {whatIf.map((item, i) => (
                <span key={i} className="flex h-8 items-center gap-1.5 border pl-2 pr-1 text-xs">
                  {item.label} <span className="font-mono">{item.amount > 0 ? "+" : ""}{money(item.amount, data.wallets.find((w) => w.walletId === item.walletId)?.currency ?? data.currency)}</span>
                  <button aria-label={t("remove")} className="p-1 text-muted-foreground hover:text-foreground" onClick={() => setWhatIf((items) => items.filter((_, n) => n !== i))}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
            <WhatIfModal open={trying} onOpenChange={setTrying} forecast={data} onAdd={(item) => setWhatIf((items) => [...items, item].slice(-20))} />
          </div>

          <div className={cn("border-t-2 border-foreground/80", isFetching && "opacity-70")}>
            {data.wallets.map((lane) => <WalletLane key={lane.walletId} lane={lane} today={data.today} />)}
          </div>
        </>
      )}
    </PageContainer>
  )
}
