import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { useQueryClient } from "@tanstack/react-query"
import { Check, ExternalLink, FlaskConical, Gift, GripVertical, Pencil, Plus, Trash2, Undo2 } from "lucide-react"
import { DateTime } from "luxon"
import { type ReactNode, useState } from "react"
import { useConfirmDelete } from "@/client/components/common/confirm-delete"
import { useTranslation } from "react-i18next"
import { Link } from "@tanstack/react-router"
import { toast } from "sonner"
import { ErrorAlert } from "@/client/components/common/error-alert"
import { NoItems } from "@/client/components/common/no-items"
import { Headline } from "@/client/components/layout/headline"
import { PageContainer, PageHeading } from "@/client/components/layout/page-heading"
import { useForecast } from "@/client/components/timeline/use-forecast"
import { money, shortDate } from "@/client/components/timeline/wallet-lane"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import { Button } from "@/client/components/ui/button"
import { Segmented } from "@/client/components/ui/segmented"
import { Skeleton } from "@/client/components/ui/skeleton"
import { useFetch, useMutation } from "@/client/hooks/use-api"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn } from "@/client/lib/utils"
import ItemForm from "./item-form"
import { inMain, payingLane, plan, priceIn, type Plan, type When, type WishItem } from "./math"

/** The site an item links to, or null for a link that can't be read (older items weren't checked). */
function hostOf(url: string | null) {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null
  } catch {
    return null
  }
}

function SortableRow({ id, label, className, children }: { id: string; label: string; className: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      aria-label={label}
      title={label}
      className="-ml-1 mt-0.5 shrink-0 cursor-grab touch-none text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  )
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(className, isDragging && "z-20 bg-background shadow-lg")}>
      {children(handle)}
    </li>
  )
}

export default function WishlistView() {
  const { t } = useTranslation("timeline")
  const color = useWalletColors()
  const [months, setMonths] = useState<3 | 6>(6)
  const [editing, setEditing] = useState<WishItem | "new">()
  const [buying, setBuying] = useState<WishItem>()
  // The forecast is the slow part, and this page only reads it
  const { data: forecast, error } = useForecast(months, [], 60_000)
  const { data, isLoading } = useFetch<WishItem[]>("/api/wishlist", { queryKey: ["wishlist"] })
  const update = useMutation<{ id: string } & Record<string, unknown>, WishItem>((d) => `/api/wishlist/${d.id}`, "POST", { invalidates: [["wishlist"]] })
  const remove = useMutation<{ id: string }, unknown>((d) => `/api/wishlist/${d.id}`, "DELETE", { invalidates: [["wishlist"]] })

  const queryClient = useQueryClient()
  const order = useMutation<{ ids: string[] }, unknown>("/api/wishlist/order", "POST", { invalidates: [["wishlist"]] })
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  const items = data ?? []
  const wanted = items.filter((i) => !i.boughtAt)
  const bought = items.filter((i) => i.boughtAt)

  const { ask, dialog: confirmDialog } = useConfirmDelete()
  const removeItem = (item: WishItem) => ask({
    title: t("wishlist.delete_title"),
    description: item.name,
    onConfirm: async () => {
      await remove.mutateAsync({ id: item.id })
      toast(t("wishlist.removed", { name: item.name }))
    },
  })

  const actions = (item: WishItem) => (
    <>
      <Button asChild size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground">
        <Link to="/timeline" search={{ try: item.id }} aria-label={t("wishlist.try")} title={t("wishlist.try")}><FlaskConical className="h-4 w-4" /></Link>
      </Button>
      <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label={t("wishlist.bought")} title={t("wishlist.bought")} onClick={() => setBuying(item)}><Check className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label={t("wishlist.edit_item")} title={t("wishlist.edit_item")} onClick={() => setEditing(item)}><Pencil className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-negative" aria-label={t("remove")} title={t("remove")} onClick={() => removeItem(item)}><Trash2 className="h-4 w-4" /></Button>
    </>
  )

  const heading = (
    <PageHeading
      title={t("wishlist.title")}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={months} onChange={setMonths} options={([3, 6] as const).map((m) => ({ value: m, label: t("months", { count: m }) }))} />
          <Button size="sm" onClick={() => setEditing("new")} disabled={!forecast}><Plus className="mr-1.5 h-4 w-4" />{t("wishlist.add_item")}</Button>
        </div>
      }
    />
  )

  if (error) return <PageContainer>{heading}<ErrorAlert error={error} /></PageContainer>
  if (!forecast || isLoading) return <PageContainer>{heading}<Skeleton className="h-96 w-full" /></PageContainer>

  const rows = plan(forecast, wanted)
  const reorder = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const ids = rows.map((r) => r.item.id)
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
    queryClient.setQueryData<WishItem[]>(["wishlist"], (old) => old?.map((i) => (moved.includes(i.id) ? { ...i, position: moved.indexOf(i.id) } : i)))
    order.mutateAsync({ ids: moved }).catch(() => void queryClient.invalidateQueries({ queryKey: ["wishlist"] }))
  }
  const priced = rows.filter((r) => r.main !== undefined)
  const total = priced.reduce((sum, r) => sum + r.main!, 0)
  const now = priced.filter((r) => r.likely.state === "now")
  const free = Math.max(0, forecast.safeToSpend.amount)
  const spent = bought.reduce((sum, i) => sum + (inMain(forecast, i) ?? 0), 0)

  const dates = forecast.wallets[0]?.points.map((p) => p.date) ?? []
  const horizon = dates.length || months * 30
  const end = dates[horizon - 1] ?? forecast.today
  const today = DateTime.fromISO(forecast.today)
  const fraction = (date: string) => Math.min(1, Math.max(0, DateTime.fromISO(date).diff(today, "days").days / horizon))
  const reach = (w: When) => (w.state === "on" ? fraction(w.date) : w.state === "later" ? 1 : 0)
  // Each month's start along the bar; the first column is the rest of this month
  const ticks: { date: DateTime; at: number }[] = []
  for (let d = today.startOf("month").plus({ months: 1 }); d.diff(today, "days").days < horizon; d = d.plus({ months: 1 }) ) {
    ticks.push({ date: d, at: fraction(d.toISODate()!) })
  }
  const columns = [{ date: today, at: 0 }, ...ticks].map((column, i, all) => ({ ...column, end: all[i + 1]?.at ?? 1 }))

  // Everything together, in the planned order: the day the last one can be bought
  const everything: When = priced.some((r) => r.likely.state === "later") ? { state: "later" }
    : priced.length ? priced.map((r) => r.likely).reduce<When>((last, w) => (w.state === "on" && (last.state !== "on" || w.date > last.date) ? w : last), { state: "now" }) : { state: "unknown" }
  const word = (w: When) => w.state === "now" ? t("wishlist.now_short") : w.state === "on" ? t("wishlist.by", { date: shortDate(w.date) }) : w.state === "later" ? t("wishlist.later", { date: shortDate(end) }) : t("wishlist.no_rate")

  // What is left to spend until payday after each item that can be bought now, taken in the planned order
  let remaining = free
  const left = new Map<string, number>()
  for (const r of rows) {
    if (r.likely.state !== "now" || r.main === undefined) continue
    remaining -= r.main
    left.set(r.item.id, remaining)
  }

  const status = ({ likely, safe }: Plan) => {
    if (likely.state === "unknown") return t("wishlist.no_rate")
    if (likely.state === "later") return t("wishlist.later", { date: shortDate(end) })
    const first = likely.state === "now" ? t("wishlist.likely_now") : t("wishlist.likely_from", { date: shortDate(likely.date) })
    if (safe.state === "now") return t("wishlist.safe_now")
    if (safe.state === "on") return `${first} · ${t("wishlist.safe_from", { date: shortDate(safe.date) })}`
    return `${first} · ${t("wishlist.not_safe", { date: shortDate(end) })}`
  }

  const stat = (name: string, value: string, note?: string) => (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{name}</p>
      <p className="break-words font-mono text-lg font-medium leading-tight">{value}</p>
      {note && <p className="truncate text-xs text-muted-foreground">{note}</p>}
    </div>
  )

  const buyingLane = buying && payingLane(forecast, buying)
  const buyingAmount = buying && buyingLane ? priceIn(forecast, buying, buyingLane) : undefined

  return (
    <PageContainer>
      {heading}
      {confirmDialog}

      {!wanted.length ? (
        <NoItems icon={Gift} title={t("wishlist.empty_title")} description={t("wishlist.empty")} button={{ text: t("wishlist.add_item"), onClick: () => setEditing("new") }} />
      ) : (
        <>
          <Headline label={t("wishlist.on_list")} value={money(total, forecast.currency)}>
            {t("wishlist.items", { count: wanted.length })}
            {priced.length > 0 && ` · ${t("wishlist.average", { amount: money(total / priced.length, forecast.currency) })}`}
          </Headline>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t-2 border-foreground/80 pt-3 md:grid-cols-3">
            {stat(t("wishlist.buy_now"), `${now.length} of ${wanted.length}`, now.length ? t("wishlist.in_order", { amount: money(now.reduce((s, r) => s + r.main!, 0), forecast.currency) }) : undefined)}
            {stat(t("wishlist.all_of_it"), word(everything), t("wishlist.in_this_order"))}
            {stat(t("wishlist.free_to_spend"), money(free, forecast.currency), t("wishlist.until", { date: shortDate(forecast.safeToSpend.payday) }))}
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="text-sm font-medium">{t("wishlist.when")}</h2>
            <p className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><i className="h-2 w-4 bg-foreground/70" />{t("wishlist.legend_likely")}</span>
              <span className="flex items-center gap-1.5"><i className="h-2 w-4 bg-foreground/30" />{t("wishlist.legend_safe")}</span>
            </p>
          </div>

          <div>
            {/* The same horizontal scale as every bar below */}
            <div className="relative ml-3 h-6 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {columns.map((column) => (
                <span
                  key={column.at}
                  className={cn("absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap", column.at > 0 && "border-l border-foreground/25 pl-1.5")}
                  style={{ left: `${column.at * 100}%`, width: `${(column.end - column.at) * 100}%` }}
                >
                  {column.end - column.at >= 0.06 && (column.date.month === 1 && column.at > 0 ? column.date.toFormat("LLL yyyy") : column.date.toFormat("LLL"))}
                </span>
              ))}
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}>
              <SortableContext items={rows.map((r) => r.item.id)} strategy={verticalListSortingStrategy}>
                <ul className="divide-y divide-border/60 border-t">
                  {rows.map((row) => {
                    const { item, lane, main, likely, safe, target } = row
                    const host = hostOf(item.url)
                    const days = Math.floor(DateTime.now().diff(DateTime.fromISO(item.createdAt), "days").days)
                    const meta = [
                      item.priority === 0 ? t("wishlist.must_have") : item.priority === 2 ? t("wishlist.maybe") : null,
                      lane?.name,
                      days > 0 ? t("wishlist.on_list_for", { count: days }) : t("wishlist.added_today"),
                    ].filter(Boolean).join(" · ")
                    const hatch = { backgroundImage: "repeating-linear-gradient(135deg, hsl(var(--foreground) / 0.35) 0 2px, transparent 2px 6px)" }
                    const after = left.get(item.id)
                    return (
                      <SortableRow key={item.id} id={item.id} label={t("wishlist.reorder")} className="group relative space-y-2 py-3 pl-3">
                        {(handle) => (
                          <>
                            <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded" style={{ backgroundColor: lane ? color(lane.walletId) : undefined }} />
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-start gap-2">
                                {handle}
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium">{item.name}</p>
                                  <p className={cn("text-sm", safe.state === "now" ? "text-positive" : likely.state === "later" ? "text-amber-600 dark:text-amber-500" : "text-foreground/80")}>{status(row)}</p>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {meta}
                                    {host && <> · <a href={item.url!} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 underline underline-offset-2">{host}<ExternalLink className="h-3 w-3" /></a></>}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-start gap-1">
                                {/* On wide screens they appear with the row, as in Transactions */}
                                <div className="-my-1 hidden md:flex md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">{actions(item)}</div>
                                <div className="text-right">
                                  <p className="font-mono text-sm font-medium">{money(Number(item.price), item.currency)}</p>
                                  {item.currency !== forecast.currency && main !== undefined && <p className="font-mono text-xs text-muted-foreground">≈ {money(main, forecast.currency)}</p>}
                                </div>
                              </div>
                            </div>

                            {/* Solid until it is likely affordable, fainter until it is safe, hatched where it isn't */}
                            <div className="relative h-3 bg-muted/60" role="img" aria-label={status(row)}>
                              {columns.map((column, i) => i % 2 === 1 && (
                                <span key={column.at} aria-hidden className="absolute inset-y-0 bg-foreground/[0.07]" style={{ left: `${column.at * 100}%`, width: `${(column.end - column.at) * 100}%` }} />
                              ))}
                              {likely.state === "later" ? (
                                <span className="absolute inset-y-0 left-0 w-full opacity-60" style={hatch} />
                              ) : likely.state === "unknown" ? null : (
                                <>
                                  {safe.state === "later" ? (
                                    <span className="absolute inset-y-0 right-0 opacity-60" style={{ ...hatch, left: `${reach(likely) * 100}%` }} />
                                  ) : (
                                    <span className="absolute inset-y-0 left-0 bg-foreground/30" style={{ width: `${reach(safe) * 100}%`, minWidth: safe.state === "now" ? "6px" : undefined }} />
                                  )}
                                  <span className="absolute inset-y-0 left-0 bg-foreground/70" style={{ width: likely.state === "now" ? "6px" : `${reach(likely) * 100}%` }} />
                                </>
                              )}
                              {ticks.map((tick) => <span key={tick.at} aria-hidden className="absolute -inset-y-px z-10 w-0.5 -translate-x-1/2 bg-background" style={{ left: `${tick.at * 100}%` }} />)}
                              {item.targetDate && item.targetDate <= end && (
                                <span aria-hidden className="absolute -inset-y-1 w-0.5 bg-amber-500" style={{ left: `${fraction(item.targetDate) * 100}%` }} title={t("wishlist.want_by_date", { date: shortDate(item.targetDate) })} />
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 text-xs">
                                {after !== undefined && (
                                  <p className={cn(after < 0 ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground")}>
                                    {after < 0
                                      ? t("wishlist.after_buying_over", { amount: money(-after, forecast.currency), date: shortDate(forecast.safeToSpend.payday) })
                                      : t("wishlist.after_buying", { amount: money(after, forecast.currency), date: shortDate(forecast.safeToSpend.payday) })}
                                  </p>
                                )}
                                {item.targetDate && target && (
                                  <p className="text-muted-foreground">
                                    {target.onTrack
                                      ? t("wishlist.on_track", { date: shortDate(item.targetDate) })
                                      : t("wishlist.set_aside", { date: shortDate(item.targetDate), amount: money(Math.ceil(target.perMonth), row.currency) })}
                                  </p>
                                )}
                              </div>
                              <div className="-my-1 flex shrink-0 md:hidden">{actions(item)}</div>
                            </div>
                          </>
                        )}
                      </SortableRow>
                    )
                  })}
                </ul>
              </SortableContext>
            </DndContext>
          </div>
        </>
      )}

      {bought.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{t("wishlist.bought_summary", { count: bought.length, amount: money(spent, forecast.currency) })}</summary>
          <ul className="mt-2 divide-y divide-border/60">
            {bought.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate">{item.name} <span className="font-mono text-muted-foreground">{money(Number(item.price), item.currency)}</span></span>
                <span className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" aria-label={t("wishlist.back")} title={t("wishlist.back")} onClick={() => update.mutate({ id: item.id, bought: false })}><Undo2 className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-negative" aria-label={t("remove")} title={t("remove")} onClick={() => removeItem(item)}><Trash2 className="h-4 w-4" /></Button>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <ItemForm key={editing === "new" ? "new" : editing.id} open onOpenChange={(open) => !open && setEditing(undefined)} forecast={forecast} item={editing === "new" ? undefined : editing} />}
      {buying && buyingLane && buyingAmount !== undefined && (
        <EditTransactionModal
          open
          defaultTab="expense"
          draft={{ description: buying.name, amount: buyingAmount, walletId: buyingLane.walletId }}
          onOpenChange={(open) => !open && setBuying(undefined)}
          onSave={() => update.mutate({ id: buying.id, bought: true })}
        />
      )}
    </PageContainer>
  )
}
