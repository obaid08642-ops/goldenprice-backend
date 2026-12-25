import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RETENTION_POLICY, bucketStart, retentionCutoffs, isExpired,
  aggregateOHLC, rollupPlan, buildRollupSql, planSafeDeletion, estimateStorage,
} from '../src/retention/retention.mjs';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 25, 12, 0, 0); // aligned to day/hour/5m

test('policy matches spec: 1m/7d, 5m/30d, 1h/1y, 1d/permanent', () => {
  assert.deepEqual(
    RETENTION_POLICY.map((p) => [p.resolution, p.retainMs]),
    [['1m', 7 * DAY], ['5m', 30 * DAY], ['1h', 365 * DAY], ['1d', null]],
  );
});

test('bucketStart floors to bucket boundary', () => {
  assert.equal(bucketStart(NOW + 59_999, 60_000), NOW);
  assert.equal(bucketStart(NOW + 4 * 60_000, 5 * 60_000), NOW);
  assert.throws(() => bucketStart(Number.NaN, 60_000), TypeError);
});

test('cutoffs: aligned to coarser bucket, daily permanent', () => {
  const oddNow = NOW + 3 * 60_000 + 17_000; // inside a 5m bucket
  const cutoffs = Object.fromEntries(retentionCutoffs(oddNow).map((c) => [c.resolution, c]));
  // 1m cutoff aligned down to 5m boundary so no partial 5m bucket is deleted.
  assert.equal(cutoffs['1m'].cutoff % (5 * 60_000), 0);
  assert.ok(cutoffs['1m'].cutoff <= oddNow - 7 * DAY);
  assert.ok(cutoffs['1m'].cutoff > oddNow - 7 * DAY - 5 * 60_000);
  assert.equal(cutoffs['5m'].cutoff % 3_600_000, 0);
  assert.equal(cutoffs['1h'].cutoff % DAY, 0);
  assert.equal(cutoffs['1d'].cutoff, null);
  assert.equal(cutoffs['1d'].permanent, true);
});

test('isExpired respects retention per resolution', () => {
  assert.equal(isExpired(NOW - 8 * DAY, '1m', NOW), true);
  assert.equal(isExpired(NOW - 6 * DAY, '1m', NOW), false);
  assert.equal(isExpired(NOW - 8 * DAY, '5m', NOW), false);
  assert.equal(isExpired(NOW - 400 * DAY, '1h', NOW), true);
  assert.equal(isExpired(NOW - 10 * 365 * DAY, '1d', NOW), false);
});

test('aggregateOHLC: open/high/low/close/count per series per bucket', () => {
  const ticks = [
    { assetId: 'GOLD', source: 'feed-a', ts: NOW + 120_000, price: 105 },
    { assetId: 'GOLD', source: 'feed-a', ts: NOW, price: 100 },
    { assetId: 'GOLD', source: 'feed-a', ts: NOW + 60_000, price: 90, volume: 2 },
    { assetId: 'GOLD', source: 'feed-a', ts: NOW + 300_000, price: 110 }, // next 5m bucket
    { assetId: 'SILVER', source: 'feed-a', ts: NOW, price: 50 },
  ];
  const out = aggregateOHLC(ticks, 5 * 60_000);
  assert.equal(out.length, 3);
  const gold = out.find((b) => b.assetId === 'GOLD' && b.bucketStart === NOW);
  assert.deepEqual(
    [gold.open, gold.high, gold.low, gold.close, gold.count, gold.volume],
    [100, 105, 90, 105, 3, 2],
  );
  assert.equal(out.find((b) => b.assetId === 'SILVER').close, 50);
});

test('aggregateOHLC rejects poisoned ticks instead of dropping them', () => {
  assert.throws(() => aggregateOHLC([{ ts: NOW, price: Number.NaN }], 60_000), TypeError);
  assert.throws(() => aggregateOHLC([{ ts: NOW, price: -1 }], 60_000), TypeError);
  assert.throws(() => aggregateOHLC([{ ts: 'now', price: 1 }], 60_000), TypeError);
});

test('rollupPlan: only complete buckets, small recompute window by default', () => {
  const plan = rollupPlan(NOW + 90_000); // 1.5 min into current 5m bucket
  assert.deepEqual(plan.map((s) => `${s.from}->${s.to}`), ['1m->5m', '5m->1h', '1h->1d']);
  const first = plan[0];
  assert.equal(first.windowEndExclusive, NOW); // current partial bucket excluded
  assert.equal(first.windowStart, NOW - 3 * 5 * 60_000);
  const full = rollupPlan(NOW, { fullRetainedWindow: true });
  assert.equal(full[0].windowStart, NOW - 7 * DAY);
});

test('buildRollupSql: parameterized window, whitelisted interval, upsert', () => {
  const [step] = rollupPlan(NOW);
  const { sql, params } = buildRollupSql(step);
  assert.match(sql, /INSERT INTO "price_ohlc_5m"/);
  assert.match(sql, /date_bin\('5 minutes'/);
  assert.match(sql, /ON CONFLICT \("asset_id", "source", "bucket_start"\) DO UPDATE/);
  assert.equal(params.length, 2);
  assert.equal(params[1], new Date(NOW).toISOString());
  // Identifier injection is refused, never interpolated.
  assert.throws(() => buildRollupSql({ ...step, toTable: 'x"; DROP TABLE y; --' }), TypeError);
});

test('planSafeDeletion: bounded batches, never the permanent table', () => {
  const plan = planSafeDeletion(NOW, { batchSize: 5_000, maxBatchesPerRun: 20 });
  assert.deepEqual(plan.map((p) => p.resolution), ['1m', '5m', '1h']);
  for (const p of plan) {
    assert.match(p.sql, /DELETE FROM "[a-z0-9_]+" WHERE "ctid" IN \(SELECT "ctid"/);
    assert.match(p.sql, /LIMIT \$2\)$/);
    assert.deepEqual(p.params, [p.cutoffIso, 5_000]);
    assert.equal(p.maxRowsPerRun, 100_000);
  }
  // Absurd batch sizes are clamped, not honoured.
  assert.equal(planSafeDeletion(NOW, { batchSize: 10_000_000 })[0].batchSize, 50_000);
  assert.equal(planSafeDeletion(NOW, { batchSize: 1 })[0].batchSize, 100);
});

test('estimateStorage: reproduces ~678MB/month raw and caps steady state', () => {
  const est = estimateStorage(); // 157 assets, 1 source, 100 B/row
  assert.equal(est.ingest.batchesPerMonth, 43_200);
  assert.equal(est.ingest.rowsWrittenPerMonth, 157 * 43_200);
  assert.ok(Math.abs(est.ingest.rawMBPerMonth - 678.24) < 0.01, `raw ${est.ingest.rawMBPerMonth}MB`);
  // Batched: 43.2k ops/month fits Prisma Free 200k; per-row would not.
  assert.equal(est.ingest.batchedWithinOpsLimit, true);
  assert.equal(est.ingest.perRowWithinOpsLimit, false);
  // Raw-forever would fill 2GB in ~3 months; downsampled steady state fits.
  assert.ok(est.ingest.monthsToFillQuotaIfRawKeptForever < 3);
  assert.equal(est.withinQuota, true);
  assert.ok(est.totalMB < 500, `steady state ${est.totalMB}MB`);
  const rows = Object.fromEntries(est.perResolution.map((r) => [r.resolution, r.retainedRowsPerSeries]));
  assert.deepEqual(rows, { '1m': 10_080, '5m': 8_640, '1h': 8_760, '1d': 3_650 });
});
