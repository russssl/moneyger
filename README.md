# moneyger

A finance app I'm making for myself. It changes a lot, so things will break.

![Dashboard](docs/screenshots/dashboard.png)

You make wallets, put transactions in them, and look at where the money went. Wallets can be in different currencies and the totals are shown in your main one. Each transaction keeps the exchange rate from the day it was added, so old numbers don't move when rates do.

Beyond that:

- expenses, income and transfers, with your own categories. One purchase can be split across categories.
- recurring payments, which post themselves on the day or wait until you confirm
- monthly budgets per category, and savings wallets with a goal
- a timeline that guesses where each wallet will be in 1, 3 or 6 months, and how much you can spend until payday
- a wishlist that shows when you could afford each thing
- a statistics page
- CSV export and import
- it installs to a phone's home screen

## Timeline

It takes your recurring payments and how you've spent over the last weeks and draws a range for each wallet, not a single line. It's only useful after about two months of data. It also keeps track of how wrong its earlier guesses were and shows that number.

"What if" adds a purchase or some income to the forecast so you can see what it does. Nothing gets saved.

![Timeline](docs/screenshots/timeline.png)

## Wishlist

Add things you want with a price, how much you want them, and optionally a date you want them by. Items are planned one after another, so buying the first one comes off the money before the next is checked. Each bar shows when it's likely affordable and when it's safe (even if spending goes worse than usual). If you set a date and you won't make it, it tells you how much to put aside each month. "Try it" puts an item into the timeline's what-if, and the check mark opens the expense form with it filled in.

![Wishlist](docs/screenshots/wishlist.png)

## Statistics

![Statistics](docs/screenshots/statistics.png)

On a phone:

<p>
  <img src="docs/screenshots/phone-dashboard.png" alt="Dashboard on a phone" width="300">
  <img src="docs/screenshots/phone-timeline.png" alt="Timeline on a phone" width="300">
</p>

## Not there yet

No bank sync, you type things in. No offline mode. No automated tests. The CSV export doesn't include budgets or recurring payments.

## Running it

You need Docker.

```bash
git clone https://github.com/russssl/moneyger.git
cd moneyger
cp .env.example .env
```

Fill in at least these in `.env`:

```bash
AUTH_SECRET=        # any long random string, e.g. from: openssl rand -base64 32
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=
POSTGRES_HOST=localhost
PUBLIC_APP_URL=http://localhost:3000
```

Then:

```bash
docker compose up -d --build
```

The app is at http://localhost:3000. Migrations run on start.

## Working on it

Node 22 or newer, pnpm (via `corepack enable`) and Docker for Postgres and Redis.

The dev database uses `admin` / `admin` and the `postgres` database, so put those in `.env`, with `POSTGRES_HOST=localhost` and `PUBLIC_APP_URL=http://localhost:5173`.

```bash
docker compose -f docker-compose.dev.yml up -d
pnpm install
pnpm db:migrate
pnpm dev
```

| Command | What it does |
| --- | --- |
| `pnpm db:seed --demo` | A demo account with two years of data (login is at the top of `src/server/scripts/seed.ts`) |
| `pnpm db:seed` | A million transactions, for checking speed |
| `pnpm db:rebuild` | Recomputes the daily totals from transactions and reports any difference |
| `pnpm db:generate` | New migration after a schema change |
| `pnpm check` | Lint and type check |

## Optional settings

- **Exchange rates:** come from [fxratesapi.com](https://fxratesapi.com), which answers without a key at a lower limit; set `EXCHANGE_RATE_API_KEY` for the higher one. Using more than one currency needs the provider to be reachable. `SUPPORTED_CURRENCIES` limits which ones are offered and fetched. The free plan is enough, no subscription needed: all rates come in one request, cached for a day, and historical data is never fetched.
- **Sign-in:** email and password, passkeys and two-factor are built in. GitHub and Google need their client ID and secret. Any OpenID Connect provider works with `OIDC_DISCOVERY_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`. An OIDC sign-in joins an existing account with the same email only if the provider marks the email verified; set `OIDC_TRUST_EMAIL=true` to skip that check for a provider whose users can't choose their own address.
- **Email:** the `SMTP_*` variables, for verification and account emails.

## Built with

React, TanStack Router and Query, Tailwind and Recharts on the front. Hono, Drizzle and Postgres behind it, Redis for caching rates, Better Auth for accounts.
