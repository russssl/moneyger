import { SidebarTrigger, SidebarContext } from "@/client/components/ui/sidebar";
import { useIsMobile } from "@/client/hooks/use-mobile";
import { useContext } from "react";

function SafeSidebarTrigger() {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
  const context = useContext(SidebarContext);
  if (!context) {
    return null;
  }
  return <SidebarTrigger />;
}

// Every page has its own heading, so the bar only holds the sidebar toggle (phones use the bottom bar)
export default function PagesHeader() {
  const isMobile = useIsMobile();
  if (isMobile) return null;
  return (
    <div className="px-3 pt-3 sm:px-4 md:px-6">
      <SafeSidebarTrigger />
    </div>
  )
}
