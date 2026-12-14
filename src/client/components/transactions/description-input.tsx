import { useId, useState } from "react"
import { Input } from "@/client/components/ui/input"
import { useFetch } from "@/client/hooks/use-api"
import { cn } from "@/client/lib/utils"

export type Suggestion = { description: string; type: string; walletId: string; categoryId: string | null }

/** A description field that offers what was entered before. */
export default function DescriptionInput({ type, value, onChange, onPick, placeholder, suggest }: {
  type: string
  value: string
  onChange: (value: string) => void
  onPick: (suggestion: Suggestion) => void
  placeholder?: string
  suggest: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { data } = useFetch<Suggestion[]>(suggest ? "/api/transactions/suggestions" : null, { queryKey: ["transactions", "suggestions"] })

  const typed = value.trim().toLowerCase()
  const matches = !suggest || !open || !typed ? [] : (data ?? [])
    .filter((s) => s.type === type && s.description.toLowerCase().includes(typed) && s.description.toLowerCase() !== typed)
    // Ones that start with what was typed come first; otherwise the most used
    .sort((a, b) => Number(b.description.toLowerCase().startsWith(typed)) - Number(a.description.toLowerCase().startsWith(typed)))
    .slice(0, 5)

  const pick = (suggestion: Suggestion) => {
    setOpen(false)
    onPick(suggestion)
  }

  return (
    <div>
      <Input
        placeholder={placeholder}
        value={value}
        className="w-full"
        autoComplete="off"
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={id}
        aria-activedescendant={matches[active] ? `${id}-${active}` : undefined}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!matches.length) return
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            setActive((i) => e.key === "ArrowDown" ? Math.min(i + 1, matches.length - 1) : Math.max(i - 1, -1))
          } else if (e.key === "Enter" && matches[active]) {
            // Takes the suggestion; without one highlighted, Enter still saves
            e.preventDefault()
            e.stopPropagation()
            pick(matches[active])
          }
        }}
      />
      {/* In the flow rather than floating, so the dialog can't clip it */}
      {matches.length > 0 && (
        <ul id={id} role="listbox" className="mt-1 border">
          {matches.map((s, i) => (
            <li
              key={s.description}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn("cursor-pointer truncate px-3 py-2 text-sm hover:bg-muted", i === active && "bg-muted")}
              // Before the blur, which would close the list
              onMouseDown={(e) => { e.preventDefault(); pick(s) }}
            >
              {s.description}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
