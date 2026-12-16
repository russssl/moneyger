// The forecast engine. Pure: no database or clock, so it can be tested on made-up histories.
import { DateTime } from "luxon";
import { varyingAmount, type Confirmed } from "./varying";

export type Frequency = "weekly" | "monthly" | "yearly";

export type ForecastWallet = {
  id: string;
  balance: number;
  isSaving: boolean;
  goal: number;
  /** What one unit of the wallet's currency is worth in the main one; needed for the spendable total */
  toMain?: number;
};

/** A known future movement, in the wallet's own currency. Negative is money out. */
export type Event = {
  walletId: string;
  date: string;
  amount: number;
  label: string;
  kind: "income" | "expense" | "transfer" | "whatif";
  /** Amounts this event has really had, signed like `amount`: each run draws one of them */
  samples?: number[];
};

export type Rule = {
  walletId: string;
  toWalletId: string | null;
  categoryId: string | null;
  type: "income" | "expense" | "transfer";
  amount: number;
  /** What the destination receives, for transfers */
  received: number;
  description: string;
  frequency: Frequency;
  startDate: string;
  occurrences: number;
  nextDate: string;
  /** Past confirmed amounts of an item that varies, oldest first */
  history?: Confirmed[];
  /** The day the rule was added; the replay can't know of it before then */
  createdOn?: string;
  /** Found in the history rather than set up by the user */
  detected?: boolean;
};

/** Past money movement. Positive is money out, negative is money in. No `flow` means an expense. */
export type PastExpense = {
  walletId: string;
  categoryId: string | null;
  date: string;
  amount: number;
  recurring: boolean;
  /** A balance correction stands for money that moved without being entered */
  flow?: "expense" | "income" | "transferOut" | "transferIn" | "adjustment";
  description?: string | null;
  /** The other wallet of a transfer */
  counterpart?: string | null;
};

const HISTORY_DAYS = 112; // 16 whole weeks
const MIN_HISTORY_DAYS = 56;
const SIMULATIONS = 400;
const UNITS = { weekly: "weeks", monthly: "months", yearly: "years" } as const;

const day = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });
// Plain day numbers for the hot loops; calendar months still go through luxon
const dayNumbers = new Map<string, number>();
function dayNumber(iso: string) {
  let n = dayNumbers.get(iso);
  if (n === undefined) dayNumbers.set(iso, (n = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000));
  return n;
}
const addDays = (iso: string, n: number) => new Date((dayNumber(iso) + n) * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

export const enoughHistory = (historyDays: number) => historyDays >= MIN_HISTORY_DAYS;

const planned = new WeakMap<Rule, { amount: number; samples: number[] | undefined }>();

/** The amount of every occurrence of a rule, and the amounts it might turn out to be when the item varies. */
function amountOf(rule: Rule, history = rule.history) {
  if (!history?.length) return { amount: rule.amount, samples: undefined };
  if (history === rule.history && planned.has(rule)) return planned.get(rule)!;
  const { amount, samples } = varyingAmount(history);
  const result = { amount, samples: samples.length ? samples : undefined };
  if (history === rule.history) planned.set(rule, result);
  return result;
}

const occurrence = (rule: Rule, n: number) => day(rule.startDate).plus({ [UNITS[rule.frequency]]: n }).toISODate()!;

// ---------- Which past movements a rule already accounts for ----------

// How far from its date a payment still counts for an occurrence
const windowOf = (rule: Rule) => (rule.frequency === "weekly" ? 3 : 4);

/** Whether a past movement looks like a payment of this rule, ignoring the date. */
function fits(past: PastExpense, rule: Rule) {
  const flow = past.flow ?? "expense";
  const tolerance = rule.history?.length ? 0.3 : 0.06;
  const near = (amount: number) => Math.abs(amount - Math.abs(past.amount)) <= amount * tolerance;
  // A transfer recorded without its other wallet can still be this rule's
  const unknownOr = (expected: string | null, actual: string | null | undefined) => !expected || !actual || expected === actual;
  if (flow === "transferIn") return rule.type === "transfer" && rule.toWalletId === past.walletId && unknownOr(rule.walletId, past.counterpart) && near(rule.received);
  if (flow === "transferOut") return rule.type === "transfer" && rule.walletId === past.walletId && unknownOr(rule.toWalletId, past.counterpart) && near(rule.amount);
  return rule.type === flow && rule.walletId === past.walletId && rule.categoryId === past.categoryId && near(amountOf(rule).amount);
}

/** Occurrence days of a rule in [from, to], projected back before its start too: a new rule often describes an old bill. */
function occurrencesBetween(rule: Rule, from: string, to: string) {
  const unit = UNITS[rule.frequency];
  const dates: string[] = [];
  for (let n = Math.floor(day(from).diff(day(rule.startDate), unit)[unit]) - 1; ; n++) {
    const date = occurrence(rule, n);
    if (date > to) return dates;
    if (date >= from) dates.push(date);
  }
}

/**
 * Past movements a rule already accounts for: linked to one, or the one payment that fits an occurrence best, near its date.
 * Each occurrence takes at most one payment, so a second purchase of the same size stays ordinary spending.
 */
export function scheduledSet(past: PastExpense[], rules: Rule[]): Set<PastExpense> {
  const covered = new Set(past.filter((p) => p.recurring));
  if (!past.length) return covered;
  const dates = past.map((p) => p.date).sort();
  const claimed = new Set<PastExpense>();
  for (const rule of rules) {
    const window = windowOf(rule);
    const matching = past.filter((p) => fits(p, rule));
    // A transfer has two sides, each matched on its own
    for (const candidates of [matching.filter((p) => p.flow !== "transferIn"), matching.filter((p) => p.flow === "transferIn")]) {
      if (!candidates.length) continue;
      for (const due of occurrencesBetween(rule, addDays(dates[0]!, -window), addDays(dates[dates.length - 1]!, window))) {
        let best: PastExpense | undefined;
        for (const p of candidates) {
          const off = Math.abs(daysBetween(due, p.date));
          if (off <= window && !claimed.has(p) && (!best || off < Math.abs(daysBetween(due, best.date)))) best = p;
        }
        if (best) {
          claimed.add(best);
          covered.add(best);
        }
      }
    }
  }
  return covered;
}

// ---------- Repeating payments nobody set up ----------

const CADENCES = [
  { frequency: "monthly", min: 26, max: 35, count: 3 },
  { frequency: "weekly", min: 6, max: 8, count: 4 },
] as const;
const REPEAT_TOLERANCE = 0.2;

/** The longest run of payments one cadence apart, each about the size of the next, ending with the latest. */
function chainOf(group: PastExpense[], cadence: (typeof CADENCES)[number]) {
  const chain = [group[group.length - 1]!];
  for (;;) {
    const head = chain[0]!;
    const typical = cadence.frequency === "monthly" ? 30 : 7;
    let best: PastExpense | undefined;
    for (const p of group) {
      const gap = daysBetween(p.date, head.date);
      const similar = Math.abs(Math.abs(p.amount) - Math.abs(head.amount)) <= Math.abs(head.amount) * REPEAT_TOLERANCE;
      if (gap >= cadence.min && gap <= cadence.max && similar && (!best || Math.abs(gap - typical) < Math.abs(daysBetween(best.date, head.date) - typical))) best = p;
    }
    if (!best) return chain;
    chain.unshift(best);
  }
}

/**
 * Payments that come back on a cadence without being set up as recurring: same wallet, kind and description,
 * at least three a month apart (or four a week apart), still going. Each becomes a rule the forecast schedules.
 * A group with other payments in between (groceries) is ordinary spending, not a repeat.
 */
export function detectRepeats(past: PastExpense[], rules: Rule[], today: string): Rule[] {
  const known = past.filter((p) => p.date <= today);
  const covered = scheduledSet(known, rules);
  const groups = new Map<string, PastExpense[]>();
  for (const p of known) {
    if (covered.has(p) || p.flow === "transferIn" || p.flow === "adjustment") continue;
    const name = p.description?.trim().toLowerCase() || `#${p.categoryId ?? ""}`;
    const key = [p.walletId, p.flow ?? "expense", p.counterpart ?? "", name].join("|");
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }

  const found: Rule[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.date.localeCompare(b.date));
    for (const cadence of CADENCES) {
      const chain = chainOf(group, cadence);
      const last = chain[chain.length - 1]!;
      const between = group.filter((p) => p.date >= chain[0]!.date).length;
      // A bill comes once per cycle; a stray extra payment is fine on a long run, not on a short one
      if (chain.length < cadence.count || between > chain.length + Math.floor(chain.length / 4) || daysBetween(last.date, today) > cadence.max * 1.5) continue;

      const amounts = chain.map((p) => Math.abs(p.amount));
      const steady = Math.max(...amounts) - Math.min(...amounts) <= median(amounts) * 0.03;
      const flow = last.flow ?? "expense";
      const type = flow === "income" ? "income" : flow === "transferOut" ? "transfer" : "expense";
      const arrived = type === "transfer"
        ? known.find((p) => p.flow === "transferIn" && p.walletId === last.counterpart && p.counterpart === last.walletId && p.date === last.date)
        : undefined;
      found.push({
        walletId: last.walletId,
        toWalletId: type === "transfer" ? last.counterpart ?? null : null,
        categoryId: last.categoryId,
        type,
        amount: Math.abs(last.amount),
        received: arrived ? Math.abs(arrived.amount) : Math.abs(last.amount),
        description: last.description ?? "",
        frequency: cadence.frequency,
        startDate: last.date,
        occurrences: 1,
        nextDate: day(last.date).plus({ [UNITS[cadence.frequency]]: 1 }).toISODate()!,
        history: steady ? undefined : chain.map((p) => ({ date: p.date, amount: Math.abs(p.amount) })),
        detected: true,
      });
      break;
    }
  }
  return found;
}

// ---------- Future scheduled movements ----------

/** What a transfer brings into its destination: the sent amount at the rule's rate, drawn the same way when it varies. */
function arriving(rule: Rule, amount: number, samples: number[] | undefined) {
  const rate = rule.amount ? rule.received / rule.amount : 1;
  return { amount: amount * rate, samples: samples?.map((v) => v * rate) };
}

/**
 * Every occurrence of the rules after today, up to `end`. An overdue one lands tomorrow, unless a payment that fits it
 * was recorded around its date; only the latest overdue occurrence counts, older ones were evidently skipped.
 */
export function scheduledEvents(rules: Rule[], today: string, end: string, past: PastExpense[] = []): Event[] {
  const events: Event[] = [];
  const tomorrow = addDays(today, 1);
  for (const rule of rules) {
    const { amount, samples } = amountOf(rule);
    const sign = rule.type === "income" ? 1 : -1;
    for (let n = rule.occurrences; n < rule.occurrences + 600; n++) {
      const due = n === rule.occurrences ? rule.nextDate : occurrence(rule, n);
      if (due > end) break;
      if (due <= today) {
        if (occurrence(rule, n + 1) <= today) continue;
        if (past.some((p) => !p.recurring && Math.abs(daysBetween(due, p.date)) <= windowOf(rule) && fits(p, rule))) continue;
      }
      const date = due <= today ? tomorrow : due;
      events.push({ walletId: rule.walletId, date, amount: sign * amount, label: rule.description, kind: rule.type, samples: samples?.map((v) => v * sign) });
      if (rule.type === "transfer" && rule.toWalletId) events.push({ walletId: rule.toWalletId, date, label: rule.description, kind: "transfer", ...arriving(rule, amount, samples) });
    }
  }
  return events;
}

/** Occurrences of the rules in (after, end], from each rule's first date on. */
export function pastEvents(rules: Rule[], after: string, end: string): Event[] {
  return rules.flatMap((rule) => {
    const unit = UNITS[rule.frequency];
    const { amount, samples } = amountOf(rule, rule.history?.filter((c) => c.date <= after));
    const sign = rule.type === "income" ? 1 : -1;
    const events: Event[] = [];
    for (let n = Math.max(0, Math.floor(day(after).diff(day(rule.startDate), unit)[unit]) - 1); ; n++) {
      const date = occurrence(rule, n);
      if (date > end) break;
      if (date <= after) continue;
      events.push({ walletId: rule.walletId, date, label: rule.description, amount: sign * amount, kind: rule.type, samples: samples?.map((v) => v * sign) });
      if (rule.type === "transfer" && rule.toWalletId) events.push({ walletId: rule.toWalletId, date, label: rule.description, kind: "transfer", ...arriving(rule, amount, samples) });
    }
    return events;
  });
}

// ---------- Unscheduled money ----------

/** One wallet's side of a movement. Positive is money out. */
export type Leg = { walletId: string; amount: number };

export type Everyday = {
  /** Usual unscheduled money as whole past weeks of daily net outflow, most recent last */
  weeks: number[][];
  /** Rare large movements this wallet started: the chance of one on any day, and what each moved where */
  large: { perDay: number; events: Leg[][] };
};

export const NO_EVERYDAY: Everyday = { weeks: [], large: { perDay: 0, events: [] } };

const LARGE_FACTOR = 4; // times the usual size
const MIN_SIZES = 20;
const LARGE_DAYS = 364;
const MIN_DAYS_FOR_LARGE = 112;
// Each week back counts this much less, so a change of habits shows within a couple of months
const WEEK_DECAY = 0.92;

const weekWeights = (count: number) => Array.from({ length: count }, (_, i) => WEEK_DECAY ** (count - 1 - i));

/** What a day of unscheduled money comes to on average for a wallet, its share of rare large movements included. */
export function dailyExpected(everyday: Map<string, Everyday>, walletId: string) {
  const { weeks } = everyday.get(walletId) ?? NO_EVERYDAY;
  const weights = weekWeights(weeks.length);
  const total = weights.reduce((a, b) => a + b, 0);
  let daily = weeks.reduce((sum, week, i) => sum + (weights[i]! * week.reduce((a, b) => a + b, 0)) / 7, 0) / (total || 1);
  for (const { large } of everyday.values()) {
    if (!large.events.length) continue;
    const share = large.events.reduce((sum, legs) => sum + legs.filter((l) => l.walletId === walletId).reduce((a, l) => a + l.amount, 0), 0);
    daily += (large.perDay * share) / large.events.length;
  }
  return daily;
}

/**
 * Every wallet's unscheduled money, split in two. Usual money is whole past weeks of daily net outflow from the last
 * 16 weeks of the wallet's own history. Movements several times the usual size are rare and lumpy, so they are counted
 * over up to a year instead and drawn at the rate they happened. Both sides of a transfer between wallets stay one
 * movement. With under 16 weeks of history there is too little to tell how often, so large ones are only capped.
 * `history` is how many days each wallet has existed for; wallets with too little get nothing.
 */
export function everydayAll(past: PastExpense[], rules: Rule[], today: string, history: Map<string, number>): Map<string, Everyday> {
  const covered = scheduledSet(past.filter((p) => p.date <= today), rules);
  type Info = { start: string; length: number; span: number; split: boolean; outLimit: number; inLimit: number; own: PastExpense[] };
  const info = new Map<string, Info>();
  for (const [walletId, days] of history) {
    if (!enoughHistory(days)) continue;
    const length = Math.floor(Math.min(days, HISTORY_DAYS) / 7) * 7;
    const span = Math.min(days, LARGE_DAYS);
    const own = past.filter((e) => e.walletId === walletId && e.date > addDays(today, -span) && e.date <= today && !covered.has(e));
    const limitOf = (out: boolean) => {
      const sizes = own.filter((e) => e.amount > 0 === out).map((e) => Math.abs(e.amount));
      return sizes.length >= MIN_SIZES ? LARGE_FACTOR * median(sizes) : Infinity;
    };
    info.set(walletId, { start: addDays(today, -length), length, span, split: span >= MIN_DAYS_FOR_LARGE, outLimit: limitOf(true), inLimit: limitOf(false), own });
  }
  const isLarge = (e: PastExpense) => {
    const w = info.get(e.walletId);
    return !!w?.split && Math.abs(e.amount) > (e.amount > 0 ? w.outLimit : w.inLimit);
  };

  const partner = new Map<PastExpense, PastExpense>();
  const arriving = new Map<string, PastExpense[]>();
  for (const w of info.values()) {
    for (const e of w.own) if (e.flow === "transferIn") arriving.set(`${e.walletId}|${e.counterpart}|${e.date}`, [...(arriving.get(`${e.walletId}|${e.counterpart}|${e.date}`) ?? []), e]);
  }
  for (const w of info.values()) {
    for (const e of w.own) {
      const other = e.flow === "transferOut" ? arriving.get(`${e.counterpart}|${e.walletId}|${e.date}`)?.shift() : undefined;
      if (other) partner.set(e, other).set(other, e);
    }
  }

  const events = new Map<string, Leg[][]>();
  const apart = new Set<PastExpense>();
  for (const [walletId, w] of info) {
    for (const e of w.own) {
      const other = partner.get(e);
      if (!isLarge(e) && !(other && isLarge(other))) continue;
      apart.add(e);
      // Recorded once, with the wallet it left
      if (other && e.flow === "transferIn") continue;
      const legs: Leg[] = [{ walletId, amount: e.amount }];
      if (other) legs.push({ walletId: other.walletId, amount: other.amount });
      events.set(walletId, [...(events.get(walletId) ?? []), legs]);
    }
  }

  const result = new Map<string, Everyday>();
  for (const [walletId, w] of info) {
    const recent = w.own.filter((e) => e.date > w.start && !apart.has(e));
    const capOf = (values: number[]) => (!w.split && values.length >= MIN_SIZES ? values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)]! : Infinity);
    const outCap = capOf(recent.filter((e) => e.amount > 0).map((e) => e.amount));
    const inCap = capOf(recent.filter((e) => e.amount < 0).map((e) => -e.amount));
    const days = Array.from({ length: w.length }, () => 0);
    for (const e of recent) days[daysBetween(w.start, e.date) - 1]! += Math.max(-inCap, Math.min(e.amount, outCap));
    const owned = events.get(walletId) ?? [];
    result.set(walletId, {
      weeks: Array.from({ length: w.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7)),
      large: { perDay: owned.length / w.span, events: owned },
    });
  }
  return result;
}

// ---------- Simulation ----------

// A small seeded generator, so the same data always draws the same forecast
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Seeded by the wallet, so adding or archiving another wallet barely changes this one's forecast
const seedOf = (id: string, salt = 0) => [...id].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261 ^ salt);

function pick(next: () => number, cumulative: number[]) {
  const target = next() * cumulative[cumulative.length - 1]!;
  const index = cumulative.findIndex((c) => c > target);
  return index === -1 ? cumulative.length - 1 : index;
}
function cumulativeOf(weights: number[]) {
  let sum = 0;
  return weights.map((w) => (sum += w));
}

const percentile = (sorted: ArrayLike<number>, p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
const round = (value: number) => Math.round(value * 100) / 100;

export type Point = { date: string; expected: number; low: number; high: number };

/**
 * What the replay found the simulation's range missed, per horizon in days: how much money to add below and above
 * the range, and below the deepest dip along the way. Only ever widens; without evidence it adds nothing.
 */
export type Calibration = { days: number; low: number; high: number; dip: number }[];

export type WalletForecast = {
  walletId: string;
  points: Point[];
  events: Event[];
  lowest: { date: string; expected: number };
  /** Chance of the balance going below zero at some point, 0-100 */
  risk: number;
  /** First day the balance is more likely than not below zero */
  runsOut: string | null;
  goalDate: string | null;
};

export type Simulation = {
  wallets: WalletForecast[];
  /** Everything that isn't savings, in the main currency, from the same runs; null without a rate for every wallet */
  total: Point[] | null;
};

type Lane = { wallet: ForecastWallet; own: Event[]; runs: number; days: number; values: Float64Array };
const valueOf = (lane: Lane, day: number, run: number) => lane.values[day * lane.runs + run]!;
const dayOf = (lane: Lane, day: number) => lane.values.slice(day * lane.runs, (day + 1) * lane.runs).sort();

/**
 * Walks the wallets forward together: known events on their dates, plus unscheduled money drawn from past weeks
 * (keeping which weekdays are expensive, recent weeks more likely) and rare large movements at their rate.
 * All wallets draw the same past week, so a transfer between two of them happens in both.
 */
function runAll(wallets: ForecastWallet[], events: Event[], everyday: Map<string, Everyday>, today: string, days: number, runs: number): Lane[] {
  const position = new Map(wallets.map((w, k) => [w.id, k]));
  const lanes = wallets.map((wallet) => {
    const own = events.filter((e) => e.walletId === wallet.id).sort((a, b) => a.date.localeCompare(b.date));
    const fixed = new Float64Array(days);
    const varying: number[][][] = Array.from({ length: days }, () => []);
    for (const e of own) {
      const i = daysBetween(today, e.date) - 1;
      if (i < 0 || i >= days) continue;
      if (e.samples) varying[i]!.push(e.samples);
      else fixed[i]! += e.amount;
    }
    const weeks = (everyday.get(wallet.id) ?? NO_EVERYDAY).weeks;
    return { wallet, own, fixed, varying, weeks, values: new Float64Array(days * runs), cumulative: cumulativeOf(weekWeights(weeks.length)), next: random(seedOf(wallet.id)) };
  });
  // Large movements are drawn by the wallet they left, which may not be one shown here
  const starters = [...everyday].filter(([, e]) => e.large.events.some((legs) => legs.some((l) => position.has(l.walletId))))
    .map(([id, e]) => ({ ...e.large, next: random(seedOf(id, 0x5bd1e995)) }));
  const deepest = Math.max(0, ...lanes.map((l) => l.weeks.length));
  const shared = random(0x9e3779b9);
  const sharedCumulative = cumulativeOf(weekWeights(deepest));

  const balances = new Float64Array(lanes.length);
  const current: (number[] | undefined)[] = lanes.map(() => undefined);
  for (let run = 0; run < runs; run++) {
    lanes.forEach((lane, k) => (balances[k] = lane.wallet.balance));
    for (let i = 0; i < days; i++) {
      if (i % 7 === 0 && deepest) {
        const back = deepest - 1 - pick(shared, sharedCumulative);
        // History starts the day after today's weekday, so positions line up with weekdays
        lanes.forEach((lane, k) => {
          current[k] = back < lane.weeks.length ? lane.weeks[lane.weeks.length - 1 - back] : lane.weeks.length ? lane.weeks[pick(lane.next, lane.cumulative)] : undefined;
        });
      }
      for (let k = 0; k < lanes.length; k++) {
        const lane = lanes[k]!;
        let drawn = 0;
        for (const samples of lane.varying[i]!) drawn += samples[Math.floor(lane.next() * samples.length)]!;
        balances[k]! += lane.fixed[i]! + drawn - (current[k]?.[i % 7] ?? 0);
      }
      for (const starter of starters) {
        if (starter.next() >= starter.perDay) continue;
        for (const leg of starter.events[Math.floor(starter.next() * starter.events.length)]!) {
          const k = position.get(leg.walletId);
          if (k !== undefined) balances[k]! -= leg.amount;
        }
      }
      for (let k = 0; k < lanes.length; k++) lanes[k]!.values[i * runs + run] = balances[k]!;
    }
  }
  return lanes.map(({ wallet, own, values }) => ({ wallet, own, runs, days, values }));
}

/** The money a calibration adds at a horizon: growing from nothing over the first month, straight between the measured horizons, flat beyond. */
function extraAt(calibration: Calibration | undefined, days: number, side: "low" | "high" | "dip") {
  if (!calibration?.length) return 0;
  const first = calibration[0]!;
  if (days <= first.days) return (first[side] * days) / first.days;
  for (let i = 1; i < calibration.length; i++) {
    const a = calibration[i - 1]!;
    const b = calibration[i]!;
    if (days <= b.days) return a[side] + ((b[side] - a[side]) * (days - a.days)) / (b.days - a.days);
  }
  return calibration[calibration.length - 1]![side];
}

/**
 * Widens one sorted day of runs: runs below the middle move down, more the lower they are, so the 10th percentile
 * moves by exactly `low`; the same above with `high`. The order of runs is kept.
 */
const widen = (value: number, rank: number, runs: number, low: number, high: number) => {
  const u = rank / (runs - 1);
  return value - (u < 0.5 ? (low * (0.5 - u)) / 0.4 : 0) + (u > 0.5 ? (high * (u - 0.5)) / 0.4 : 0);
};

function ranksOf(values: Float64Array) {
  const order = Array.from(values.keys()).sort((a, b) => values[a]! - values[b]!);
  const ranks = new Uint16Array(values.length);
  order.forEach((run, rank) => (ranks[run] = rank));
  return ranks;
}

/** The forecast for each wallet, and for everything that isn't savings together. */
export function simulate(
  wallets: ForecastWallet[],
  events: Event[],
  everyday: Map<string, Everyday>,
  today: string,
  horizonDays: number,
  calibration = new Map<string, Calibration>(),
): Simulation {
  const dates = Array.from({ length: horizonDays }, (_, i) => addDays(today, i + 1));
  const lanes = runAll(wallets, events, everyday, today, horizonDays, SIMULATIONS);
  const extras = lanes.map((lane) => {
    const own = calibration.get(lane.wallet.id);
    return { low: dates.map((_, i) => extraAt(own, i + 1, "low")), high: dates.map((_, i) => extraAt(own, i + 1, "high")) };
  });

  const forecasts = lanes.map((lane, k) => {
    const { wallet } = lane;
    const points = dates.map((date, i) => {
      const sorted = dayOf(lane, i);
      return { date, expected: round(percentile(sorted, 0.5)), low: round(percentile(sorted, 0.1) - extras[k]!.low[i]!), high: round(percentile(sorted, 0.9) + extras[k]!.high[i]!) };
    });
    // Running out is about the deepest dip in each run, deepened by what the replay learned about dips
    const dips = new Float64Array(SIMULATIONS).fill(Infinity);
    for (let run = 0; run < SIMULATIONS; run++) {
      for (let i = 0; i < horizonDays; i++) dips[run] = Math.min(dips[run]!, valueOf(lane, i, run));
    }
    dips.sort();
    const dip = extraAt(calibration.get(wallet.id), horizonDays, "dip");
    const negative = Array.from(dips).filter((value, rank) => widen(value, rank, SIMULATIONS, dip, 0) < -0.005).length;
    const lowest = points.reduce((min, p) => (p.expected < min.expected ? p : min), { date: today, expected: wallet.balance, low: 0, high: 0 });
    return {
      walletId: wallet.id,
      points,
      events: lane.own,
      lowest: { date: lowest.date, expected: lowest.expected },
      risk: Math.round((negative / SIMULATIONS) * 100),
      runsOut: points.find((p) => p.expected < 0)?.date ?? null,
      goalDate: wallet.goal > 0 && wallet.balance < wallet.goal ? points.find((p) => p.expected >= wallet.goal)?.date ?? null : null,
    };
  });

  const spendable = lanes.map((lane, k) => ({ lane, k })).filter(({ lane }) => !lane.wallet.isSaving);
  let total: Point[] | null = null;
  if (spendable.length && spendable.every(({ lane }) => lane.wallet.toMain)) {
    const sums = new Float64Array(SIMULATIONS);
    total = dates.map((date, i) => {
      sums.fill(0);
      for (const { lane, k } of spendable) {
        const day = lane.values.subarray(i * SIMULATIONS, (i + 1) * SIMULATIONS);
        const ranks = ranksOf(day);
        for (let run = 0; run < SIMULATIONS; run++) {
          sums[run]! += widen(day[run]!, ranks[run]!, SIMULATIONS, extras[k]!.low[i]!, extras[k]!.high[i]!) * lane.wallet.toMain!;
        }
      }
      const sorted = sums.slice().sort();
      return { date, expected: round(percentile(sorted, 0.5)), low: round(percentile(sorted, 0.1)), high: round(percentile(sorted, 0.9)) };
    });
  }
  return { wallets: forecasts, total };
}

/**
 * The next payday: the chosen day of the month, else the next scheduled income that looks like pay
 * (at least half the biggest one, so small interest doesn't count), else a month from now.
 */
export function nextPayday(today: string, payday: number | null, events: Event[]): string {
  if (payday) {
    for (let months = 0; months <= 1; months++) {
      const month = day(today).plus({ months });
      const date = month.set({ day: Math.min(payday, month.daysInMonth!) }).toISODate()!;
      if (date > today) return date;
    }
  }
  const incomes = events.filter((e) => e.kind === "income");
  const biggest = Math.max(0, ...incomes.map((e) => e.amount));
  const pay = incomes.filter((e) => e.amount >= biggest / 2).map((e) => e.date).sort()[0];
  return pay ?? day(today).plus({ months: 1 }).toISODate()!;
}

// ---------- Replay: what would have been predicted, against what happened ----------

export const REPLAY_DAYS = 30;
// Bumped whenever the replay's meaning changes, so cached results from older code aren't reused
export const REPLAY_VERSION = 2;
// Horizons the range is checked at: about one, three and six months
const HORIZONS = [30, 91, 182];
// A replay starts every two weeks, back about a year
const STEP = 14;
const STARTS = 25;
const REPLAY_RUNS = 200;
// Each side may miss 1 in 10, so the range holds 8 in 10
const SIDE_TARGET = 0.9;
// How many separate windows of evidence it takes to half-trust what they say
const PRIOR_WINDOWS = 6;
// A replay counts fully once the engine had a year of history behind it, as it has now
const FULL_HISTORY = 365;

/** What a past forecast said and what happened, a month later. Shown as the track record. */
export type Checkpoint = { from: string; date: string; predicted: number; actual: number };
export type Replay = { line: { date: string; expected: number }[]; checkpoints: Checkpoint[]; calibration: Calibration };

type Sample = { weight: number; low: number; high: number; actual: number; dipLow: number; actualDip: number };

function weightedQuantile(values: { value: number; weight: number }[], q: number) {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((sum, v) => sum + v.weight, 0);
  let seen = 0;
  for (const v of sorted) if ((seen += v.weight) >= total * q) return v.value;
  return sorted[sorted.length - 1]!.value;
}

/**
 * For each side, the money the range was short by in the replays, at the level that would have held 9 in 10,
 * pulled toward nothing when the evidence is thin: few windows, windows that overlap (they share most of their
 * days at long horizons), or windows from when the engine had little history.
 */
function fit(samples: Sample[], days: number): Calibration[number] {
  const windows = samples.reduce((sum, s) => sum + s.weight, 0) * Math.min(1, STEP / days);
  const trust = windows / (windows + PRIOR_WINDOWS);
  const side = (short: (s: Sample) => number) =>
    samples.length ? trust * weightedQuantile(samples.map((s) => ({ value: Math.max(0, short(s)), weight: s.weight })), SIDE_TARGET) : 0;
  return {
    days,
    low: side((s) => s.low - s.actual),
    high: side((s) => s.actual - s.high),
    dip: side((s) => s.dipLow - s.actualDip),
  };
}

/**
 * Runs the forecast from past days, every two weeks back about a year, each time using only what was known then
 * (rules that existed, repeats visible so far, each wallet's own history). It compares the range at one, three and
 * six months, and the deepest dip, with what really happened, which gives each wallet's calibration. The forecast
 * from a month ago, and one a month for the past year, are kept as the track record.
 * `firstDays` is the first day each wallet has history; starts before a wallet had enough are skipped for it.
 */
export function replay(
  balanceOn: (walletId: string, date: string) => number,
  rules: Rule[],
  past: PastExpense[],
  today: string,
  firstDays: Map<string, string>,
): Map<string, Replay> {
  const results = new Map([...firstDays.keys()].map((id) => [id, { line: [] as Replay["line"], checkpoints: [] as Checkpoint[], samples: HORIZONS.map(() => [] as Sample[]) }]));

  for (let j = STARTS - 1; j >= 0; j--) {
    const from = addDays(today, -REPLAY_DAYS - STEP * j);
    const history = new Map([...firstDays].map(([id, first]) => [id, daysBetween(first, from)]));
    const ready = [...history].filter(([, days]) => enoughHistory(days)).map(([id]) => id);
    if (!ready.length) continue;

    const reach = Math.min(HORIZONS[HORIZONS.length - 1]!, daysBetween(from, today));
    const known = rules.filter((r) => !r.detected && (!r.createdOn || r.createdOn <= from));
    const then = [...known, ...detectRepeats(past, known, from)];
    const wallets = ready.map((id) => ({ id, balance: balanceOn(id, from), isSaving: false, goal: 0 }));
    const lanes = runAll(wallets, pastEvents(then, from, addDays(from, reach)), everydayAll(past, then, from, history), from, reach, REPLAY_RUNS);

    for (const lane of lanes) {
      const id = lane.wallet.id;
      const result = results.get(id)!;
      const weight = Math.min(1, history.get(id)! / FULL_HISTORY);
      const dips = new Float64Array(REPLAY_RUNS).fill(Infinity);
      let actualDip = Infinity;
      for (let i = 0; i < reach; i++) {
        for (let run = 0; run < REPLAY_RUNS; run++) dips[run] = Math.min(dips[run]!, valueOf(lane, i, run));
        const date = addDays(from, i + 1);
        const actual = balanceOn(id, date);
        actualDip = Math.min(actualDip, actual);
        const h = HORIZONS.indexOf(i + 1);
        if (h === -1) continue;
        const sorted = dayOf(lane, i);
        const sortedDips = dips.slice().sort();
        const middle = percentile(sorted, 0.5);
        result.samples[h]!.push({ weight, low: percentile(sorted, 0.1), high: percentile(sorted, 0.9), actual, dipLow: percentile(sortedDips, 0.1), actualDip });
        // One a month for the track record
        if (i + 1 === REPLAY_DAYS && j % 2 === 0) result.checkpoints.push({ from, date, predicted: round(middle), actual: round(actual) });
      }
      if (j === 0) {
        result.line = [{ date: from, expected: round(lane.wallet.balance) }, ...Array.from({ length: reach }, (_, i) => ({ date: addDays(from, i + 1), expected: round(percentile(dayOf(lane, i), 0.5)) }))];
      }
    }
  }

  return new Map([...results].map(([id, r]) => [id, {
    line: r.line,
    checkpoints: r.checkpoints,
    calibration: HORIZONS.map((days, h) => fit(r.samples[h]!, days)),
  }]));
}
