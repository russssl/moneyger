import { User, Palette, Tag, Shield, Database } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"
import { Link, useLocation } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { cn } from "@/client/lib/utils"

/** Section navigation: a row of icon tabs on phones, a side list on wider screens. */
export default function SettingsSelect() {
  const { t } = useTranslation("settings")
  const location = useLocation()
  const active = (location.search as Record<string, string>)?.category || "account"

  const sections = [
    { id: "account", label: t("account"), icon: User },
    { id: "security", label: t("security", { defaultValue: "Security" }), icon: Shield },
    { id: "appearance", label: t("appearance"), icon: Palette },
    { id: "categories", label: t("categories"), icon: Tag },
    { id: "data", label: t("data"), icon: Database },
  ]

  const nav = useRef<HTMLElement>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number }>()
  // The highlight slides to the current section, so it is measured rather than drawn on each link
  useLayoutEffect(() => {
    const place = () => {
      const el = nav.current?.querySelector<HTMLElement>("[aria-current=page]")
      if (el) setBox({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight })
    }
    place()
    window.addEventListener("resize", place)
    return () => window.removeEventListener("resize", place)
  }, [active])

  return (
    <nav ref={nav} className="relative grid grid-cols-5 gap-1 md:w-48 md:shrink-0 md:grid-cols-1">
      {box && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 rounded-md bg-muted transition-[transform,width,height] duration-300 ease-out motion-reduce:transition-none"
          style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }}
        />
      )}
      {sections.map((section) => (
        <Link
          key={section.id}
          to={location.pathname}
          search={{ category: section.id }}
          aria-current={active === section.id ? "page" : undefined}
          className={cn(
            "relative flex min-w-0 flex-col items-center gap-1 rounded-md px-1 py-2 text-[11px] transition-colors md:flex-row md:gap-2 md:px-3 md:text-sm",
            active === section.id ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <section.icon className="h-5 w-5 md:h-4 md:w-4" />
          <span className="max-w-full truncate">{section.label}</span>
        </Link>
      ))}
    </nav>
  )
}
