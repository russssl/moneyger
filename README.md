<h1 align="center">moneyger</h1>

<p align="center">
  A self-hosted personal finance app. See where your money went, and where it's heading.<br>
  I'm building it for myself, so it changes a lot and things will break.
</p>

<p align="center">
  <a href="#timeline">Timeline</a> ·
  <a href="#wishlist">Wishlist</a> ·
  <a href="#statistics">Statistics</a> ·
  <a href="#running-it">Run it</a> ·
  <a href="#license">License</a>
</p>

![Dashboard](docs/screenshots/dashboard.png)

You make wallets, put transactions in them, and look at where the money went. Wallets can be in different currencies and the totals are shown in your main one. Each transaction keeps the exchange rate from the day it was added, so old numbers don't move when rates do.

What else is in there:

- Expenses, income and transfers, with your own categories. One purchase can be split across several.
- Recurring payments that post themselves on the day, or wait for you to confirm. Ones that change every month, like rent or bills, are forecast from what you paid recently.
- A warning before an expense or transfer takes a wallet below zero.
- Monthly budgets per category, and savings wallets with a goal.
- A [timeline](#timeline) that guesses where each wallet will be in 1, 3 or 6 months, and how much you can spend until payday.
- A [wishlist](#wishlist) that shows when you could afford each thing.
- CSV export and import, with an optional passphrase to encrypt the file.
- It installs to a phone's home screen, and `E`, `I` and `T` open the add form on desktop.

## Timeline

It takes your recurring payments and how you've spent over the last weeks and draws a range for each wallet, not a single line. It's only useful after about two months of data. It also keeps track of how wrong its earlier guesses were and shows that number.

"What if" adds a purchase or some income to the forecast so you can see what it does. Nothing gets saved.

![Timeline](docs/screenshots/timeline.png)

## Wishlist

Add things you want with a price, how much you want them, and optionally a date you want them by. Items are planned one after another, so buying the first one comes off the money before the next is checked.

Each bar shows when an item is likely affordable and when it's safe, meaning even if spending goes worse than usual. If you set a date and you won't make it, it tells you how much to put aside each month.

"Try it" puts an item into the timeline's what-if. The check mark opens the expense form with it filled in.

![Wishlist](docs/screenshots/wishlist.png)

## Statistics

Spending by category and month, cash flow, net worth and budget history, for any wallet and date range.

![Statistics](docs/screenshots/statistics.png)

## On a phone

<p>
  <img src="docs/screenshots/phone-dashboard.png" alt="Dashboard on a phone" width="280">
  <img src="docs/screenshots/phone-timeline.png" alt="Timeline on a phone" width="280">
</p>

## Not there yet

- No bank sync. You type things in.
- No offline mode.
- No automated tests.
- The CSV export leaves out budgets, recurring payments and the wishlist.

## Running it

You need Docker.

```bash
mkdir moneyger && cd moneyger
curl -O https://raw.githubusercontent.com/russssl/moneyger/main/.env.example
curl -o docker-compose.yml https://raw.githubusercontent.com/russssl/moneyger/main/docker-compose.prod.example.yml
cp .env.example .env
```

Fill in these in `.env`:

```bash
AUTH_SECRET=        # any long random string, e.g. from: openssl rand -base64 32
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=
ALLOWED_ORIGINS=http://localhost:3000
```

Then:

```bash
docker compose up -d
```

It's at http://localhost:3000. Put a reverse proxy in front for https.

The image is `ghcr.io/russssl/moneyger`, tagged `latest` and by version (`0.3.2`, `0.3`). To update: `docker compose pull && docker compose up -d`.

## Working on it

Node 22 or newer, pnpm (via `corepack enable`) and Docker for Postgres and Redis.

The dev database uses `admin` / `admin` and the `postgres` database, so put those in `.env`, with `POSTGRES_HOST=localhost` and `ALLOWED_ORIGINS=http://localhost:5173`.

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

**Addresses:** `ALLOWED_ORIGINS` is a comma separated list of every address the app is reached on, for example `https://money.example.com,http://192.168.1.20:3000`. Requests from any other address are refused. The first one is the main address, used for links in emails, sign-in callbacks and passkeys, which only work on that address and need https.

**Updates:** the app shows its version in the sidebar, and a link when a newer release is out. To find out, the server asks GitHub's public API, at most every five minutes while the app is in use. Set `UPDATE_CHECK=false` to stop that.

**Exchange rates** come from [fxratesapi.com](https://fxratesapi.com). It answers without a key at a lower limit; set `EXCHANGE_RATE_API_KEY` for the higher one. The free plan is enough: all rates come in one request, are cached for a day, and historical data is never fetched. Using more than one currency needs the provider to be reachable. `SUPPORTED_CURRENCIES` limits which ones are offered and fetched.

**Sign-in** has email and password, passkeys and two-factor built in.
- GitHub and Google need their client ID and secret.
- Any OpenID Connect provider works with `OIDC_DISCOVERY_URL`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`.
- An OIDC sign-in joins an existing account with the same email only if the provider marks the email verified. Set `OIDC_TRUST_EMAIL=true` to skip that check for a provider whose users can't choose their own address.

**Email** uses the `SMTP_*` variables, for verification and account emails.

## Built with

React, TanStack Router and Query, Tailwind and Recharts on the front. Hono, Drizzle and Postgres behind it, Redis for caching rates, Better Auth for accounts.

## License

[AGPL-3.0](LICENSE). You can use it, change it and share it, for yourself or for others. If you run a modified version as a service for other people, you have to publish your changes under the same license.

The name "moneyger" and the logo are not covered by the license. If you fork it, use your own.
