import { createFileRoute, Navigate } from "@tanstack/react-router"
import { AppLayout } from "@/client/components/app-layout"
import PagesHeader from "@/client/components/layout/pages-header"
import WishlistView from "@/client/components/wishlist/wishlist-view"
import { useAuth } from "@/client/hooks/use-auth"

export const Route = createFileRoute("/wishlist")({
  component: WishlistPage,
})

function WishlistPage() {
  const { data: session, isLoading } = useAuth()

  if (isLoading) return null
  if (!session) return <Navigate to="/login" />

  return (
    <AppLayout>
      <div className="min-h-screen bg-background">
        <PagesHeader />
        <WishlistView />
      </div>
    </AppLayout>
  )
}
