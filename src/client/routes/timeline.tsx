import { Headline } from "@/client/components/layout/headline"
import { Segmented } from "@/client/components/ui/segmented"
import { useForecast } from "@/client/components/timeline/use-forecast"
import { asWhatIf, suggestedDate, type WishItem } from "@/client/components/wishlist/math"
import { useFetch } from "@/client/hooks/use-api"
import { createFileRoute, Link, Navigate, useLocation, useNavigate } from "@tanstack/react-router"
import { Check, Plus, X } from "lucide-react"
import { DateTime } from "luxon"
import { useEffect, useRef, useState } from "react"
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

function WhatIfModal({ open, onOpenChange, forecast, onAdd, already }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  forecast: Forecast
  onAdd: (item: WhatIf) => void
  /** Wishlist items already in the what-if list */
  already: string[]
}) {
  const { t } = useTranslation("timeline")
  const { t: tGeneral } = useTranslation("general")
  const [label, setLabel] = useState("")
  const [amount, setAmount] = useState("")
  const [walletId, setWalletId] = useState(forecast.wallets[0]?.walletId ?? "")
  const [date, setDate] = useState(DateTime.fromISO(forecast.today).plus({ weeks: 2 }).toISODate()!)
  const [direction, setDirection] = useState<"out" | "in">("out")
  const [mode, setMode] = useState<"custom" | "wishlist">("custom")
  const [picked, setPicked] = useState<string[]>([])
  const { data: saved } = useFetch<WishItem[]>(open ? "/api/wishlist" : null, { queryKey: ["wishlist"] })
  const wanted = (saved ?? []).filter((i) => !i.boughtAt)
  // The server takes at most a billion either way; anything larger would fail the whole forecast
  const valid = Number(amount) > 0 && Number(amount) <= 1_000_000_000 && walletId && date > forecast.today
  const chosen = wanted.filter((i) => picked.includes(i.id) && !already.includes(i.id))

  const add = () => {
    if (mode === "wishlist") {
      for (const item of chosen) {
        const tried = asWhatIf(forecast, item, date, walletId)
        if (tried) onAdd(tried)
      }
      setPicked([])
      onOpenChange(false)
      return
    }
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
          {wanted.length > 0 && (
            <Segmented
              value={mode}
              onChange={setMode}
              options={[{ value: "custom", label: t("wishlist.type_it") }, { value: "wishlist", label: t("wishlist.title") }]}
            />
          )}
          {mode === "wishlist" ? (
            <ul className="divide-y divide-border/60 border-y">
              {wanted.map((item) => {
                const taken = already.includes(item.id)
                const on = picked.includes(item.id) && !taken
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={taken}
                      onClick={() => setPicked((ids) => (ids.includes(item.id) ? ids.filter((id) => id !== item.id) : [...ids, item.id]))}
                      className="flex w-full items-center gap-3 py-2.5 text-left text-sm disabled:opacity-50"
                    >
                      <span className={cn("grid h-4 w-4 shrink-0 place-items-center border", on && "border-foreground bg-foreground text-background")}>{on && <Check className="h-3 w-3" />}</span>
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="shrink-0 font-mono text-muted-foreground">{taken ? t("wishlist.in_what_if") : money(Number(item.price), item.currency)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <>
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
            </>
          )}
          <WalletSelect
            label={mode === "wishlist" ? t("wishlist.pay_unassigned") : t("wallet")}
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
          <Button onClick={add} disabled={mode === "wishlist" ? !chosen.length : !valid}>{mode === "wishlist" && chosen.length ? `${t("add")} (${chosen.length})` : t("add")}</Button>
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
  const { data, error, isFetching } = useForecast(months, whatIf)

  // Arriving from the wishlist with ?try=<item>: put that item in the what-if
  const location = useLocation()
  const navigate = useNavigate()
  const tryId = (location.search as Record<string, string | undefined>)?.try
  const { data: saved } = useFetch<WishItem[]>(tryId ? "/api/wishlist" : null, { queryKey: ["wishlist"] })
  const tried = useRef(false)
  useEffect(() => {
    if (!tryId || tried.current || !data || !saved) return
    tried.current = true
    const item = saved.find((i) => i.id === tryId)
    const what = item && asWhatIf(data, item, suggestedDate(data, item))
    if (what) setWhatIf((items) => [...items.filter((w) => w.itemId !== what.itemId), what].slice(-20))
    void navigate({ to: "/timeline", search: {}, replace: true })
  }, [tryId, data, saved, navigate])

  const safe = data?.safeToSpend

  return (
    <PageContainer>
      <PageHeading
        title={t("title")}
        actions={
          <Segmented value={months} onChange={setMonths} options={([1, 3, 6] as const).map((m) => ({ value: m, label: t("months", { count: m }) }))} />
        }
      />
      {error ? (
        <div className="space-y-3">
          <ErrorAlert error={error} />
          {/* A what-if may be what failed, and its chips aren't shown here, so offer a way back */}
          {whatIf.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => setWhatIf([])}>{t("clear_what_ifs")}</Button>
          )}
        </div>
      ) : !data || !safe ? (
        <Skeleton className="h-96 w-full" />
      ) : !data.wallets.length ? (
        <p className="text-sm text-muted-foreground">{t("no_wallets")}</p>
      ) : (
        <>
          <Headline
            label={t("free_to_spend")}
            value={money(safe.amount, data.currency)}
            negative={safe.amount < 0}
            title={t("safe_breakdown", { available: money(safe.available, data.currency), committed: money(safe.committed, data.currency), usual: money(safe.usual, data.currency) })}
          >
            <p>{t("safe_until", { date: shortDate(safe.payday) })}</p>
            <Accuracy forecast={data} />
          </Headline>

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
            <WhatIfModal open={trying} onOpenChange={setTrying} forecast={data} already={whatIf.flatMap((w) => (w.itemId ? [w.itemId] : []))} onAdd={(item) => setWhatIf((items) => [...items, item].slice(-20))} />
          </div>

          <div className={cn("border-t-2 border-foreground/80", isFetching && "opacity-70")}>
            {data.wallets.map((lane) => <WalletLane key={lane.walletId} lane={lane} today={data.today} />)}
          </div>
        </>
      )}
    </PageContainer>
  )
}
