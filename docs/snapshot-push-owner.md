# Snapshot push (Phase 4 slice A) — owner setup

Render stays the collector on the FREE plan. Every 15 s (adaptive
30/60 s on egress pace) it pushes ONE bundled snapshot — all 157
assets + FX rates, trimmed, gzipped — to Cloudflare R2. Site, app and
the API gateway then distribute from R2/CDN, so Render egress stops
scaling with audience. Until the env below is set the pusher is OFF
and nothing changes.

## Numbers (measured 2026-12-31)

- Full overview gzip measured live: **17,228 B**; the trimmed
  snapshot is smaller (perf/52-week/ath fields stay on origin).
- Push cost at 17,228 B: 15 s ≈ 2.98 GB/mo, 30 s ≈ 1.49 GB/mo,
  60 s ≈ 0.75 GB/mo. Render free cap: **5 GB/mo** egress.
- Governor: 15 s while the month-end projection of ALL egress fits
  inside cap − 2% safe-side reserve (4.9 GB usable); 30 s as it
  approaches; 60 s past it. Alert logged + `alert70` in admin health
  at 70% of cap (month-to-date or projected).
- Unchanged content (weekend freeze) is skipped, with a heartbeat
  push at least every ~60 s so a frozen market ≠ dead collector.
- R2 writes: 2 objects/push (epoch + tiny pointer) ≈ 345,600
  Class A ops/mo at 15 s — inside the 1M free tier.

## Owner steps (dashboard, values never in chat/git)

1. Cloudflare → R2 → create bucket **`radarprice-snapshot`**
   (dedicated; do not reuse the video bucket).
2. Bucket → Settings → **Object lifecycle rules**: add rule for
   prefix `snapshot/` — expire objects after **1 day**. (Epoch
   objects are immutable and accumulate ~2.9 GB/mo without this;
   with it storage stays ~100 MB and last-good retention is a day.)
3. R2 → Manage R2 API Tokens → create token scoped to **this bucket
   only**, Object Read & Write. Note the Access Key ID + Secret.
4. Render → service → Environment → set (names only here):
   - `SNAPSHOT_R2_BUCKET` = `radarprice-snapshot`
   - `R2_ACCESS_KEY_ID` = (from step 3)
   - `R2_SECRET_ACCESS_KEY` = (from step 3)
   - `SNAPSHOT_R2_ACCOUNT_ID` = your Cloudflare account id
     (or rely on existing `CF_ACCOUNT_ID`)
   - optional `SNAPSHOT_SIGNING_SECRET` = long random string; when
     set, every snapshot carries an HMAC `sig` consumers verify.
   - kill switch anytime: `SNAPSHOT_PUSH=off`.
5. Redeploy/restart Render. Verify:
   - Logs: `[snapshot-push] R2 snapshot push enabled (15s adaptive)`
   - R2 bucket: `snapshot/latest.json` + `snapshot/<seq>.json`
     appearing, seq increasing every ~15 s.
   - `GET /api/admin/health` → `snapshotPush`: `enabled:true`,
     `lastSuccessAt` fresh, `cadenceSec:15`, `alert70:false`,
     `bytesMonth` growing ~17 KB/push.
6. Watch Render dashboard egress for the first week against the
   admin-health projection; the governor backs off automatically,
   but the dashboard is the meter of record.

## Objects

- `snapshot/<seq>.json` — immutable epoch snapshot, gzip-encoded
  JSON `{v, seq, updated, generatedAt, items, rates, sig?}`,
  `Cache-Control: immutable`. seq is time-based and strictly
  increasing; consumers reject seq ≤ last seen (replay protection).
- `snapshot/latest.json` — tiny pointer `{seq, updated, key, sha256,
  bytes}` written only after its epoch succeeded, so latest always
  names a complete snapshot; a failed push leaves the previous
  last-good serving with its age declared by `updated`.

Rollback: set `SNAPSHOT_PUSH=off` (or remove the env) and restart —
distribution falls back to origin reads; no data migration involved.
