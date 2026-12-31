# Environment variables (names only — never commit values)

| Name | Used by | Purpose |
|---|---|---|
| `PORT` | server.js | HTTP listen port |
| `DATABASE_URL` | db.js | Postgres connection string (Neon today; the Prisma pooled URL after the owner switch in `docs/PRISMA-MIGRATION-AR.md`); storage is disabled when unset |
| `PRISMA_DIRECT_URL` | db-migrate.js | Prisma Postgres DIRECT (non-pooled) URL, only during the Neon→Prisma migration; delete after the switch |
| `DB_EGRESS_SAVER` | db-cadence.js | DB egress saver: on unless `0`; set `0` to restore normal cadence |
| `ADMIN_TOKEN` | server.js | Gates /api/admin/*; admin endpoints are disabled when unset |
| `ADMIN_MFA_REQUIRED` | server.js | `1` = admin mutations require passkey (mfa) session; enrol passkey first (docs/ops/admin-security.md) |
| `ADMIN_SESSION_TTL_DAYS` | server.js | Admin session cookie TTL days, 1-30, default 7 |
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
| `MAIL_FROM` | server.js | From address — MUST be a verified domain; unset/sandbox refuses to send (docs/email-auth-owner.md) |
| `MAIL_ALLOW_SANDBOX` | retention.js | `1` re-enables Resend sandbox sender (dev only, never production) |
| `PAYPAL_PLAN_<PLAN>_<MONTHLY\|ANNUAL>` | clients.js | PayPal Subscriptions billing-plan ids enabling auto-renew per plan/period |
| `RETENTION_SWEEP` | clients.js | `off` disables the 6-hourly renewal/dunning/churn-save email sweep |
| `SITE_URL` | server.js / clients.js | Public base URL of the website (links in mail and API responses) |
| `API_PUBLIC_URL` | clients.js | Public base URL of this API as shown to API clients |
| `PINKSHEET_URL` | monthly.js | Source sheet URL for the monthly industrial-metals update |
| `CF_ACCOUNT_ID`, `CF_API_TOKEN` | video-storage.js | Cloudflare account + scoped token for daily-video storage (both modes) |
| `CF_KV_NAMESPACE_ID` | video-storage.js | Workers KV namespace (KV mode) |
| `CF_R2_BUCKET`, `VIDEO_PUBLIC_BASE_URL` | video-storage.js | R2 bucket + public base URL (R2 mode; R2 wins when both modes are set) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | server.js | Web-push (price alerts); sending stays dark without the key pair |
| `FCM_SERVICE_ACCOUNT_JSON` | fcm-push.js / server.js | Firebase service-account JSON (raw or base64) for native app push via FCM HTTP v1; sending stays dark (fail-closed) without it — owner steps in `docs/app-mobile-ar.md` |
| `TELEGRAM_CHANNEL_ID` | server.js | Public Telegram channel @username for the daily-video post/link |
| `EMBED_BADGES_ENABLED` | server.js | `1`/`0` deploy-time override for embed badges (wins over the kv config) |
| `SNAPSHOT_R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `SNAPSHOT_R2_ACCOUNT_ID` | snapshot-push.js | R2 snapshot push (Phase 4): bucket-scoped S3 keys; pusher stays OFF until all are set — owner steps in `docs/snapshot-push-owner.md` |
| `SNAPSHOT_SIGNING_SECRET`, `SNAPSHOT_PUSH`, `SNAPSHOT_R2_ENDPOINT` | snapshot-push.js | Optional HMAC signing secret for snapshots; `SNAPSHOT_PUSH=off` kill switch; optional S3 endpoint override |

| `LOG_FORMAT` | observability.js | `json` = structured JSON log lines (redacted); default text |
| `ERROR_WEBHOOK_URL`, `ERROR_SAMPLE_RATE` | observability.js | Error-tracking webhook (https only, env-gated off); sample rate 0-1 |
| `OPS_ALERT_WEBHOOK_URL` | observability.js / ops-budget | Freshness + uptime alert webhook, 6h cooldown per incident |
| `BACKUP_DIR`, `BACKUP_KEEP` | scripts/backup.mjs | Backup output dir / retention count (default 14) |

## Backup and restore (owner steps)

Owned dumps + monthly restore drill: `docs/ops/backup-dr.md`
(`scripts/backup.mjs`, `scripts/restore-drill.mjs`). Observability:
`docs/ops/observability.md`.

- While production is on Neon (today): keep point-in-time recovery enabled on
  the Neon project (Neon retains history within the plan's window). Restore
  drill: in the Neon console, create a branch of the database at the target
  timestamp, verify row counts on `price_daily`, then repoint `DATABASE_URL`
  at the branch's connection string and restart the service.
- After the owner switch to Prisma Postgres (`docs/PRISMA-MIGRATION-AR.md`),
  the Neon procedure above no longer applies — it remains only as the
  rollback path during the post-switch window that document describes.
  Backup/restore then follows the Prisma console procedure for the project
  (owner-side; not documented here, do not assume Neon branching exists).
- `price_daily` is the long-lived record (kept indefinitely); `price_ticks` is
  pruned to 30 days by the application (pruning pauses while the egress saver
  is on), so a restore older than 30 days still has complete daily history.
| `WEBHOOK_SWEEP` | `off` disables the 60s webhook-alert firing sweep (Phase 7). |

| `RESEND_WEBHOOK_SECRET` | Resend webhook signing secret (`whsec_…`) for bounce/complaint suppression (`POST /api/email/resend-webhook`). Owner: create webhook in Resend pointing at `https://api.radarprice.org/api/email/resend-webhook`, events `email.bounced` + `email.complained`, plant secret on Render. Unset = webhook 503, no suppression updates. |
| `KEY_ROTATION_GRACE_HOURS` | Hours the previous API key stays valid after rotation (default 24, 0 = immediate cutover). |
| `INVOICE_SELLER_NAME`, `INVOICE_SELLER_ADDRESS`, `INVOICE_TAX_ID` | invoices.js | Seller identity on invoices; unset = document labelled payment receipt, not tax invoice |
| `INVOICE_VAT_RATE_PCT`, `INVOICE_VAT_MODE` | invoices.js | VAT rate + `inclusive`/`exclusive`/`none` (default none — no rate invented) |
| `INVOICE_PREFIX`, `INVOICE_FOOTER` | invoices.js | Invoice number prefix (default RP) / footer text |
| `BACKUP_REPORT` | scripts/backup-cycle.mjs | Backup cycle report path (default `<BACKUP_DIR>/last-cycle.json`) |
