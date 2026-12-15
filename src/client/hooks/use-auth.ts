import { useQuery } from "@tanstack/react-query"
import { authClient } from "./auth-client"

export function useAuth() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const { data: session, error } = await authClient.getSession()
      // A failed request isn't a logout: throwing keeps the last known session and retries
      if (error && error.status !== 401 && error.status !== 403) throw new Error(error.message ?? "Session request failed")
      return session ?? null
    },
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 4,
  })

  return {
    data,
    user: data?.user ?? null,
    session: data?.session ?? null,
    isAuthenticated: !!data,
    isLoading,
    isPending: isLoading,
    error,
    refetch,
  }
}
