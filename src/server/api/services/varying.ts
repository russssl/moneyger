export type Confirmed = { date: string; amount: number };

// Each older confirmation counts this much less than the one after it
const DECAY = 0.6;
const WINDOW = 12;
const MIN_ERRORS = 3;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function level(known: Confirmed[]) {
  let total = 0;
  let weights = 0;
  known.slice(-WINDOW).reverse().forEach((c, i) => {
    total += c.amount * DECAY ** i;
    weights += DECAY ** i;
  });
  return total / weights;
}

/**
 * What an item that varies will probably cost next (confirmations oldest first), and the amounts it might turn out to be.
 * Recent confirmations count most, so trends and step changes are followed; the range is how far each past guess was off.
 */
export function varyingAmount(history: Confirmed[]) {
  const amount = level(history);
  const errors = history.slice(1).map((c, i) => c.amount / level(history.slice(0, i + 1)) - 1).slice(-WINDOW);
  const recent = history.slice(-WINDOW).map((c) => c.amount);
  const samples = history.length < 2 ? [] : errors.length >= MIN_ERRORS
    ? errors.map((e) => Math.max(0.01, amount * (1 + e)))
    : recent.map((a) => amount * (a / mean(recent)));
  return { amount, samples };
}
