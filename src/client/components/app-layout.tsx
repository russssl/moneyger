import { type ReactNode, useEffect } from "react"
import { SidebarInset, SidebarProvider } from "@/client/components/ui/sidebar"
import { ChangelogProvider } from "@/client/components/changelog/changelog-provider"
import { AppSidebar } from "@/client/components/layout/app-sidebar"
import { BottomBar } from "@/client/components/layout/bottom-bar"
import { EnvironmentBadge } from "@/client/components/layout/environment-badge"
import PersistentModals from "@/client/components/common/persistent-modals"
import { useAuth } from "@/client/hooks/use-auth"
import { useUpdateNotice } from "@/client/hooks/use-update-notice"

export function AppLayout({ children }: { children: ReactNode }) {
  const { data: session } = useAuth()
  const userId = session?.user.id
  useUpdateNotice()

  // Days and months in stats follow the browser's time zone
  useEffect(() => {
    if (!userId) return
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    void fetch("/api/user", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timezone }) })
  }, [userId])

  return (
    <>
      <div className="fixed top-2 right-2 z-50 md:top-4 md:right-4">
        <EnvironmentBadge />
      </div>
      {session ? (
        <ChangelogProvider>
          <SidebarProvider defaultOpen={true}>
            <AppSidebar session={session} className="hidden md:flex" />
            <SidebarInset className="min-w-0">
              <div className="min-w-0 pb-safe-area md:pb-12">{children}</div>
            </SidebarInset>
            <div className="md:hidden fixed bottom-0 left-0 w-full">
              <BottomBar updateList={() => window.location.reload()} />
            </div>
            <PersistentModals />
          </SidebarProvider>
        </ChangelogProvider>
      ) : (
        <div className="pb-safe-area md:pb-12">{children}</div>
      )}
    </>
  )
}
