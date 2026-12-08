
import { DateTime } from "luxon"
import { CalendarIcon } from "lucide-react"
import { cn } from "@/client/lib/utils"
import { Button } from "@/client/components/ui/button"
import { Calendar } from "@/client/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/client/components/ui/popover"
import { useState } from "react"

interface DatePickerProps {
  value?: Date;
  onChange?: (date: Date | undefined) => void;
  label?: string;
  closeOnSelect?: boolean;
  placeholder?: string;
  /** Days before this can't be picked, and the today/yesterday shortcuts are hidden */
  minDate?: Date;
}

export default function DatePicker({ value, onChange, closeOnSelect = true, placeholder, minDate }: DatePickerProps) {
  const [open, setOpen] = useState<boolean>(false)

  /**
   * Checks if the given date matches the preset type.
   * @param date The date to check.
   * @param preset "today" | "yesterday" | "tomorrow"
   */
  const isPresetSelected = (date: Date | undefined, preset: "today" | "yesterday" | "tomorrow") => {
    if (!date) return false;
    const target = DateTime.now().plus({
      days: preset === "tomorrow" ? 1 : preset === "yesterday" ? -1 : 0,
    });
    return DateTime.fromJSDate(date).toFormat("yyyy-MM-dd") === target.toFormat("yyyy-MM-dd");
  };

  return (
    <div className="flex flex-col space-y-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant={"outline"}
            className={cn(
              "w-full justify-start text-left font-normal gap-2",
              !value && "text-muted-foreground"
            )}
          >
            <span className="flex-1 truncate">
              {value ? DateTime.fromJSDate(value).toFormat("DDD") : placeholder}
            </span>
            <CalendarIcon className="h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-auto p-0 z-[100] pointer-events-auto rounded-lg border"
          align="start"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerDownOutside={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest("[role=\"dialog\"]") || target.closest("[data-radix-dialog-overlay]")) {
              e.preventDefault();
            }
          }}
          onInteractOutside={(e) => {
            const target = e.target as HTMLElement;
            if (target.closest("[role=\"dialog\"]") || target.closest("[data-radix-dialog-overlay]")) {
              e.preventDefault();
            }
          }}
        >
          {!minDate && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="px-2 pt-2 pb-1"
            >
              <div className="flex gap-1">
                <Button
                  variant={isPresetSelected(value, "today") ? "default" : "secondary"}
                  size="sm"
                  className="rounded-md px-2.5 py-1.5 h-8 text-xs font-medium"
                  onClick={() => {
                    onChange?.(new Date());
                    if (closeOnSelect) setOpen(false);
                  }}
                >
                  Today
                </Button>
                <Button
                  variant={isPresetSelected(value, "yesterday") ? "default" : "secondary"}
                  size="sm"
                  className="rounded-md px-2.5 py-1.5 h-8 text-xs font-medium"
                  onClick={() => {
                    const yesterday = new Date();
                    yesterday.setDate(yesterday.getDate() - 1);
                    onChange?.(yesterday);
                    if (closeOnSelect) setOpen(false);
                  }}
                >
                  Yesterday
                </Button>
                <Button
                  variant={isPresetSelected(value, "tomorrow") ? "default" : "secondary"}
                  size="sm"
                  className="rounded-md px-2.5 py-1.5 h-8 text-xs font-medium"
                  onClick={() => {
                    const tomorrow = new Date();
                    tomorrow.setDate(tomorrow.getDate() + 1);
                    onChange?.(tomorrow);
                    if (closeOnSelect) setOpen(false);
                  }}
                >
                  Tomorrow
                </Button>
              </div>
            </div>
          )}
          <Calendar
            className={minDate ? undefined : "pt-0"}
            mode="single"
            selected={value}
            defaultMonth={value}
            disabled={minDate ? { before: minDate } : undefined}
            onSelect={(date) => {
              onChange?.(date)
              if (closeOnSelect) {
                setOpen(false)
              }
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
