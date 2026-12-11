# Neon egress emergency — 2026-12-12

Owner email: free-plan public network transfer 5 GB/project/month at 100%.
Public transfer = data Neon sends to Render (DB read results), metered per
project. Until the month resets or the plan upgrades, DB reads may error;
the site keeps serving live prices from memory + static pages, and cadence
caches serve stale snapshots on DB error.

## Drivers found
1. Video MP4 (~1.7 MB BYTEA in Neon) was re-pulled from the DB on every
   origin fill and every Range request. Now cached in process memory per
   sha; one DB pull per process per episode.
2. Overview stats (8 queries, whole catalog) refreshed every 15 min —
   inputs are daily closes. Saver: 6 h.
3. History/chart per symbol+days refreshed every 15 min, days up to 36500.
   Saver: 6 h, days clamped to 3650 and bucketed to 30/90/365/1825/3650.
4. Alert/digest snapshots every 15 min. Saver: 1 h (mutations still
   invalidate immediately; evaluation still runs on memory).
5. Nonessential writes paused while saving: page_hits analytics, prune
   sweep, backfill run log. Core writes kept: price ticks/daily OHLC,
   API usage (billing/limits), alerts, kv, video publish.

Note: most of December's 5 GB was burned before the 2026-12-11 cadence
redesign (overview queries every 60 s). Current touch rate ~103/hour.

## Switch
Saver is ON by default (`DB_EGRESS_SAVER` unset or `1`). After upgrading
Neon or at month reset, set `DB_EGRESS_SAVER=0` on Render and redeploy to
restore normal cadence. `/api/health` → `db.egressSaver` shows the state.

## Upgrade math (Neon docs, checked 2026-12-12)
Launch: no base fee/minimum; compute $0.106/CU-hour, storage $0.35/GB-month,
500 GB public transfer per project included, then $0.09/GB. At current
usage (~65 CU-h/month modelled, ~0.15 GB storage) ≈ $7/month, and transfer
stops being a constraint (5 GB → 500 GB).
