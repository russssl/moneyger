import { Link } from "@tanstack/react-router"
import { ArrowRight } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { BudgetRows, useBudgets } from "./budget-rows"

/** The budgets closest to their limit. Hidden until one is set. */
export default function BudgetsCard({ className }: { className?: string }) {
  const { t } = useTranslation("budgets")
  const { t: tGeneral } = useTranslation("general")
  const { data } = useBudgets()
  const set = data?.items.filter((item) => item.amount !== null) ?? []
  if (!data || !set.length) return null

  const tightest = [...set].sort((a, b) => b.spent / b.amount! - a.spent / a.amount!).slice(0, 4)

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <Button asChild variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground">
          <Link to="/budgets">{tGeneral("view_all")}<ArrowRight className="ml-1 h-3 w-3" /></Link>
        </Button>
      </CardHeader>
      <CardContent><BudgetRows items={tightest} data={data} /></CardContent>
    </Card>
  )
}
