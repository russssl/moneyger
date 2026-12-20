import { type DateTime } from "luxon";

export type Place = "current" | "savings" | "cash";

export type Entry = {
  place: Place;
  type: "income" | "expense" | "adjustment" | "transfer";
  at: DateTime;
  amount: number;
  description: string;
  category?: string;
  to?: Place;
  rule?: string;
};

export type RuleSpec = {
  key: string;
  place: Place;
  type: "income" | "expense" | "transfer";
  description: string;
  amount: number;
  category?: string;
  to?: Place;
  frequency: "monthly" | "yearly";
  variable: boolean;
  startDate: string;
  nextDate: string;
  occurrences: number;
  createdOn: string;
};

export const OPENING: Record<Place, number> = { current: 1500, savings: 2400, cash: 60 };

const SEED = 20260101;
const PAYDAY = 28;

function generator(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return {
    chance: (p: number) => next() < p,
    between: (min: number, max: number) => min + next() * (max - min),
    size: (median: number, spread = 0.5) => Math.round(median * Math.exp(normal() * spread) * 100) / 100,
    normal,
  };
}

type Repeat = {
  key: string;
  place: Place;
  type: RuleSpec["type"];
  description: string;
  category?: string;
  to?: Place;
  frequency: RuleSpec["frequency"];
  variable?: boolean;
  day: number;
  month?: number;
  amountOn: (date: DateTime) => number;
  setUpAfter?: number;
  paidOn?: (date: DateTime) => DateTime;
};

export function realisticYear(now: DateTime, years = 1): { entries: Entry[]; rules: RuleSpec[] } {
  const random = generator(SEED);
  const today = now.startOf("day");
  const first = today.minus({ days: 365 * years - 1 });
  const entries: Entry[] = [];
  const rules: RuleSpec[] = [];

  const add = (place: Place, type: Entry["type"], at: DateTime, amount: number, description: string, category?: string, extra: Partial<Entry> = {}) => {
    if (at.startOf("day") > today || at.startOf("day") < first) return;
    entries.push({ place, type, at, amount, description, category, ...extra });
  };
  const noon = (date: DateTime) => date.set({ hour: 12, minute: 0 });
  const after = (days: number) => first.plus({ days });
  const workday = (date: DateTime) => (date.weekday > 5 ? date.minus({ days: date.weekday - 5 }) : date);

  const repeat = (r: Repeat) => {
    const step = r.frequency === "monthly" ? "months" : "years";
    const inMonth = (m: DateTime) => m.set({ day: Math.min(r.day, m.daysInMonth!) });
    let start = r.frequency === "monthly" ? inMonth(first.startOf("month")) : today.set({ month: r.month!, day: r.day });
    if (r.frequency === "yearly") start = (start > today ? start.minus({ years: 1 }) : start).minus({ years: years - 1 });
    if (r.frequency === "monthly" && start < first) start = inMonth(first.startOf("month").plus({ months: 1 }));

    const created = r.setUpAfter === undefined ? null : after(r.setUpAfter);
    let n = 0;
    let linked = 0;
    let ruleStart: DateTime | null = null;
    let last = r.amountOn(start);
    for (; start.plus({ [step]: n }) <= today; n++) {
      const date = start.plus({ [step]: n });
      const isLinked = !!created && date >= created;
      if (isLinked) {
        ruleStart ??= date;
        linked++;
      }
      last = r.amountOn(date);
      add(r.place, r.type, noon(r.paidOn?.(date) ?? date), last, r.description, r.category, { rule: isLinked ? r.key : undefined, to: r.to });
    }
    if (!created) return;
    const nextDate = start.plus({ [step]: n });
    rules.push({
      key: r.key, place: r.place, type: r.type, description: r.description, category: r.category, to: r.to,
      frequency: r.frequency, variable: !!r.variable, amount: last, occurrences: linked,
      startDate: (ruleStart ?? nextDate).toISODate()!, nextDate: nextDate.toISODate()!, createdOn: created.toISODate()!,
    });
  };

  const fixed = (amount: number) => () => amount;
  const from = (days: number, before: number, then: number) => (date: DateTime) => (date >= after(days) ? then : before);

  repeat({ key: "salary", place: "current", type: "income", description: "Salary", category: "Salary", frequency: "monthly", day: PAYDAY, setUpAfter: 0, amountOn: from(240, 1680, 1750), paidOn: workday });
  repeat({ key: "rent", place: "current", type: "expense", description: "Rent", category: "Housing", frequency: "monthly", day: 1, setUpAfter: 0, amountOn: fixed(540) });
  repeat({ key: "netflix", place: "current", type: "expense", description: "Netflix", category: "Subscriptions", frequency: "monthly", day: 12, setUpAfter: 0, amountOn: from(150, 12.99, 13.99) });
  repeat({ key: "saving", place: "current", type: "transfer", description: "Savings", to: "savings", frequency: "monthly", day: 29, setUpAfter: 30, amountOn: fixed(150) });
  repeat({ key: "utilities", place: "current", type: "expense", description: "Utilities", category: "Housing", frequency: "monthly", variable: true, day: 10, setUpAfter: 60,
    amountOn: (date) => Math.round((95 + 45 * Math.cos((2 * Math.PI * (date.month - 1)) / 12)) * (1 + random.normal() * 0.05) * 100) / 100 });
  repeat({ key: "internet", place: "current", type: "expense", description: "Internet", category: "Subscriptions", frequency: "monthly", day: 15, amountOn: fixed(25) });
  repeat({ key: "phone", place: "current", type: "expense", description: "Phone plan", category: "Subscriptions", frequency: "monthly", day: 18, amountOn: fixed(14.9) });
  repeat({ key: "spotify", place: "current", type: "expense", description: "Spotify", category: "Subscriptions", frequency: "monthly", day: 5, amountOn: from(200, 10.99, 11.99) });
  repeat({ key: "transit", place: "current", type: "expense", description: "Transit pass", category: "Transport", frequency: "monthly", day: 2, amountOn: fixed(45) });
  repeat({ key: "insurance", place: "current", type: "expense", description: "Home insurance", category: "Health", frequency: "yearly", month: 3, day: 14, amountOn: fixed(190) });

  const hobby = after(Math.floor(random.between(30, 365 * years - 60)));

  for (let day = first; day <= today; day = day.plus({ days: 1 })) {
    const weekday = day.weekday;
    const at = (from: number, to: number) => day.set({ hour: Math.floor(random.between(from, to + 1)), minute: Math.floor(random.between(0, 60)) });
    const sincePay = day.day >= PAYDAY ? day.day - PAYDAY : day.day + day.minus({ months: 1 }).daysInMonth! - PAYDAY;
    const mood = sincePay < 7 ? 1.3 : sincePay >= 23 ? 0.75 : 1;
    const prices = 1 + 0.03 * (day.diff(first, "days").days / 365);
    const spend = (category: string, place: Place, p: number, median: number, spread: number, from: number, to: number, description: string) => {
      if (random.chance(Math.min(1, p))) add(place, "expense", at(from, to), random.size(median * prices, spread), description, category);
    };

    const shop = weekday === 6 ? "Supermarket" : random.chance(0.6) ? "Discount store" : "Corner shop";
    spend("Groceries", "current", weekday <= 5 ? 0.3 : weekday === 6 ? 0.75 : 0.08, weekday === 6 ? 32 : 18, 0.55, weekday === 6 ? 10 : 17, weekday === 6 ? 13 : 19, shop);
    spend("Groceries", "current", weekday <= 6 ? 0.08 : 0.25, 5, 0.3, 7, 11, "Bakery");
    if (weekday <= 4) spend("Dining", "current", 0.12 * mood, 7, 0.3, 8, 14, "Coffee");
    if (weekday === 5) spend("Dining", "current", 0.3 * mood, 20, 0.4, 18, 22, "Dinner");
    if (weekday === 6) spend("Dining", "current", 0.35 * mood, 26, 0.4, 12, 22, "Restaurant");
    if (weekday === 7) spend("Dining", "current", 0.2 * mood, 22, 0.4, 12, 20, "Lunch out");
    if (weekday >= 5) spend("Entertainment", "current", 0.08 * mood, 18, 0.4, 18, 23, "Cinema");
    spend("Shopping", "current", 0.06 * mood, 28, 0.7, 11, 19, "Shopping");
    spend("Health", "current", 0.02, 14, 0.5, 9, 18, "Pharmacy");
    spend("Transport", "current", 0.03 * mood, 11, 0.4, 7, 23, "Taxi");
    spend("Dining", "cash", 0.13, 6, 0.3, 8, 16, "Coffee");
    if (weekday === 6) spend("Groceries", "cash", 0.35, 9, 0.4, 9, 12, "Market");
    if (day >= hobby && day < hobby.plus({ weeks: 6 }) && (weekday === 2 || weekday === 4)) add("current", "expense", at(18, 20), 14, "Climbing", "Entertainment");
  }

  for (let month = first.startOf("month"); month <= today; month = month.plus({ months: 1 })) {
    add("current", "transfer", noon(month.set({ day: 4 })), random.chance(0.7) ? 50 : 60, "Cash withdrawal", undefined, { to: "cash" });
    if (random.chance(0.2)) add("current", "transfer", noon(month.set({ day: 27 })), random.chance(0.5) ? 100 : 200, "Extra savings", undefined, { to: "savings" });
  }

  for (let year = 0; year < years; year++) {
    const start = first.plus({ years: year });
    const sometime = () => start.plus({ days: Math.floor(random.between(0, 365)) }).set({ hour: Math.floor(random.between(9, 20)) });
    const once = (count: number, median: number, spread: number, description: string, category: string) => {
      for (let i = 0; i < count; i++) add("current", "expense", sometime(), random.size(median, spread), description, category);
    };
    once(1, 250, 0.4, "Electronics", "Shopping");
    once(2, 110, 0.6, "Repair", "Transport");
    once(2, 60, 0.5, "Doctor", "Health");
    once(5, 35, 0.4, "Gift", "Shopping");
    once(3, 80, 0.4, "Clothes", "Shopping");
    once(2, 90, 0.5, "Household", "Shopping");
    for (let i = 0; i < 3; i++) add("current", "income", sometime(), random.size(50, 0.6), "Sold online", "Side Hustle");

    const trip = sometime();
    add("current", "expense", noon(trip.minus({ days: 40 })), random.size(240, 0.2), "Flights", "Travel");
    add("current", "expense", noon(trip.minus({ days: 25 })), random.size(360, 0.2), "Accommodation", "Travel");
    add("savings", "transfer", noon(trip.minus({ days: 5 })), 500, "Holiday money", undefined, { to: "current" });
    for (let i = 0; i < 8; i++) add("current", "expense", trip.plus({ days: i }).set({ hour: 14 }), random.size(42, 0.4), "Holiday spending", "Dining");
  }

  add("current", "adjustment", first.set({ hour: 8 }), OPENING.current, "Initial balance");
  add("savings", "adjustment", first.set({ hour: 8 }), OPENING.savings, "Initial balance");
  add("cash", "adjustment", first.set({ hour: 8 }), OPENING.cash, "Initial balance");

  return { entries: entries.sort((a, b) => a.at.toMillis() - b.at.toMillis()), rules };
}
