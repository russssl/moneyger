import { Link } from "@tanstack/react-router"
import { ArrowRight, Banknote } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { NoItems } from "@/client/components/common/no-items"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import { Button } from "@/client/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { Skeleton } from "@/client/components/ui/skeleton"
import { useFetch } from "@/client/hooks/use-api"
import { type TransactionWithCategory } from "@/server/db/transaction"
import { TransactionRows } from "./transaction-rows"

const RECENT = 6

export function TransactionList() {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const { t } = useTranslation("finances")
  const { t: tGeneral } = useTranslation("general")
  const { data, isLoading, error } = useFetch<{ items: TransactionWithCategory[] }>("/api/transactions", {
    queryKey: ["transactions", { limit: RECENT }],
    query: { limit: RECENT },
  })

  return (
    <>
      <Card className="flex h-full w-full flex-col">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">{t("transactions_title")}</CardTitle>
          <Button asChild variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground">
            <Link to="/transactions">{tGeneral("view_all")}<ArrowRight className="ml-1 h-3 w-3" /></Link>
          </Button>
        </CardHeader>
        <CardContent className="flex-1">
          {error ? (
            <ErrorAlert error={error} />
          ) : isLoading ? (
            <div className="space-y-3">{[...Array(RECENT)].map((_, i) => <Skeleton key={i} className="h-11 w-full" />)}</div>
          ) : data?.items.length ? (
            <TransactionRows transactions={data.items} />
          ) : (
            <NoItems
              icon={Banknote}
              title={t("no_transactions_found")}
              description={t("no_transactions_found_desc")}
              button={{ text: t("add_transaction"), onClick: () => setIsModalOpen(true) }}
            />
          )}
        </CardContent>
      </Card>
      <EditTransactionModal open={isModalOpen} onOpenChange={setIsModalOpen} />
    </>
  )
}
