// Retention pruning for gateway flush idempotency claims.
//
// applyUsageFlush (gateway-sync.js) claims one gateway_usage_flushes row
// per accepted usage flush so a retried flushId can never re-apply. Rows
// were never pruned: the table grew one row per flush forever. The
// gateway retries an unacked batch every 5 minutes, so a claim only has
// to outlive the longest plausible backend outage — 30 days is orders of
// magnitude past that, and usage deltas that old are stale billing data
// anyway. Pure helper (sql injected) so it is unit-testable without a
// database; db.js pruneTicks() calls it on its existing 6-hour cadence.
// The CREATE mirrors gateway-sync's lazy DDL so pruning is safe before
// the first flush ever lands.
export const FLUSH_CLAIM_RETENTION_DAYS = 30;

export async function pruneGatewayFlushClaims(sqlFn, days = FLUSH_CLAIM_RETENTION_DAYS) {
  if (!sqlFn) return 0;
  await sqlFn`CREATE TABLE IF NOT EXISTS gateway_usage_flushes (
    flush_id TEXT PRIMARY KEY, client_id INT,
    applied_at TIMESTAMPTZ DEFAULT now())`;
  await sqlFn`CREATE INDEX IF NOT EXISTS gateway_usage_flushes_applied_at
    ON gateway_usage_flushes (applied_at)`;
  const rows = await sqlFn`DELETE FROM gateway_usage_flushes
    WHERE applied_at < now() - (${days}::int * interval '1 day')
    RETURNING flush_id`;
  return rows.length;
}
