import { Link } from "@tanstack/react-router"
import { ArrowRight } from "lucide-react"
import { DateTime } from "luxon"
import { useTranslation } from "react-i18next"
import { Button } from "@/client/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/client/components/ui/card"
import { RecurringRows, useRecurring } from "./recurring-rows"

/** What's due now or in the next 30 days. Hidden until something is set up. */
export default function UpcomingCard({ className }: { className?: string }) {
  const { t } = useTranslation("recurring")
  const { t: tGeneral } = useTranslation("general")
  const { data } = useRecurring()
  if (!data?.length) return null

  const horizon = DateTime.now().plus({ days: 30 }).toISODate()
  const items = data.filter((item) => item.nextDate <= horizon)

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">{t("upcoming")}</CardTitle>
        <Button asChild variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground">
          <Link to="/recurring">{tGeneral("view_all")}<ArrowRight className="ml-1 h-3 w-3" /></Link>
        </Button>
      </CardHeader>
      <CardContent>
        {items.length ? <RecurringRows items={items.slice(0, 6)} /> : <p className="py-4 text-sm text-muted-foreground">{t("nothing_upcoming")}</p>}
      </CardContent>
    </Card>
  )
}
