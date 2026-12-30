# Radar Price API gateway (Cloudflare Worker)

Edge gateway for `api.radarprice.org/v1/*`. Purpose, from
`INFRA-STUDY-2026-12-10` §4: authenticated `/v1` traffic bypasses the CDN
cache and lands on the origin host, whose 5 GB/mo free egress breaks at
~110 API subscribers (one Business overview-poller alone ≈ 0.78 GB/mo).
This worker authenticates at the edge and serves **one shared snapshot**
to every subscriber, so origin egress stays ~0.2–0.8 GB/mo regardless of
subscriber count. Owner deploy steps (Arabic): [DEPLOY-AR.md](DEPLOY-AR.md).
**Nothing here is deployed by merging this package** — route + secrets are
owner-gated steps in DEPLOY-AR.md.

## Architecture

```
subscriber ──x-api-key──▶ Worker (api.radarprice.org/v1/*)
                            │ 1. auth: KV key directory (HMAC-hashed ids)
                            │ 2. debit: per-key Durable Object counters
                            │ 3. serve: shared snapshot (scope-filtered)
                            ├─ cron */5 ──signed GET──▶ origin /internal/gateway/keys
                            ├─ fetch-through (60 s) ──▶ origin /internal/gateway/snapshot
                            ├─ DO alarm 5 min ────────▶ origin /internal/gateway/usage
                            └─ proxy (chart/local/conversions) ──▶ origin /v1/*
```

### Auth — hashed key directory in KV (chosen over HMAC tokens)
Subscribers keep using their existing `gp_…` key; no client change and no
token-exchange round trip. The backend syncs approved keys to KV keyed by
`HMAC-SHA256(derivedPepper, apiKey)` — raw keys never leave the origin DB,
and a KV dump is useless without `GATEWAY_SECRET`. Each record carries
plan, scopes, expiry, freshness and limits **from `plans.js` at sync
time**, so plan changes (including the pending credit ladder: add
`p.costs` there) propagate within one sync cycle with no gateway change.
Auth is re-validated on **every** request (record, status, expiry, scope)
before any cache/snapshot lookup — auth results are never cached, and a
sync outage never bypasses auth (the last directory keeps serving;
new/revoked keys apply at the next successful sync, ≤5 min + KV
propagation ~60 s; emergency revoke = delete the KV key, DEPLOY-AR.md).

### Snapshot serving
One signed origin fetch per active colo per TTL (isolate memory + Cache
API fetch-through; in-flight dedup). KV is deliberately **not** used for
the snapshot: 60 s refresh = 1,440 KV writes/day > free tier's 1,000.
Per-plan freshness is honoured by refreshing when the snapshot is older
than the caller's `freshnessSec` (Business 15 s … Free 300 s). Scope
filtering happens per request from the full snapshot; the unfiltered
snapshot is never served to a scoped key. Responses keep the origin's
shape, ETag/304 and `X-Plan` / `X-RateLimit-*` headers. If the origin is
down, the last snapshot serves for ≤15 min with `X-Gateway-Stale: 1`
(auth/limits still enforced; staleness declared, never hidden).

### Route decisions
| Route | Edge behaviour |
|---|---|
| `/v1/overview`, `/v1/price/:sym` (plain), `/v1/rates`, `/v1/currencies`, `/v1/symbols` | snapshot, scope-filtered |
| `/v1/usage` | edge counters (fresher than origin) |
| `/v1/chart/:sym` | scope-checked, then Cache-API proxy 300 s (history moves daily; origin snapshot-cache dedups misses) |
| `/v1/local*`, price with `unit`/`currency`, future `/v1/*` | auth + debit at edge, proxied to origin (conversion/local logic stays there) |
| `/v1/plans` | public, cache-proxied 300 s (no auth, as origin) |
| `/v1/gateway-health` | public liveness + sync/snapshot age only |

### Rate limits / credits
Exact per-key counters in a SQLite-backed Durable Object (one instance
per key): per-minute, daily, monthly — the same caps `requireKey`
enforces today, seeded from `api_hits` at first sight so cutover never
resets a quota, and flushed back to `api_hits` every 5 min (billing/usage
truth stays on the backend). Units are abstract: 1 request today; when
the credit ladder merges, synced per-route `costs` debit credits through
the same counters. Declared policy: **304 responses debit** (polling is
usage). Proxied routes carry a signed `X-Gateway-Proxy-Sig` header; until
the 4-line `isGatewayProxied` patch lands in `clients.js` (snippet in
`backend/gateway-sync.js`), proxied cache-misses count at both edge and
origin — stricter, never a bypass. Snapshot routes never reach the origin.

### Backend side
`backend/gateway-sync.js` — three HMAC-signed internal endpoints
(keys / snapshot / usage), fail-closed without `GATEWAY_SECRET`, replay
window 5 min. The 3-line mount in `server.js` is deliberately **not** in
this PR (avoids conflicts with in-flight `clients.js` PRs); it is the
first deploy step in DEPLOY-AR.md.

## Limits model (verified against Cloudflare pricing page, 2026-12-11)

Free tier: Workers 100k req/day, 10 ms CPU/req; KV 100k reads/day,
**1,000 writes/day**; Durable Objects (SQLite) 100k req/day. Paid:
$5/mo incl. 10M req/mo, then $0.30/M req, KV reads $0.50/M.

Per API request this gateway spends: 1 Worker req + 1 KV read + 1 DO req
+ ~0 KV writes (diff-only sync; snapshot never touches KV). So the free
ceiling is ~100k API req/day. At the study's realistic mix (~855
req/day/subscriber average), that is **~117 subscribers free** — matching
the origin-egress breaking point it replaces.

| Subscribers | API req/day | Workers plan | Est. cost/mo | Origin egress/mo |
|---|---|---|---|---|
| 10 | ~8.5k | Free | $0 | ~0.2 GB |
| 50 | ~43k | Free | $0 | ~0.2–0.4 GB |
| ~117 | ~100k | Free (ceiling) | $0 | ~0.2–0.8 GB |
| 500 | ~427k | Paid | ~$6 | ~0.2–0.8 GB |
| 1,000 | ~855k | Paid | ~$18 (req+KV+DO overage) | ~0.2–0.8 GB |

Origin egress = snapshot refresh (18.1 KB × 1,440/day × active colos:
5 colos ≈ 0.13 GB, 30 colos ≈ 0.78 GB) + key sync (~0.2 KB/key × 288/day)
+ chart/proxy cache misses. It does not grow with subscribers. CPU:
HMAC + scope-filter of the 18 KB overview is well under the 10 ms free
budget; verify in the dashboard after deploy (DEPLOY-AR.md).

## Tests
`npm test` — plain Node ≥20, no dependencies: auth/scope, limiter caps +
credit costs + rollover + seeding, snapshot filtering, sync diff,
backend signature verify, and full worker flows (401/403/304/429, usage,
sync + revocation) against faked KV/Cache/DO/origin.

## Phase 4 fixes (2026-12-31, audit 04+10)
- **Credit parity**: overview=25, chart/local=10, symbols=5, rates=2,
  single=1, grandfathered 1/request; effective limits incl. bandwidth
  synced from `plans.js`; usage deltas carry hits+credits+bytes into
  `api_hits`. Charged **only on delivered success** (reserve/commit/
  release; 403/404/503/502 free), 304 still debits.
- **CORS/OPTIONS/HEAD** + origin-identical 401/usage shapes.
- **Snapshot from R2** (Render pushes one bundled snapshot ~15s):
  shape/size validation fail-closed, seq/updated rollback rejection,
  stale-if-error declared (`X-Gateway-Stale`, `X-Snapshot-Age`) up to
  6h policy, then honest 503. Origin fetch-through is pre-R2 fallback
  only — per-colo pull breaks Render free egress (~23.5GB/mo at 30
  colos/60s; earlier 0.2–0.8GB figures in this file were wrong).
- **Flush alarm** no longer postponed by active keys.
- **100k/day guardrails**: KV-free health, negative-key cache, per-IP
  miss/credit windows, hourly `meta:lastSync`, budget telemetry at
  50/80/95% of the 80k operating budget. Global backstop = owner WAF
  rate-limit rule (DEPLOY-AR.md). Free ceiling remains ~100–800 active
  subscribers depending on polling pattern — not thousands.
- `workers-parallel/` is **frozen**: never deploy its competing v1
  gateway; this Worker is the only /v1 gateway.
