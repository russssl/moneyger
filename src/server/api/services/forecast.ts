// The forecast engine. Pure: no database or clock, so it can be tested on made-up histories.
import { DateTime } from "luxon";
import { varyingAmount, type Confirmed } from "./varying";

export type Frequency = "weekly" | "monthly" | "yearly";

export type ForecastWallet = { id: string; balance: number; isSaving: boolean; goal: number };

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
};

/** Past money movement. Positive is money out, negative is money in. No `flow` means an expense. */
export type PastExpense = {
  walletId: string;
  categoryId: string | null;
  date: string;
  amount: number;
  recurring: boolean;
  flow?: "expense" | "income" | "transferOut" | "transferIn";
};

const HISTORY_DAYS = 112; // 16 whole weeks
const MIN_HISTORY_DAYS = 56;
const SIMULATIONS = 400;
const UNITS = { weekly: "weeks", monthly: "months", yearly: "years" } as const;

const day = (iso: string) => DateTime.fromISO(iso, { zone: "utc" });
const addDays = (iso: string, n: number) => day(iso).plus({ days: n }).toISODate()!;
const daysBetween = (from: string, to: string) => Math.round(day(to).diff(day(from), "days").days);

/** The amount of every occurrence of a rule, and the amounts it might turn out to be when the item varies. */
function amountOf(rule: Rule, history = rule.history) {
  if (!history?.length) return { amount: rule.amount, samples: undefined };
  const { amount, samples } = varyingAmount(history);
  return { amount, samples: samples.length ? samples : undefined };
}

/** Every occurrence of the rules after today, up to `end`. Anything overdue lands tomorrow. */
export function scheduledEvents(rules: Rule[], today: string, end: string): Event[] {
  const events: Event[] = [];
  const tomorrow = addDays(today, 1);
  for (const rule of rules) {
    const planned = amountOf(rule);
    for (let n = rule.occurrences; n < rule.occurrences + 600; n++) {
      const due = n === rule.occurrences ? rule.nextDate : day(rule.startDate).plus({ [UNITS[rule.frequency]]: n }).toISODate()!;
      if (due > end) break;
      const date = due <= today ? tomorrow : due;
      const label = rule.description;
      const sign = rule.type === "income" ? 1 : -1;
      const { amount, samples } = planned;
      events.push({ walletId: rule.walletId, date, amount: sign * amount, label, kind: rule.type, samples: samples?.map((v) => v * sign) });
      if (rule.type === "transfer" && rule.toWalletId) events.push({ walletId: rule.toWalletId, date, amount: rule.received, label, kind: "transfer" });
    }
  }
  return events;
}

/** Past movement already covered by a rule: linked to it, or matching wallet, kind, category and about the amount. */
export const isScheduled = (past: PastExpense, rules: Rule[]) =>
  past.recurring || rules.some((r) => {
    const flow = past.flow ?? "expense";
    const near = (amount: number) => Math.abs(amount - Math.abs(past.amount)) <= amount * 0.06;
    if (flow === "transferIn") return r.type === "transfer" && r.toWalletId === past.walletId && near(r.received);
    if (flow === "transferOut") return r.type === "transfer" && r.walletId === past.walletId && near(r.amount);
    return r.type === flow && r.walletId === past.walletId && r.categoryId === past.categoryId && near(r.amount);
  });

/**
 * A wallet's unscheduled money as whole past weeks of daily net outflow, most recent last.
 * Rare very large movements are capped, so one new laptop doesn't repeat in every simulation.
 */
export function everydayWeeks(past: PastExpense[], rules: Rule[], today: string, historyDays: number): number[][] {
  const length = Math.floor(Math.min(historyDays, HISTORY_DAYS) / 7) * 7;
  const start = addDays(today, -length);
  const own = past.filter((e) => e.date > start && e.date <= today && !isScheduled(e, rules));
  const capOf = (sizes: number[]) => (sizes.length >= 20 ? sizes.sort((a, b) => a - b)[Math.floor(sizes.length * 0.95)]! : Infinity);
  const outCap = capOf(own.filter((e) => e.amount > 0).map((e) => e.amount));
  const inCap = capOf(own.filter((e) => e.amount < 0).map((e) => -e.amount));

  const days = Array.from({ length }, () => 0);
  for (const e of own) days[daysBetween(start, e.date) - 1]! += Math.max(-inCap, Math.min(e.amount, outCap));
  return Array.from({ length: length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

// A small seeded generator, so the same data always draws the same forecast
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
const round = (value: number) => Math.round(value * 100) / 100;

export type Point = { date: string; expected: number; low: number; high: number };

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

/**
 * Walks each wallet forward: known events on their dates, plus everyday spending drawn from the
 * wallet's own past weeks (keeping which weekdays are expensive). Many runs give the range.
 */
export function simulate(
  wallets: ForecastWallet[],
  events: Event[],
  weeks: Map<string, number[][]>,
  today: string,
  horizonDays: number,
  spread = new Map<string, number>(),
): WalletForecast[] {
  const dates = Array.from({ length: horizonDays }, (_, i) => addDays(today, i + 1));

  return wallets.map((wallet, index) => {
    const own = events.filter((e) => e.walletId === wallet.id).sort((a, b) => a.date.localeCompare(b.date));
    const byDate = new Map<string, number>();
    const varying = new Map<string, number[][]>();
    for (const e of own) {
      if (e.samples) varying.set(e.date, [...(varying.get(e.date) ?? []), e.samples]);
      else byDate.set(e.date, (byDate.get(e.date) ?? 0) + e.amount);
    }

    const history = weeks.get(wallet.id) ?? [];
    const next = random(index + 1);
    const runs: number[][] = dates.map(() => []);
    const paths: number[][] = [];

    for (let run = 0; run < SIMULATIONS; run++) {
      let balance = wallet.balance;
      let week: number[] | undefined;
      const path: number[] = [];
      for (let i = 0; i < dates.length; i++) {
        if (i % 7 === 0 && history.length) week = history[Math.floor(next() * history.length)];
        // History starts the day after today's weekday, so positions line up with weekdays
        let drawn = 0;
        for (const samples of varying.get(dates[i]!) ?? []) drawn += samples[Math.floor(next() * samples.length)]!;
        balance += (byDate.get(dates[i]!) ?? 0) + drawn - (week?.[i % 7] ?? 0);
        path.push(balance);
        runs[i]!.push(balance);
      }
      paths.push(path);
    }

    const wider = spread.get(wallet.id) ?? 1;
    const medians = runs.map((values) => percentile(values.sort((a, b) => a - b), 0.5));
    const stretch = (value: number, i: number) => medians[i]! + (value - medians[i]!) * wider;
    const points = dates.map((date, i) => ({
      date,
      expected: round(medians[i]!),
      low: round(stretch(percentile(runs[i]!, 0.1), i)),
      high: round(stretch(percentile(runs[i]!, 0.9), i)),
    }));
    const negative = paths.filter((path) => path.some((value, i) => stretch(value, i) < -0.005)).length;

    const lowest = points.reduce((min, p) => (p.expected < min.expected ? p : min), { date: today, expected: wallet.balance, low: 0, high: 0 });

    return {
      walletId: wallet.id,
      points,
      events: own,
      lowest: { date: lowest.date, expected: lowest.expected },
      risk: Math.round((negative / SIMULATIONS) * 100),
      runsOut: points.find((p) => p.expected < 0)?.date ?? null,
      goalDate: wallet.goal > 0 && wallet.balance < wallet.goal ? points.find((p) => p.expected >= wallet.goal)?.date ?? null : null,
    };
  });
}

export const enoughHistory = (historyDays: number) => historyDays >= MIN_HISTORY_DAYS;

/** The next payday: the chosen day of the month, else the next scheduled income, else a month from now. */
export function nextPayday(today: string, payday: number | null, events: Event[]): string {
  if (payday) {
    for (let months = 0; months <= 1; months++) {
      const month = day(today).plus({ months });
      const date = month.set({ day: Math.min(payday, month.daysInMonth!) }).toISODate()!;
      if (date > today) return date;
    }
  }
  const income = events.filter((e) => e.kind === "income").map((e) => e.date).sort()[0];
  return income ?? day(today).plus({ months: 1 }).toISODate()!;
}

// ---------- Replay: what would have been predicted, against what happened ----------

const CHECKPOINTS = 12;
export const REPLAY_DAYS = 30;
const TARGET = 0.8;
const MAX_SPREAD = 6;

export type Checkpoint = { from: string; date: string; predicted: number; low: number; high: number; actual: number; hit: boolean; rawHit: boolean };
export type Replay = { line: { date: string; expected: number }[]; checkpoints: Checkpoint[]; spread: number };

// A little slack, so a steady wallet isn't a miss over a rounding difference
const slackFor = (predicted: number) => Math.max(1, Math.abs(predicted) * 0.01);

type Raw = Omit<Checkpoint, "hit" | "rawHit">;

/** How many times its raw width a range had to be to contain what happened. */
const needed = (c: Raw) => {
  const miss = c.actual - c.predicted;
  if (Math.abs(miss) <= slackFor(c.predicted)) return 0;
  const half = miss > 0 ? c.high - c.predicted : c.predicted - c.low;
  return (Math.abs(miss) - slackFor(c.predicted)) / Math.max(half, slackFor(c.predicted));
};

/** The widening that would have caught 8 in 10 of these. Never narrows. */
export function spreadFor(checkpoints: Raw[]): number {
  if (checkpoints.length < 3) return 1;
  const sorted = checkpoints.map(needed).sort((a, b) => a - b);
  return Math.min(MAX_SPREAD, Math.max(1, sorted[Math.ceil(sorted.length * TARGET) - 1]!));
}

const inside = (c: Raw, spread: number) => {
  const slack = slackFor(c.predicted);
  return c.actual >= c.predicted - (c.predicted - c.low) * spread - slack && c.actual <= c.predicted + (c.high - c.predicted) * spread + slack;
};

/** Occurrences of the rules in (after, end], also before their first date: today's rules are all we know of the past. */
export function pastEvents(rules: Rule[], after: string, end: string): Event[] {
  return rules.flatMap((rule) => {
    const unit = UNITS[rule.frequency];
    const start = day(rule.startDate);
    const planned = amountOf(rule, rule.history?.filter((c) => c.date <= after));
    const first = Math.floor(day(after).diff(start, unit)[unit]) - 1;
    const events: Event[] = [];
    for (let n = first; n < first + 60; n++) {
      const date = start.plus({ [unit]: n }).toISODate()!;
      if (date > end) break;
      if (date <= after) continue;
      const base = { date, label: rule.description };
      const sign = rule.type === "income" ? 1 : -1;
      const { amount, samples } = planned;
      events.push({ ...base, walletId: rule.walletId, amount: sign * amount, kind: rule.type, samples: samples?.map((v) => v * sign) });
      if (rule.type === "transfer" && rule.toWalletId) events.push({ ...base, walletId: rule.toWalletId, amount: rule.received, kind: "transfer" });
    }
    return events;
  });
}

/**
 * Runs the forecast as of earlier dates, each time using only the spending known then,
 * and compares the 30-day prediction with the balance that followed.
 */
export function replay(
  walletId: string,
  balanceOn: (date: string) => number,
  rules: Rule[],
  expenses: PastExpense[],
  today: string,
  firstDay: string,
): Replay {
  const line: Replay["line"] = [];
  const raw: Raw[] = [];
  const own = expenses.filter((e) => e.walletId === walletId);

  for (let k = CHECKPOINTS; k >= 1; k--) {
    const from = addDays(today, -REPLAY_DAYS * k);
    const history = daysBetween(firstDay, from);
    if (!enoughHistory(history)) continue;

    const date = addDays(from, REPLAY_DAYS);
    const wallet = { id: walletId, balance: balanceOn(from), isSaving: false, goal: 0 };
    const weeks = new Map([[walletId, everydayWeeks(own, rules, from, history)]]);
    const [forecast] = simulate([wallet], pastEvents(rules, from, date), weeks, from, REPLAY_DAYS);
    const last = forecast!.points[forecast!.points.length - 1]!;
    raw.push({ from, date, actual: round(balanceOn(date)), predicted: last.expected, low: last.low, high: last.high });
    if (k === 1) line.push({ date: from, expected: round(wallet.balance) }, ...forecast!.points.map((p) => ({ date: p.date, expected: p.expected })));
  }

  return {
    line,
    // Each month is judged with a width learned from the other months only, so the score isn't self-marked
    checkpoints: raw.map((c, i) => {
      const spread = spreadFor(raw.filter((_, other) => other !== i));
      return {
        ...c,
        low: round(c.predicted - (c.predicted - c.low) * spread),
        high: round(c.predicted + (c.high - c.predicted) * spread),
        hit: inside(c, spread),
        rawHit: inside(c, 1),
      };
    }),
    spread: spreadFor(raw),
  };
}
