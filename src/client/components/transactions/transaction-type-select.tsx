import { useTranslation } from "react-i18next"
import { cn } from "@/client/lib/utils"

type TransactionType = "income" | "expense" | "transfer"

export default function TransactionTypeSelect({ value, setValue }: { value: TransactionType; setValue: (value: TransactionType) => void }) {
  const { t } = useTranslation("general")

  return (
    <div className="grid w-full grid-cols-3 border-b">
      {(["expense", "income", "transfer"] as const).map((type) => (
        <button
          key={type}
          type="button"
          aria-pressed={value === type}
          // E, I and T switch type from the keyboard
          title={type[0]!.toUpperCase()}
          onClick={() => setValue(type)}
          className={cn("-mb-px border-b-2 py-2 text-sm", value === type ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
        >
          {t(type)}
        </button>
      ))}
    </div>
  )
}
