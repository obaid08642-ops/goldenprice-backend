# Database touch cadence

The database compute only scales to zero after an idle tail (modelled as
5 minutes). Background work used to touch it every 60 s (overview cache
warming) and every 5 min (alert scans), so it never slept: ~730 active
hours/month at the 0.25 CU floor is ~183 CU-hours, over the 100 CU-hour
free allowance, and the repeated overview query set dominated egress.

This redesign (`db-cadence.js`, wired in `db.js`/`server.js`/`clients.js`)
keeps every user-visible cadence unchanged — overview rebuild 10 s, alert
evaluation 5 min, live prices from memory — and moves database touches
into one aligned window every 15 minutes:

- **Read snapshots** (overview stats, email/push/telegram alert lists,
  digest subscribers, history, ticks, symbols, app-kv config/dedupe,
  latest-video pointer, API-key auth) are served from memory and refreshed
  at most once per window. Mutations made by this process update or
  invalidate their snapshot immediately, so a newly created alert can fire
  on the next 5-minute evaluation and a fired/cancelled one cannot repeat.
- **Batched writes**: price ticks + daily OHLC, page hits and API hits
  accumulate in memory and flush as at most 3 multi-row statements per
  window. Reads merge the queue back in, so ticks/history/chart are exact
  inside the window. Manual admin price entry flushes immediately;
  SIGTERM/SIGINT flush before exit (bounded 3 s).
- **Retention**: `page_hits` daily rows older than 180 days fold into
  `page_hits_monthly` and are deleted (atomic, in the 6-hour prune job).
- **Health**: `/api/health` reports `db.touchesLastHour`,
  `db.lastTouchAgeSec` and batch-queue depth; `/api/admin/health` adds
  `dbCadence` with per-cache stats and the model below. Health itself
  never touches the database.
- **Rollback lever**: `DB_CADENCE_WINDOW_MIN=1` restores near-immediate
  flush/refresh without a code change (clamped 1..60).

## Model

Assumptions: 0.25 CU floor, 5-minute idle tail before scale-to-zero,
30.44 days/month. Query time inside a wake is seconds.

| | Before | After (15-min windows) |
| --- | --- | --- |
| Background wakes | continuous (never sleeps) | 96/day, 2,922/month |
| Active hours/month | ~730 | ~244 (tail only) to ~268 (+30 s work/wake) |
| CU-hours/month | ~183 | **~61–67** (free allowance 100) |
| Overview-stats queries | ≥11,520/day (8/min warmer; more under polling) | 768/day (8 per window) |
| Alert-scan queries | up to ~2,000/day (5-min scans) | ≤480/day (snapshots per window) |
| Tick writes | ~40,000 statements/day (2 per tick) | ≤96 statements/day |
| Page/API hit writes | 1 per view/request | ≤192 statements/day |

Headroom: each extra isolated user-driven wake (history/chart cache miss,
alert creation, admin action) costs ~0.02 CU-hours; even 40 extra wakes a
day keeps the total under 100 CU-hours/month. Egress falls with the query
counts above — the overview result set alone is fetched 15× less often.

## Correctness notes / trade-offs

- Overview sparkline final point and performance references can lag up to
  one window (inputs are daily closes); displayed live prices do not lag.
- A hard crash can lose up to one window of queued ticks/hits. Live prices
  persist in `cache.json`; only intra-window tick/OHLC detail and hit
  counts are at risk. Deploys flush via the shutdown handler.
- Alert 90/365-day expiry boundaries can lag by one window.
- API-key auth snapshots last 15 min; admin approve/reject/disable/payment
  clear the cache in-process and expiry is checked per request, so only
  out-of-band database edits are delayed. Queued API hits, weighted credits and response bytes are added back
  when counters re-base (`pendingApiUsage`), so usage limits stay exact.
- Partner-click counters persist once per window (loss-tolerant); config
  and dedupe writes are immediate.
- Single-process assumption: snapshots are coherent because this process
  performs the mutations. A second writer instance would need the window
  refresh (≤15 min) to converge.
