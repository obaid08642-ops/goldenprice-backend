# Phase 10 slice A — security/API completion

## API keys hashed at rest + rotation
- `api_clients.api_key` / `status_token` plaintext columns are nulled by
  the `db.js` initDb migration after backfilling `api_key_hash`,
  `api_key_prefix`, `status_token_hash` (SHA-256, domain-separated;
  144-bit random keys need no slow KDF). Legacy `api_keys` likewise.
- Plaintext is shown/emailed exactly once at issuance (instant verify,
  admin approve/issue, payment activation, rotation) and never stored.
  Status can no longer re-reveal a key; lost key = rotate.
- Lookups accept hash or legacy plaintext, so old/new code overlap a
  deploy; gateway KV ids derive from the stored hash, with a legacy-id
  fallback in the Worker until the first post-deploy key sync.
- Rotation: `POST /api/keys/rotate {id, token}` (self-service) and
  `POST /api/admin/clients/:id/rotate`. Previous key valid for
  `KEY_ROTATION_GRACE_HOURS` (default 24) at origin and edge (sync emits
  a second directory record expiring at `prev_expires_at`).

## Status token out of the URL
- `POST /api/keys/status {id, token}`; the old GET form answers 405.
  Developers pages (en + [lang]) updated. Status tokens hashed at rest.

## MCP behind the gateway
- Worker route `api.radarprice.org/mcp*`: KV auth, per-tool credit
  pricing mirrored from origin (get_prices=25 … initialize=1,
  compare_assets per distinct symbol), reserve → signed proxy to origin
  `/mcp` → commit only on JSON-RPC success (rpc error = no charge).
  Origin skips double-counting via the existing gateway proxy signature.
- Owner deploy: redeploy Worker (routes in `gateway/wrangler.toml`);
  rollback = delete the `/mcp*` route (origin /mcp keeps working).

## Ad telemetry server sink
- `POST /api/ad-telemetry` batched aggregate counters only
  (day/event/slot/network/page/lang in `ad_telemetry_daily`); no IP/id/URL.
  Client batches from `tele()` (20 events / 15s / pagehide beacon),
  suppressed under GPC/DNT/denied consent. Admin:
  `GET /api/admin/ad-telemetry?days=30` with fill/viewable rates.

## Email suppression + List-Unsubscribe
- `POST /api/email/resend-webhook` (Svix-verified) suppresses hard
  bounces + complaints in `email_suppressions`, unsubscribes newsletter
  rows and stops pending alerts; `sendMail` refuses suppressed addresses.
  Soft bounces never suppress. Admin list/remove endpoints included.
- Newsletter + price-alert mail carries RFC 8058 `List-Unsubscribe` +
  one-click POST endpoints.
- Owner step: create the Resend webhook (events `email.bounced`,
  `email.complained`) → `https://api.radarprice.org/api/email/resend-webhook`,
  plant `RESEND_WEBHOOK_SECRET` on Render (see docs/env.md).
