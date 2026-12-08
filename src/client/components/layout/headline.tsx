import { type ReactNode } from "react"
import { cn } from "@/client/lib/utils"

/** The one big number a page opens with: what it is, the amount, then any detail. */
export function Headline({ label, value, negative, title, children }: { label: string; value: ReactNode; negative?: boolean; title?: string; children?: ReactNode }) {
  return (
    <div title={title}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-4xl font-medium tracking-tight", negative && "text-negative")}>{value}</p>
      {children && <div className="mt-1 text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}
