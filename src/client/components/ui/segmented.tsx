import { cn } from "@/client/lib/utils"

/** A short row of choices where one is always picked. */
export function Segmented<T extends string | number>({ options, value, onChange, fill }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; /** Stretch across the width, choices sharing it equally */ fill?: boolean }) {
  return (
    <div className={cn("gap-0.5 bg-muted p-1", fill ? "flex w-full" : "inline-flex w-fit")}>
      {options.map((option) => (
        <button key={option.value} type="button" onClick={() => onChange(option.value)} aria-pressed={value === option.value} className={cn("px-3 py-1 text-xs", fill && "flex-1", value === option.value ? "bg-background font-medium" : "text-muted-foreground")}>
          {option.label}
        </button>
      ))}
    </div>
  )
}
