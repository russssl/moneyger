# moneyger

A personal finance app that I'm building for myself. You keep track of your wallets, and it shows where the money went and where your balances are heading.

It's still changing a lot, so expect things to break between versions.

![Dashboard](docs/screenshots/dashboard.png)

## What it does

**Wallets** in different currencies, each with its own color. Totals are shown in your main currency. Each transaction keeps the exchange rate from the moment it was added, so past figures don't move when rates do.

**Transactions**: expenses, income and transfers between wallets, with your own categories.

**Recurring payments** (weekly, monthly or yearly). They can post themselves on the due day, or wait for you to confirm or skip.

**Budgets** per category, by month, with a history of which ones you kept.

**Savings** wallets with a goal.

### Timeline

Where each wallet is likely to be in 1, 3 or 6 months. It combines your recurring payments with how you've actually spent in past weeks, and draws a range rather than one confident line. It also tells you how much is free to spend until payday, and how far off its past predictions were.

"What if" lets you drop in a purchase or some extra income and see what it does. Nothing gets saved.

It needs about two months of history before it says much about everyday spending.

![Timeline](docs/screenshots/timeline.png)

### Statistics

A money flow graph, net worth over time, spending by category, weekday and hour, what your recurring payments cost, and a few health measures such as savings rate.

![Statistics](docs/screenshots/statistics.png)

### On a phone

<p>
  <img src="docs/screenshots/phone-dashboard.png" alt="Dashboard on a phone" width="300">
  <img src="docs/screenshots/phone-timeline.png" alt="Timeline on a phone" width="300">
</p>

There's no bank sync. You enter things yourself.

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

- **Exchange rates:** set `EXCHANGE_RATE_API_KEY` ([fxratesapi.com](https://fxratesapi.com)). You need it to use more than one currency. `SUPPORTED_CURRENCIES` limits which ones are offered and fetched. The free plan is enough, no subscription needed: all rates come in one request, cached for a day, and historical data is never fetched.
- **Sign-in:** email and password, passkeys and two-factor are built in. GitHub and Google need their client ID and secret. Any OpenID Connect provider works with `OIDC_DISCOVERY_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`.
- **Email:** the `SMTP_*` variables, for verification and account emails.

## Built with

React, TanStack Router and Query, Tailwind and Recharts on the front. Hono, Drizzle and Postgres behind it, Redis for caching rates, Better Auth for accounts.
