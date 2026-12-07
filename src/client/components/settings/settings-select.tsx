import { User, Palette, Tag, Shield } from "lucide-react"
import { Link, useLocation } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { cn } from "@/client/lib/utils"

/** Section navigation: a scrolling row on phones, a side list on wider screens. */
export default function SettingsSelect() {
  const { t } = useTranslation("settings")
  const location = useLocation()
  const active = (location.search as Record<string, string>)?.category || "account"

  const sections = [
    { id: "account", label: t("account"), icon: User },
    { id: "security", label: t("security", { defaultValue: "Security" }), icon: Shield },
    { id: "appearance", label: t("appearance"), icon: Palette },
    { id: "categories", label: t("categories"), icon: Tag },
  ]

  return (
    <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:w-48 md:shrink-0 md:flex-col md:px-0 [&::-webkit-scrollbar]:hidden">
      {sections.map((section) => (
        <Link
          key={section.id}
          to={location.pathname}
          search={{ category: section.id }}
          aria-current={active === section.id ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
            active === section.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <section.icon className="h-4 w-4" />
          {section.label}
        </Link>
      ))}
    </nav>
  )
}
