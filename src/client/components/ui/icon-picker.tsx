import * as React from "react";
import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/client/components/ui/popover";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { cn } from "@/client/lib/utils";
import { type LucideProps } from "lucide-react";
import * as LucideIcons from "lucide-react";
import { iconsData } from "./icons-data";
import { useVirtualizer } from "@tanstack/react-virtual";

export type IconName = (typeof iconsData)[number]["name"];
export type IconData = (typeof iconsData)[number];

interface IconPickerProps extends Omit<React.ComponentPropsWithoutRef<typeof PopoverTrigger>, "onSelect" | "onOpenChange"> {
  value?: IconName;
  defaultValue?: IconName;
  onValueChange?: (value: IconName) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  searchable?: boolean;
  searchPlaceholder?: string;
  triggerPlaceholder?: string;
  iconsList?: IconData[];
  categorized?: boolean;
  modal?: boolean;
}

function toPascalCase(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

const IconRenderer = React.memo(({ name, ...props }: { name: IconName } & LucideProps) => {
  return <Icon name={name} {...props} />;
});
IconRenderer.displayName = "IconRenderer";

const ALL_ICONS: IconData[] = iconsData.filter((icon) => {
  const pascal = toPascalCase(icon.name);
  return pascal in LucideIcons;
});

const COLS = 5;
const ROW_HEIGHT = 44; // button 40 + gap 4
const GAP = 8;

const IconPicker = React.forwardRef<React.ElementRef<typeof PopoverTrigger>, IconPickerProps>(
  (
    {
      value,
      defaultValue,
      onValueChange,
      open,
      defaultOpen,
      onOpenChange,
      children,
      searchable = true,
      searchPlaceholder = "Search icons...",
      triggerPlaceholder = "Select an icon",
      iconsList,
      categorized: _categorized,
      modal = false,
      ...props
    },
    ref,
  ) => {
    const [selectedIcon, setSelectedIcon] = useState<IconName | undefined>(defaultValue);
    const [isOpen, setIsOpen] = useState(defaultOpen || false);
    const [search, setSearch] = useState("");

    const iconsToUse = useMemo(() => iconsList || ALL_ICONS, [iconsList]);

    const filteredIcons = useMemo(() => {
      const q = search.trim().toLowerCase();
      if (!q) return iconsToUse;
      return iconsToUse.filter((icon) => {
        if (icon.name.toLowerCase().includes(q)) return true;
        if (icon.tags.some((tag) => tag.toLowerCase().includes(q))) return true;
        if (icon.categories.some((cat) => cat.toLowerCase().includes(q))) return true;
        return false;
      });
    }, [search, iconsToUse]);

    // Chunk into rows for virtualization (5 icons per row)
    const rows = useMemo(() => {
      const r: IconData[][] = [];
      for (let i = 0; i < filteredIcons.length; i += COLS) r.push(filteredIcons.slice(i, i + COLS));
      return r;
    }, [filteredIcons]);

    const parentRef = useRef<HTMLDivElement>(null);

    const virtualizer = useVirtualizer({
      count: rows.length,
      getScrollElement: () => parentRef.current,
      estimateSize: () => ROW_HEIGHT,
      gap: GAP,
      overscan: 5,
    });

    // Reset scroll when search changes – lazy load from top
    useEffect(() => {
      if (parentRef.current) parentRef.current.scrollTop = 0;
      virtualizer.scrollToOffset(0);
      virtualizer.measure();
    }, [search, virtualizer]);

    // Measure on open for correct height
    const handleOpenChange = useCallback(
      (newOpen: boolean) => {
        if (open === undefined) setIsOpen(newOpen);
        onOpenChange?.(newOpen);
        if (!newOpen) setSearch("");
        else requestAnimationFrame(() => virtualizer.measure());
      },
      [open, onOpenChange, virtualizer],
    );

    const handleValueChange = useCallback(
      (icon: IconName) => {
        if (value === undefined) setSelectedIcon(icon);
        onValueChange?.(icon);
      },
      [value, onValueChange],
    );

    const handleIconClick = useCallback(
      (iconName: IconName, e?: React.MouseEvent) => {
        e?.stopPropagation();
        e?.preventDefault();
        handleValueChange(iconName);
        if (open === undefined) setIsOpen(false);
        onOpenChange?.(false);
        setSearch("");
      },
      [handleValueChange, open, onOpenChange],
    );

    const currentValue = value ?? selectedIcon;
    const virtualItems = virtualizer.getVirtualItems();

    return (
      <Popover open={open ?? isOpen} onOpenChange={handleOpenChange} modal={modal}>
        <PopoverTrigger ref={ref} asChild {...props}>
          {children || (
            <Button variant="outline" className="w-full justify-start">
              {currentValue ? (
                <>
                  <Icon name={currentValue} className="mr-2 h-4 w-4" /> {currentValue}
                </>
              ) : (
                triggerPlaceholder
              )}
            </Button>
          )}
        </PopoverTrigger>
        <PopoverContent
          className="w-80 p-2 z-[100]"
          onPointerDownOutside={(e) => {
            const target = e.target as HTMLElement;
            const isDialogElement = target.closest("[role=\"dialog\"]") || target.closest("[data-radix-dialog-overlay]");
            if (isDialogElement) e.preventDefault();
          }}
          onInteractOutside={(e) => {
            const target = e.target as HTMLElement;
            const isDialogElement = target.closest("[role=\"dialog\"]") || target.closest("[data-radix-dialog-overlay]");
            if (isDialogElement) e.preventDefault();
          }}
        >
          <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
            {searchable && (
              <Input
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mb-2"
                autoFocus
              />
            )}
            <div ref={parentRef} className="max-h-60 overflow-auto pr-1" style={{ scrollbarWidth: "thin" }}>
              {filteredIcons.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-8">No icon found</div>
              ) : (
                <div style={{ height: `${virtualizer.getTotalSize()}px`, width: "100%", position: "relative" }}>
                  {virtualItems.map((virtualRow) => {
                    const row = rows[virtualRow.index];
                    if (!row) return null;
                    return (
                      <div
                        key={virtualRow.key}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          height: `${virtualRow.size}px`,
                          transform: `translateY(${virtualRow.start}px)`,
                        }}
                      >
                        <div className="grid grid-cols-5 gap-2">
                          {row.map((icon) => (
                            <button
                              key={icon.name}
                              title={icon.name}
                              aria-label={icon.name}
                              className={cn(
                                "p-2 rounded-md border hover:bg-foreground/10 transition flex items-center justify-center h-10 w-full",
                                currentValue === icon.name && "bg-foreground/10 border-foreground/20 ring-1 ring-foreground/20",
                              )}
                              onClick={(e) => handleIconClick(icon.name, e)}
                              type="button"
                            >
                              <IconRenderer name={icon.name} className="h-5 w-5" />
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </PopoverContent>
      </Popover>
    );
  },
);
IconPicker.displayName = "IconPicker";

interface IconProps extends Omit<LucideProps, "ref"> {
  name: IconName;
}

const Icon = React.forwardRef<SVGSVGElement, IconProps>(({ name, ...props }, ref) => {
  const pascal = toPascalCase(name);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Comp = (LucideIcons as any)[pascal] as React.ComponentType<LucideProps & { ref?: React.Ref<SVGSVGElement> }> | undefined;
  if (!Comp) return null;
  return React.createElement(Comp as React.ComponentType<LucideProps>, { ...props, ref } as LucideProps);
});
Icon.displayName = "Icon";

export { IconPicker, Icon };
