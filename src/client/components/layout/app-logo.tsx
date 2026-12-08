import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { useSidebar } from "@/client/components/ui/sidebar"
import BalanceBar from "@/client/components/wallets/balance-bar"
import { WALLET_COLORS } from "@/walletColors"

// The mark is the balance bar: your money split between your wallets
const SEGMENTS = [10, 6, 4, 2]

export default function AppLogo() {
  const { state } = useSidebar()
  const { t } = useTranslation("settings")
  const collapsed = state === "collapsed"

  return (
    <Link to="/" className="flex flex-col gap-1.5 px-2 py-2" aria-label={t("app_name")}>
      {!collapsed && <span className="font-mono text-lg font-semibold lowercase leading-none tracking-tight">{t("app_name")}</span>}
      {/* Until there's money to show, the mark keeps its default split */}
      <BalanceBar
        className="h-1.5 gap-px"
        fallback={
          <span className="flex h-1.5 gap-px" aria-hidden>
            {SEGMENTS.map((size, i) => <span key={i} style={{ flexGrow: size, backgroundColor: WALLET_COLORS[i] }} />)}
          </span>
        }
      />
    </Link>
  )
}
