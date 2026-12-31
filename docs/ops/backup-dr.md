# Backup & disaster recovery (Phase 6)

## Backup
`DATABASE_URL=… BACKUP_DIR=./backups BACKUP_KEEP=14 node scripts/backup.mjs`
- `pg_dump` custom format + `.json` manifest (bytes + sha256), retention
  pruning, connection string never printed. Exit 2 = misconfigured.
- **A backup on the same host is not a backup**: upload each dump +
  manifest off-host immediately (R2 bucket `radarprice-backups`, private,
  lifecycle 30–90 days). Render free disk is ephemeral — run the backup
  from a machine/cron that uploads, not from the web service alone.
- Cadence: daily minimum; price history is the irreplaceable asset
  (keys/alerts/hits matter too). Neon point-in-time restore, if enabled
  on the plan, complements but does not replace an owned dump.

## Restore drill (monthly, local/throwaway only)
1. Download latest dump + manifest.
2. `node scripts/restore-drill.mjs backups/<file>.dump` — verifies hash
   and that `pg_restore --list` parses it, counts TABLE DATA entries.
3. Real restore into a throwaway DB:
   `RESTORE_DATABASE_URL=<throwaway> node scripts/restore-drill.mjs <file> --restore --confirm`
   (refuses if target equals `DATABASE_URL`).
4. Boot the app against the drill DB, check `/api/health`, row counts
   (prices history, api_keys, alerts), then drop the drill DB.
5. Record date + dump name + result here / in ops log. A drill that has
   never run is a hope, not a plan.

## Disaster order
1. DB lost/corrupt → restore latest verified dump to a new Neon project,
   point `DATABASE_URL` at it, restart; prices recollect live, history
   resumes from dump time (gap is honest, never backfilled with fakes).
2. Render service lost → redeploy from GitHub main + env vars (keep the
   env list in `docs/env.md` current); snapshot/CDN keeps serving stale
   with honest age meanwhile.
3. Cloudflare lost → unset snapshot URLs; origin serves directly.

## Owner steps
- Create private R2 backup bucket + scoped token; schedule daily backup
  + upload; set a calendar reminder for the monthly drill.
- Confirm Neon PITR/backup settings on the current plan and note the
  retention window here once known.

## Automated cycle (Phase 10)
`node scripts/backup-cycle.mjs` = backup + verify drill + report
(`last-cycle.json`) + webhook alert on failure. Schedule daily on the
same host/cron that uploads off-host; exit 1 = page the owner. The
monthly manual drill (real restore into a throwaway DB) still applies.
