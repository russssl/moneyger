import type * as React from "react"
import { LayoutDashboard, Gift, PiggyBank, ReceiptText, BarChart3, Repeat, Target, Waypoints } from "lucide-react"
import { NavMain } from "@/client/components/layout/nav-main"
import { NavUser } from "@/client/components/layout/nav-user"
import { VersionLabel } from "@/client/components/layout/version-label"
import AppLogo from "@/client/components/layout/app-logo"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/client/components/ui/sidebar"
import { type Session } from "@/client/hooks/use-session";

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/dashboard",
      icon: LayoutDashboard,
      isActive: false,
    },
    {
      title: "Timeline",
      url: "/timeline",
      icon: Waypoints,
      isActive: false,
    },
    {
      title: "Transactions",
      url: "/transactions",
      icon: ReceiptText,
      isActive: false,
    },
    {
      title: "Recurring",
      url: "/recurring",
      icon: Repeat,
      isActive: false,
    },
    {
      title: "Budgets",
      url: "/budgets",
      icon: Target,
      isActive: false,
    },
    {
      title: "Savings",
      url: "/savings",
      icon: PiggyBank,
      isActive: false,
    },
    {
      title: "Wishlist",
      url: "/wishlist",
      icon: Gift,
      isActive: false,
    },
    {
      title: "Statistics",
      url: "/stats",
      icon: BarChart3,
      isActive: false,
    },
  ],
}

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  session: Session | null,
}

export function AppSidebar({ session, ...props }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon" {...props} variant="inset">
      <SidebarHeader>
        <AppLogo />
      </SidebarHeader>
      <SidebarContent className="overflow-hidden rounded-t-lg">
        <div className="overflow-auto h-full">
          <NavMain items={data.navMain} />
          {/* <NavProjects projects={data.projects} /> */}
        </div>
      </SidebarContent>
      <SidebarFooter>
        <VersionLabel className="px-2 group-data-[collapsible=icon]:hidden" />
        <NavUser session={session}/>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
