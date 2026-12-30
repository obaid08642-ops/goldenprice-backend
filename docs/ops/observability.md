# Observability (Phase 6)

## What exists now
- **Structured logging**: set `LOG_FORMAT=json` on Render → one JSON line
  per event (`ts/level/event/…`), secrets/PII keys redacted automatically.
  Default stays human text. Freshness incidents + unhandled errors log
  through it today; migrate other `console.*` opportunistically.
- **Error tracking**: set `ERROR_WEBHOOK_URL` (https) → unhandled errors
  POST `{error, context}` (redacted, stack capped). Optional
  `ERROR_SAMPLE_RATE` 0–1. Point it at Sentry's relay, Slack, or your own
  collector. Unset = zero network. Stats on `/api/admin/health`.
- **Alerts**: freshness incidents also POST to `OPS_ALERT_WEBHOOK_URL`
  (6h per-incident cooldown), alongside the existing email path.
- **Uptime/freshness probe**: `node scripts/uptime-check.mjs` — exit
  0 ok / 1 degraded / 2 down; run it from the same external robot that
  pings Render every 5 minutes. `UPTIME_BASE_URL` overrides the target.
- **Conversions (GA4)**: `key_signup`, `checkout_start`, `purchase`,
  `alert_create` — product dimensions only (plan/method/asset), never
  email or key material. Mark `key_signup` + `purchase` as key events in
  GA4 admin.
- **Ad attribution**: `rp_ad_*` events now carry `ad_slot`, `ad_network`,
  `ad_page`, `ad_lang`. Revenue lives in network dashboards; join on
  (date, network, slot). Client code never estimates revenue.

## Owner steps
1. Render env: `LOG_FORMAT=json`; create a webhook endpoint (Slack/
   Telegram bridge/Sentry) and set `OPS_ALERT_WEBHOOK_URL` +
   `ERROR_WEBHOOK_URL` (values planted by owner, never in chat).
2. Add `uptime-check.mjs` (or an HTTP monitor on `/api/health` +
   keyword `ok`) to the external pinger; alert on 2 consecutive failures.
3. GA4: mark key events above; build a funnel key_signup → purchase.
4. Weekly: export network revenue by slot, join with `rp_ad_viewable`
   counts to get eCPM per slot/page/language.
