import { Link } from "@tanstack/react-router"
import { ChartLine, Gift, Home, Menu, PiggyBank, ReceiptText, Repeat, Settings, Target, Waypoints } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu"
import { BottomBarActionButton } from "./bottom-bar-action-button"
import { VersionLabel } from "./version-label"
import { useVersion } from "@/client/hooks/use-version"

// The current page is marked by a rule along the top edge
const itemStyle = "flex h-full flex-col items-center justify-center gap-1 border-t-2 border-transparent text-[11px] text-muted-foreground"
const active = { className: "!border-foreground !text-foreground" }

export function BottomBar({ updateList }: { updateList: () => void }) {
  const { t } = useTranslation("navbar")
  const { t: tBreadcrumbs } = useTranslation("breadcrumbs")
  const { data: version } = useVersion()
  const links = [
    { to: "/dashboard", icon: Home, label: tBreadcrumbs("home") },
    { to: "/transactions", icon: ReceiptText, label: tBreadcrumbs("transactions") },
    { to: "/stats", icon: ChartLine, label: t("stats_short") },
  ]
  const more = [
    { to: "/timeline", icon: Waypoints, label: tBreadcrumbs("timeline") },
    { to: "/recurring", icon: Repeat, label: tBreadcrumbs("recurring") },
    { to: "/budgets", icon: Target, label: tBreadcrumbs("budgets") },
    { to: "/savings", icon: PiggyBank, label: tBreadcrumbs("savings") },
    { to: "/wishlist", icon: Gift, label: tBreadcrumbs("wishlist") },
    { to: "/settings", icon: Settings, label: t("settings") },
  ]
  const link = ({ to, icon: Icon, label }: (typeof links)[number]) => (
    <Link key={to} to={to} className={itemStyle} activeProps={active}>
      <Icon className="h-5 w-5" />
      {label}
    </Link>
  )

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t bg-background md:hidden">
      <div className="safe-area-bottom">
        <div className="grid h-16 grid-cols-5">
          {links.slice(0, 2).map(link)}
          <div className="grid place-items-center">
            <BottomBarActionButton updateList={updateList} />
          </div>
          {links.slice(2).map(link)}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={itemStyle}>
                <span className="relative">
                  <Menu className="h-5 w-5" />
                  {version?.update && <span aria-hidden className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amber-500" />}
                </span>
                {t("more")}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="end" className="mb-2 w-48">
              {more.map(({ to, icon: Icon, label }) => (
                <DropdownMenuItem key={to} asChild>
                  <Link to={to} className="gap-3 py-2.5">
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                </DropdownMenuItem>
              ))}
              <VersionLabel />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </nav>
  )
}
