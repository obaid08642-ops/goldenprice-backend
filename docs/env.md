# Environment variables (names only — never commit values)

| Name | Used by | Purpose |
|---|---|---|
| `PORT` | server.js | HTTP listen port |
| `DATABASE_URL` | db.js | Neon Postgres connection string; storage is disabled when unset |
| `ADMIN_TOKEN` | server.js | Gates /api/admin/*; admin endpoints are disabled when unset |
| `TWELVEDATA_KEY` | server.js | Twelve Data price feed |
| `ALPHAVANTAGE_KEY` | server.js | Alpha Vantage price feed |
| `EXR_HOST` | server.js | Exchange-rate host base URL (has a public default) |
| `METALS_DEV_KEY1`, `METALS_DEV_KEY2`, `METALS_DEV_API_KEY` | server.js | metals.dev price feed keys |
| `SLX_BSC_TOKEN`, `SLX_PAIR_ADDRESS` | server.js | SilverX token/pair on BSC |
| `INDUSTRIAL_SCRAPE` | server.js | Feature flag for the industrial-metals scrape |
| `RESEND_API_KEY` | server.js | Resend mail API (contact form + price alerts) |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`, `PAYPAL_ENV` | clients.js | PayPal checkout + webhook verification for paid API plans (card path) |
| `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET` | clients.js | NOWPayments crypto checkout + IPN for paid API plans |
| `ALERT_EMAIL` | server.js | Inbox that receives contact-form mail |
| `MAIL_FROM` | server.js | From address for outgoing mail |
| `SITE_URL` | server.js / clients.js | Public base URL of the website (links in mail and API responses) |
| `API_PUBLIC_URL` | clients.js | Public base URL of this API as shown to API clients |
| `PINKSHEET_URL` | monthly.js | Source sheet URL for the monthly industrial-metals update |

## Backup and restore (owner steps, Neon console)

- The production database is a Neon Postgres project. Keep point-in-time recovery
  enabled on the project (Neon retains history within the plan's window).
- Restore drill: in the Neon console, create a branch of the database at the target
  timestamp, verify row counts on `price_daily`, then repoint `DATABASE_URL` at the
  branch's connection string and restart the service.
- `price_daily` is the long-lived record (kept indefinitely); `price_ticks` is
  pruned to 30 days by the application, so a restore older than 30 days still has
  complete daily history.
