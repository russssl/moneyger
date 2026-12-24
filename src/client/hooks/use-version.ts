import { useFetch } from "@/client/hooks/use-api"

type Version = { version: string; update: { version: string; url: string } | null }

export const useVersion = () => useFetch<Version>("/api/version", { queryKey: ["version"] })
