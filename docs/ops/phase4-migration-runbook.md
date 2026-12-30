# Phase 4 migration runbook — Render collects, Cloudflare distributes

Owner laws: Render stays FREE permanently (no paid upgrade); collection
stays on Render; Cloudflare distributes to site/app/API subscribers.
One bundled snapshot (all 157 assets + rates, measured 17,228 B gzip)
is PUSHED Render -> R2 every 15s (2.98 GB/month of the 5 GB free egress
cap; total expected 3.3-3.8 GB, 2% safe-side reserve untouched).
Adaptive backoff: 30s past 70% projected egress, 60s past 90%
(`ops-budget.js`). Public reads: CDN, no Worker. Authenticated /v1:
Worker gateway, 80k/day operating budget of the 100k/day account cap
(~277 subscribers polling overview/5min, ~833/15min, ~3,333 hourly).

Every step has a rollback. Do not start a step until the previous one
is verified. Nothing here loads production: load proof is the local
mock `scripts/load-sim-snapshot.mjs` (127.0.0.1 only, refuses prod).

## Step 0 — Baseline (owner reads dashboards, no change)
Record: Render egress this month + projection, Cloudflare Workers +
Pages Functions requests/day, CDN HIT ratio, snapshot age.
Check `API_PUBLIC_URL` in Render env: it must be set to the public API
origin (`https://api.radarprice.org` once DNS is proxied). If unset,
code falls back to the onrender.com origin, which leaks into client
docs, alert-cancel links, Telegram webhook and admin origin — wrong
public surface and extra Render egress. Verify, do not assume.
Rollback: none needed (read-only).

## Step 1 — Code fixes merged, nothing routed
Gateway credit ladder/CORS/flush-alarm fixes, R2 snapshot pusher,
mountGateway mounted (env-gated: no GATEWAY_SECRET = not mounted),
budget monitors (`scripts/ops-budget-check.mjs`).
Verify: full test suite green; pusher disabled without env.
Rollback: do not deploy / revert the PR merge commit.

## Step 2 — Create R2 bucket + KV namespace + secrets, push only
Owner creates R2 bucket and KV namespace; sets secrets by NAME only in
chat: `GATEWAY_SECRET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
(Render), Worker bindings. Enable snapshot push alone; watch snapshot
age (<45s) and Render egress pace for a week. Key directory sync is
diff-only (`scripts/gateway-ops.mjs sync-keys`, dry-run default;
unchanged directory = 0 KV writes of the 1,000/day free limit).
Rollback: unset push env / stop pusher. Site still reads origin.

## Step 3 — Gateway shadow deploy (workers.dev, no route)
Deploy Worker without a production route. Test with one real key:
response shape parity, 401/403/429, credit debit (overview=25),
CORS/OPTIONS/HEAD, CPU <10ms, usage flush back
(`gateway-ops.mjs flush-usage`, flushId dedupe makes retry safe).
Rollback: delete the Worker. Zero user impact.

## Step 4 — Edge rules: apex redirects + Functions out of visitor path
Redirect `radarprice.org/v1/*` and `/mcp` to `api.radarprice.org`
(no Function), long CDN cache for openapi/widget/embed/oembed/card,
cache rule for snapshot + chart/history, HTML cache rule for
edge-fresh (Phase 2 owner step). Goal: Worker budget spent only on /v1.
Rollback: delete the rules; Functions resume as before.

## Step 5 — Route api.radarprice.org/v1/* to gateway + rate limit
Enable route + the one free rate-limit rule on /v1 (key-burning guard).
Monitor daily: CF requests vs 80k budget, Render egress vs 70% alert
(3.5 GB), snapshot age. Alert webhook env-gated
(`OPS_ALERT_WEBHOOK_URL`).
Rollback: delete the route — /v1 falls back to origin immediately.

## Step 6 — Site/app polling reads the CDN snapshot
Point polling at the snapshot URL (SNAPSHOT_URL swap from Phase 2).
Verify freshness badges stay honest (age from `updated` inside the
snapshot; stale served labelled, never disguised).
Rollback: point polling back at the API origin.

## Step 7 — Capacity decision point (owner, explicit)
Approaching 80k/day legitimate /v1: owner chooses — accept the free
ceiling (429/1027 at peak until 00:00 UTC) or Workers Paid. Render
never upgrades. No surprise bills, no silent degradation.
Rollback: n/a (decision gate).

## Failure behaviour
Render down: last R2 snapshot served indefinitely to the public with
declared age; /v1 serves last snapshot with `X-Gateway-Stale: 1`,
auth/limits still enforced, explicit 503 after the declared policy
ceiling (6h). MCP/admin/payments/alerts pause with Render and return
with it. External snapshot-age check is the death detector.
