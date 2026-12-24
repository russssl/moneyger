# Forecast engine improvements

Everything here keeps the forecast deterministic: plain statistics, no LLM, no seasons.

## Honesty of the accuracy score

- [x] The replay only uses recurring items that existed at the time, and doesn't assume one ran before its start date
- [x] Each wallet is judged from its own first day, so a new wallet in an old account isn't padded with empty months or perfect "0 predicted, 0 actual" checkpoints
- [x] Calibration rebuilt: the simulation's own range is trusted, and the replay (every two weeks back a year) only adds money where it really fell short, per side and at 1, 3 and 6 months, pulled toward nothing when the evidence is thin or from when the engine knew little
- [x] Chance of running out is checked against the deepest dips that really happened, not stretched from the month-end range
- [x] The track record ("usually off by") is shown apart and never bends the forecast

## Everyday spending

- [x] Balance corrections count as money that moved without being entered (except a wallet's opening balance)
- [x] Keep one-off spending out of the "usual" level and draw it at the rate it happened over up to a year
- [x] Weight recent weeks more (each week back counts 8% less), so a change of habits shows within a couple of months
- [ ] Take the day of the month into account (spending is heavier after payday)
- [ ] Treat irregular income separately from spending

## Recurring payments

- [x] Detect payments that repeat monthly or weekly without being set up (same wallet, kind and description, similar amount, at least 3 or 4 in a row, nothing much in between) and schedule them
- [x] Match past payments to recurring items only near an occurrence date, one payment per occurrence (per side, for transfers)
- [x] An overdue item doesn't land tomorrow if a fitting payment was recorded around its date, and only the latest overdue occurrence counts
- [ ] Offer detected repeats to the user as recurring items to set up

## Combining wallets

- [x] All wallets are simulated together on the same drawn weeks, and a large transfer moves money in both wallets at once
- [x] The wishlist uses one total of everything that isn't savings from the same runs, instead of adding each wallet's cautious guess

## Smaller points

- [x] Payday without a set day is the next income at least half the size of the biggest one, so small interest doesn't count
- [x] Safe to spend counts money put into savings by hand, not just spending
- [ ] Uncertainty in dates: late salary, flexible bills paid on the last day

## Speed and explanation

- [x] Simulation and replay about 4-6x faster (typed arrays, plain day numbers)
- [x] Cache the replay per user under a hash of the data it reads (and the engine version)
- [ ] Explain the low point ("rent on the 5th, then your usual spending")

## Testing

- [ ] Calibration tests on the realistic seed: the 80% range should contain about 80% of outcomes
- [ ] Simple invariants: more income never lowers a balance, zero variation gives one exact line
