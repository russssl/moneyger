import { createContext, lazy, type ReactNode, Suspense, useContext, useEffect, useMemo, useState } from "react"
import { useVersion } from "@/client/hooks/use-version"
import { useFetch } from "@/client/hooks/use-api"
import { releasesUpTo } from "@/client/lib/changelog"
import { isNewer, semver } from "@/semver"
import { type Wallet } from "@/server/db/wallet"

const ChangelogModal = lazy(() => import("./changelog-modal"))

const READ = "LATEST_RELEASE_READ"
const lastRead = () => {
  const read = localStorage.getItem(READ)
  return read && semver(read) ? read : null
}

const ChangelogContext = createContext<() => void>(() => undefined)
export const useOpenChangelog = () => useContext(ChangelogContext)

export function ChangelogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { data: version } = useVersion()
  const { data: wallets } = useFetch<Wallet[]>("/api/wallets", { queryKey: ["wallets", "list"] })
  const current = version?.version
  const releases = useMemo(() => (current ? releasesUpTo(current) : []), [current])
  const newest = releases[0]?.version
  const isNewUser = wallets?.length === 0

  useEffect(() => {
    if (!wallets || !current || !semver(current) || !newest) return
    const read = lastRead()
    if (!read && isNewUser) localStorage.setItem(READ, newest)
    else if (!read || isNewer(newest, read)) setOpen(true)
  }, [wallets, isNewUser, current, newest])

  const close = () => {
    const read = lastRead()
    if (current && semver(current) && newest && (!read || isNewer(newest, read))) localStorage.setItem(READ, newest)
    setOpen(false)
  }

  return (
    <ChangelogContext.Provider value={() => setOpen(true)}>
      {children}
      {open && newest && <Suspense fallback={null}><ChangelogModal releases={releases} onClose={close} /></Suspense>}
    </ChangelogContext.Provider>
  )
}
