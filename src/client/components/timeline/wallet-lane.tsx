import { useTranslation } from "react-i18next"
import { Area, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { useWalletColors } from "@/client/hooks/use-wallet-colors"
import { cn, formatMoney } from "@/client/lib/utils"
import { type Lane } from "./types"

export const money = (value: number, currency: string) => formatMoney(value, currency, { digits: 0 })

export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { day: "numeric", month: "short" })

type Row = { date: string; actual?: number; expected?: number; range?: [number, number]; baseline?: number; predicted?: number }

/** One wallet: solid for what happened, dashed for what's expected, shading for the likely range. */
export default function WalletLane({ lane, today }: { lane: Lane; today: string }) {
  const { t } = useTranslation("timeline")
  const color = useWalletColors()(lane.walletId)

  const predicted = new Map(lane.replay.line.map((p) => [p.date, p.expected]))
  const rows: Row[] = lane.history.map((h) => ({ date: h.date, actual: h.balance, predicted: predicted.get(h.date) }))
  const now = rows[rows.length - 1]!
  // Both lines start at today's balance, so they join
  Object.assign(now, { expected: now.actual, range: [now.actual!, now.actual!] })
  lane.points.forEach((p, i) => rows.push({ date: p.date, expected: p.expected, range: [p.low, p.high], baseline: lane.baseline?.[i] }))

  const stops = [...new Set(lane.events.map((e) => e.date))]
  const signed = (amount: number) => formatMoney(amount, lane.currency, { digits: 0, sign: true })
  // One marker per day tried, labelled on the chart itself
  const tried = [...new Set(lane.events.filter((e) => e.kind === "whatif").map((e) => e.date))].map((date) => {
    const items = lane.events.filter((e) => e.kind === "whatif" && e.date === date)
    const total = items.reduce((sum, e) => sum + e.amount, 0)
    const index = rows.findIndex((r) => r.date === date)
    return {
      date,
      y: rows[index]?.expected,
      text: `${items.length === 1 ? items[0]!.label : t("several", { count: items.length })} ${signed(total)}`,
      // The label opens towards the middle, so it stays inside the chart
      side: index > rows.length / 2 ? ("insideTopRight" as const) : ("insideTopLeft" as const),
    }
  })
  const end = lane.points[lane.points.length - 1]

  return (
    <section className="border-b py-4" aria-label={lane.name}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden className="h-3 w-1" style={{ backgroundColor: color }} />
          {lane.name}
          <span className="font-mono text-muted-foreground">{money(now.actual!, lane.currency)}</span>
          {end && <span className="font-mono">→ {money(end.expected, lane.currency)}</span>}
        </h2>
        {(lane.runsOut || lane.risk >= 15) && (
          <p className={cn("text-xs", lane.risk >= 50 ? "text-negative" : "text-amber-600 dark:text-amber-500")}>
            {lane.runsOut ? t("runs_out", { date: shortDate(lane.runsOut) }) : t("some_risk", { risk: lane.risk })}
          </p>
        )}
      </div>
      <ResponsiveContainer width="100%" height={tried.length ? 190 : 150}>
        <ComposedChart key={tried.map((mark) => mark.date + mark.text).join()} data={rows} margin={{ top: tried.length ? 34 : 10, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={48} tickLine={false} axisLine={false} fontSize={11} />
          <YAxis hide domain={["auto", "auto"]} />
          <Tooltip
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined
              if (!active || !row) return null
              const balance = row.actual ?? row.expected!
              const spread = row.actual === undefined && row.range && money(row.range[0], lane.currency) !== money(row.range[1], lane.currency) ? row.range : null
              const here = lane.events.filter((e) => e.date === row.date)
              const planned = here.filter((e) => e.kind !== "whatif")
              const tried = here.filter((e) => e.kind === "whatif")
              const without = row.baseline !== undefined && row.expected !== undefined && money(row.baseline, lane.currency) !== money(row.expected, lane.currency) ? row.baseline : null
              return (
                <div className="max-w-56 space-y-0.5 border bg-popover p-2 text-xs">
                  <p className="text-muted-foreground">{shortDate(row.date)}</p>
                  <p className="font-mono text-sm font-medium">{money(balance, lane.currency)}</p>
                  {spread && <p className="text-muted-foreground">{money(spread[0], lane.currency)} – {money(spread[1], lane.currency)}</p>}
                  {row.predicted !== undefined && row.actual !== undefined && money(row.predicted, lane.currency) !== money(row.actual, lane.currency) && (
                    <p className="text-muted-foreground">{t("was_predicted", { amount: money(row.predicted, lane.currency) })}</p>
                  )}
                  {planned.slice(0, 3).map((e, i) => (
                    <p key={i} className="flex justify-between gap-3"><span className="truncate">{e.label}</span><span className="font-mono">{signed(e.amount)}</span></p>
                  ))}
                  {planned.length > 3 && <p className="text-muted-foreground">+{planned.length - 3}</p>}
                  {/* The label is already on the chart; here only what it changes */}
                  {tried.length > 0 && (
                    <p className="border-l-2 border-foreground pl-1.5">
                      {t("what_if")} <span className="font-mono">{signed(tried.reduce((sum, e) => sum + e.amount, 0))}</span>
                      {without !== null && <span className="text-muted-foreground"> · {t("without", { amount: money(without, lane.currency) })}</span>}
                    </p>
                  )}
                </div>
              )
            }}
          />
          <ReferenceLine y={0} stroke="hsl(var(--negative))" strokeOpacity={0.6} ifOverflow="hidden" />
          {lane.goal > 0 && <ReferenceLine y={lane.goal} stroke={color} strokeDasharray="2 4" ifOverflow="extendDomain" />}
          <ReferenceLine x={today} stroke="hsl(var(--foreground))" />
          <Area dataKey="range" stroke="none" fill={color} fillOpacity={0.15} isAnimationActive={false} />
          {lane.baseline && <Line dataKey="baseline" stroke="hsl(var(--muted-foreground))" strokeWidth={1} dot={false} isAnimationActive={false} />}
          <Line dataKey="predicted" stroke="hsl(var(--muted-foreground))" strokeWidth={1.5} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
          <Line dataKey="actual" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line dataKey="expected" stroke={color} strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
          {stops.map((date) => {
            const row = rows.find((r) => r.date === date)
            return row?.expected === undefined || tried.some((mark) => mark.date === date) ? null : (
              <ReferenceDot key={date} x={date} y={row.expected} r={2.5} fill="hsl(var(--background))" stroke={color} strokeWidth={2} />
            )
          })}
          {tried.map((mark) => (
            <ReferenceLine
              key={mark.date}
              x={mark.date}
              stroke="hsl(var(--foreground))"
              strokeDasharray="3 3"
              label={{ value: mark.text, position: mark.side, dy: -28, fontSize: 12, fontWeight: 600, fill: "hsl(var(--foreground))" }}
            />
          ))}
          {tried.map((mark) => mark.y !== undefined && (
            <ReferenceDot key={mark.date} x={mark.date} y={mark.y} r={7} fill="hsl(var(--foreground))" stroke="hsl(var(--background))" strokeWidth={2} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </section>
  )
}
