import type * as React from "react"
import { Calendar as CalendarIcon } from "lucide-react"
import { type DateRange } from "react-day-picker"
import { DateTime } from "luxon"

import { cn } from "@/client/lib/utils"
import { Button } from "@/client/components/ui/button"
import { Calendar } from "@/client/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/client/components/ui/popover"

interface DatePickerWithRangeProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: DateRange
  onValueChange?: (date: DateRange | undefined) => void
  placeholder?: string
}

const presets = [
  { label: "Last week", getValue: () => ({ from: DateTime.now().minus({ weeks: 1 }).startOf("week").toJSDate(), to: DateTime.now().minus({ weeks: 1 }).endOf("week").toJSDate() }) },
  { label: "Last month", getValue: () => ({ from: DateTime.now().minus({ months: 1 }).startOf("month").toJSDate(), to: DateTime.now().minus({ months: 1 }).endOf("month").toJSDate() }) },
  { label: "Last 3 months", getValue: () => ({ from: DateTime.now().minus({ months: 2 }).startOf("month").toJSDate(), to: DateTime.now().endOf("month").toJSDate() }) },
  { label: "Last year", getValue: () => ({ from: DateTime.now().minus({ years: 1 }).startOf("year").toJSDate(), to: DateTime.now().minus({ years: 1 }).endOf("year").toJSDate() }) },
]

export function DatePickerWithRange({ className, value, onValueChange, placeholder = "Pick a date range" }: DatePickerWithRangeProps) {
  return (
    <div className={cn("grid gap-2", className)}>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            id="date"
            variant="outline"
            className={cn("h-9 w-full justify-start text-left font-normal bg-background hover:bg-background", !value?.from && "text-muted-foreground")}
          >
            <CalendarIcon className="mr-2 h-4 w-4" />
            {value?.from ? (
              value.to ? (
                <>
                  {DateTime.fromJSDate(value.from).toFormat("LLL dd, y")} – {DateTime.fromJSDate(value.to).toFormat("LLL dd, y")}
                </>
              ) : (
                DateTime.fromJSDate(value.from).toFormat("LLL dd, y")
              )
            ) : (
              <span>{placeholder}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <div className="flex flex-col sm:flex-row">
            <div className="hidden sm:flex flex-col gap-1 p-3 border-r bg-muted/30 min-w-[150px]">
              <p className="text-xs font-medium text-muted-foreground px-2 py-1">Presets</p>
              {presets.map((preset) => (
                <Button
                  key={preset.label}
                  variant="ghost"
                  size="sm"
                  className="justify-start h-7 text-xs font-normal"
                  onClick={() => onValueChange?.(preset.getValue())}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <Calendar
              mode="range"
              selected={value}
              onSelect={onValueChange}
              numberOfMonths={2}
              showOutsideDays={false}
              defaultMonth={value?.from}
              className="p-3"
            />
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// Keep alias for compatibility
export function DateRangePicker(props: DatePickerWithRangeProps) {
  return <DatePickerWithRange {...props} />
}
