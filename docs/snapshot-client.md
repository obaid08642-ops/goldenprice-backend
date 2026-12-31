# Snapshot CDN client switch (Phase 4 slice C)

Site/app price polling can read the one bundled snapshot document
(all assets + FX rates) from Cloudflare instead of the Render origin.
Render stays the collector and pushes the snapshot to R2 (~15 s
cadence); visitors then cost ~0 origin egress. **Off by default**:
until the owner sets the URL below, polling is byte-for-byte today's
origin behaviour (`/api/overview` + `/api/rates`).

## How it works
- `web/src/lib/snapshot-client.js`: ETag/304 conditional poll,
  plausibility validation (GOLD price > 0), stale detection
  (`updated` older than 10 min = push pipeline down).
- `live.ts` (asset/home/app pages) and `mygold.ts` poll the snapshot
  when `boot.snapshot` is set; any failure/invalid/stale falls back
  to the origin API for that poll. Stale-triggered origin fallback is
  rate-limited to once per 5 min per page so a dead push pipeline
  cannot recreate origin egress; between attempts the stale snapshot
  is served with its own honest `updated` stamp (the displayed age).
- Chart / ticks / history stay on the origin with CDN shared-cache
  headers (`s-maxage` + `stale-while-revalidate`, set in server.js).
  Local prices are computed client-side from snapshot rates.
- The configured URL serves the pusher's `snapshot/latest.json`
  POINTER (`{seq, updated, key, sha256, bytes}`), not the full
  document: both consumers follow `key` one hop to the immutable
  epoch object `snapshot/<seq>.json` (Phase 13 slice 6; before that
  fix both expected the full document at latest.json and would have
  silently fallen back to origin forever). A URL serving the full
  document directly is still accepted.
- Edge-fresh (Phase 2) reads the same pointer via the Pages env var
  `SNAPSHOT_URL`.

## Owner steps to switch on (in order)
1. R2 snapshot object is being pushed and served on a public CDN host
   (custom domain preferred) with:
   - `Cache-Control: public, max-age=0, s-maxage=10, stale-while-revalidate=30`
   - a strong `ETag` that changes when the document changes
   - CORS: `Access-Control-Allow-Origin: *` and
     `Access-Control-Expose-Headers: ETag` (browser pollers are
     cross-origin; without CORS the fetch fails and clients silently
     fall back to origin — safe, but no egress saving).
2. `https://snapshot.radarprice.org` is already in `connect-src` in
   `web/public/_headers` (Phase 13 slice 6; CSP is report-only today,
   but keep it truthful before enforcing). A different snapshot host
   needs its own connect-src entry first.
3. Set build env
   `PUBLIC_SNAPSHOT_URL=https://snapshot.radarprice.org/snapshot/latest.json`
   in Pages (both projects) and redeploy. Set Pages env
   `SNAPSHOT_URL` to the same URL for edge-fresh. CORS on the snapshot
   host must cover BOTH latest.json and snapshot/<seq>.json.
4. Verify: page poll requests go to the snapshot host (304s between
   pushes), hero stamp stays minutes-fresh, origin `/api/overview`
   traffic drops to fallback-only. Watch Render egress for 3 days.
5. Rollback: unset `PUBLIC_SNAPSHOT_URL` (and `SNAPSHOT_URL`) and
   redeploy — clients return to origin polling, no code change.
