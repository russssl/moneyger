import { ChevronsUpDown, LogOut, Moon, Sun, Settings } from "lucide-react"
import { useTheme } from "@/client/components/common/theme-provider"
import { Avatar, AvatarFallback} from "@/client/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/client/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/client/components/ui/sidebar"
import { VersionLabel } from "@/client/components/layout/version-label"
import { useVersion } from "@/client/hooks/use-version"
import { LoadingSpinner } from "@/client/components/ui/loading"
import { useTranslation } from "react-i18next"
import { type Session, signOut } from "@/client/hooks/use-session";
function CurrentThemeIcon() {
  const { resolvedTheme } = useTheme()
  return (
    <div className="flex items-center gap-2">
      {resolvedTheme === "dark" ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </div>
  )
}
import { useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"

function useSetTheme() {
  // "system" is not "light", so go by what is actually showing
  const { resolvedTheme, setTheme } = useTheme()
  return (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setTheme(resolvedTheme === "dark" ? "light" : "dark")
  }
}
export function NavUser({
  session,
}: {
  session: Session | null,
}) {
  const { isMobile } = useSidebar()
  const { data: version } = useVersion()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { t } = useTranslation("navbar")
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <span className="relative">
                <Avatar className="h-8 w-8 rounded-lg">
                  {/* <AvatarImage src={user.avatar} alt={user.username} /> */}
                  <AvatarFallback className="rounded border-dashed border-3">
                    {session?.user?.name?.[0] ?? ""}
                  </AvatarFallback>
                </Avatar>
                {version?.update && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500" />}
              </span>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{
                  session ? 
                    <>
                      {session.user.name}
                    </> 
                    : <LoadingSpinner/> }</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">
                    {session?.user?.name?.[0] ?? ""}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">
                    {session ? 
                      session.user.name
                      : <LoadingSpinner></LoadingSpinner>}
                  </span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => window.location.href = "/settings"}>
                <Settings />
                {t("settings")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={useSetTheme()}>
                <CurrentThemeIcon />
                {t("theme")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void signOut({
              fetchOptions: {
                onSuccess: () => {
                  queryClient.clear()
                  void navigate({ to: "/login", replace: true })
                }
              }
            })}>
              <LogOut />
              {t("logout")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <VersionLabel />
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
