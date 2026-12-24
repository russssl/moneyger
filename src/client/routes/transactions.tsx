
import WalletSelect from "@/client/components/wallets/wallet-select";
import { useCallback, useEffect, useState } from "react"
import { createFileRoute, useNavigate, useLocation } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useFetch } from "@/client/hooks/use-api"
import { type TransactionWithCategory } from "@/server/db/transaction"
import { type Wallet } from "@/server/db/wallet"
import { TransactionRows } from "@/client/components/transactions/transaction-rows"
import { Card, CardContent } from "@/client/components/ui/card"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import { Skeleton } from "@/client/components/ui/skeleton"
import { ErrorAlert } from "@/client/components/common/error-alert"
import PagesHeader from "@/client/components/layout/pages-header"
import DatePicker from "@/client/components/common/date-picker"
import { Label } from "@/client/components/ui/label"
import { Button } from "@/client/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select"
import { Input } from "@/client/components/ui/input"
import { X } from "lucide-react"
import { DateTime } from "luxon"
import { AppLayout } from "@/client/components/app-layout"
import { Navigate } from "@tanstack/react-router"
import { useAuth } from "@/client/hooks/use-auth"

type TransactionsResponse = {
  items: TransactionWithCategory[];
  total: number;
  limit: number;
  offset: number;
};

const DEFAULT_PAGE_SIZE = 20;

function parsePageSize(v: string | null): number {
  const n = parseInt(v ?? "", 10);
  return Number.isNaN(n) || n < 1 ? DEFAULT_PAGE_SIZE : Math.min(500, n);
}
function parsePage(v: string | null): number {
  const n = parseInt(v ?? "", 10);
  return Number.isNaN(n) || n < 1 ? 1 : n;
}

export const Route = createFileRoute("/transactions")({
  component: TransactionsPage,
})

function TransactionsPage() {
  const { data: session, isLoading: isSessionPending } = useAuth()
  const { t } = useTranslation("finances")
  const { t: tGeneral } = useTranslation("general")
  const navigate = useNavigate()
  const location = useLocation()
  const searchParams = new URLSearchParams(location.search)

  const walletId = searchParams.get("walletId") ?? ""
  const dateStr = searchParams.get("date") ?? ""
  const description = searchParams.get("description") ?? ""
  const pageSize = parsePageSize(searchParams.get("pageSize"))
  const page = parsePage(searchParams.get("page"))
  const type = searchParams.get("type") ?? ""

  const selectedDate = dateStr ? DateTime.fromFormat(dateStr, "yyyy-MM-dd").toJSDate() : undefined
  const offset = (page - 1) * pageSize

  const updateParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams.toString())
      if (!("page" in updates)) next.delete("page")
      Object.entries(updates).forEach(([k, v]) => {
        if (v === undefined || v === "") next.delete(k)
        else next.set(k, v)
      })
      // The router takes an object; a query string would be encoded as one garbled value
      const search = Object.fromEntries([...next].map(([k, v]) => [k, k === "page" || k === "pageSize" ? Number(v) : v]))
      void navigate({ to: location.pathname, search, replace: true, resetScroll: false })
    },
    [location.pathname, navigate, searchParams]
  )

  // The search box updates the URL (and so the query) once typing pauses, not on every key
  const [descriptionInput, setDescriptionInput] = useState(description)
  useEffect(() => setDescriptionInput(description), [description])
  useEffect(() => {
    if (descriptionInput === description) return
    const timer = setTimeout(() => updateParams({ description: descriptionInput || undefined }), 300)
    return () => clearTimeout(timer)
  }, [descriptionInput])

  const { data: wallets } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })
  const walletOptions = Array.isArray(wallets) ? wallets : []

  const {
    data: transactions,
    isLoading,
    error,
  } = useFetch<TransactionsResponse>("/api/transactions", {
    queryKey: ["transactions", { walletId, date: dateStr, description, type: type || undefined, pageSize, offset }],
    query: {
      walletId: walletId || undefined,
      transaction_date: dateStr || undefined,
      description: description || undefined,
      type: (type === "income" || type === "expense" || type === "transfer") ? type : undefined,
      limit: pageSize,
      offset,
    },
  })

  const lastPage = transactions ? Math.max(1, Math.ceil(transactions.total / pageSize)) : undefined
  useEffect(() => {
    if (lastPage && page > lastPage) updateParams({ page: String(lastPage) })
  }, [lastPage, page])

  if (isSessionPending) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <PageContainer>
          <PageHeading title={t("transactions_title")} />

          <div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="min-w-0">
                <WalletSelect
                  label={tGeneral("wallet")}
                  allLabel={tGeneral("all_wallets")}
                  wallets={walletOptions}
                  value={walletId || "all"}
                  onSelect={(v) => updateParams({ walletId: v === "all" ? undefined : v })}
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>{tGeneral("date")}</Label>
                <div className="flex gap-1.5 items-center">
                  <div className="min-w-0 flex-1">
                    <DatePicker
                      value={selectedDate}
                      onChange={(d) => updateParams({ date: d ? DateTime.fromJSDate(d).toFormat("yyyy-MM-dd") : undefined })}
                      placeholder={tGeneral("select_date")}
                    />
                  </div>
                  {dateStr && (
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={() => updateParams({ date: undefined })} title="Clear date" aria-label="Clear date">
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>{tGeneral("type")}</Label>
                <Select value={type || "all"} onValueChange={(v) => updateParams({ type: v === "all" ? undefined : v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={tGeneral("type")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All</SelectItem>
                    <SelectItem value="income">{tGeneral("income")}</SelectItem>
                    <SelectItem value="expense">{tGeneral("expense")}</SelectItem>
                    <SelectItem value="transfer">{tGeneral("transfer")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>{tGeneral("description")}</Label>
                <Input
                  placeholder={tGeneral("enter_description")}
                  value={descriptionInput}
                  onChange={(e) => setDescriptionInput(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {error ? (
            <ErrorAlert error={error instanceof Error ? error : tGeneral("something_went_wrong")} />
          ) : isLoading ? (
            <div className="space-y-3">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : (
            <>
              {transactions?.items.length
                ? <Card><CardContent className="pt-4"><TransactionRows transactions={transactions.items} groupByDay /></CardContent></Card>
                : <p className="py-12 text-center text-sm text-muted-foreground">{tGeneral("no_results")}</p>}
              {transactions != null && transactions.total > pageSize && (
                <div className="mt-4 flex items-center justify-between gap-4 px-1 text-sm text-muted-foreground">
                  <span>
                    {tGeneral("page_info", {
                      page: String(page),
                      total: String(Math.max(1, Math.ceil(transactions.total / pageSize))),
                    })}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => updateParams({ page: String(page - 1) })}
                      className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50"
                    >
                      {tGeneral("back")}
                    </button>
                    <button
                      type="button"
                      disabled={page >= Math.ceil(transactions.total / pageSize)}
                      onClick={() => updateParams({ page: String(page + 1) })}
                      className="rounded border px-2 py-1 hover:bg-muted disabled:opacity-50"
                    >
                      {tGeneral("next")}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </PageContainer>
      </div>
    </AppLayout>
  )
}
