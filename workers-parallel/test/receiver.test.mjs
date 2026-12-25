import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateBatch, receiveBatch, buildUpsertSql, buildIdempotencySql,
  batchFingerprint, idempotencyKey, MemoryIdempotencyStore,
} from '../src/write-receiver/receiver.mjs';

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const CFG = { allowedSources: ['feed-a', 'feed-b'], now: NOW };

const goodBatch = () => ({
  batchId: 'batch-20261225-1200',
  source: 'feed-a',
  sentAt: NOW,
  ticks: [
    { assetId: 'GOLD', ts: NOW, price: 2650.5 },
    { assetId: 'USD', ts: NOW, price: 1 },
  ],
});

test('valid batch is accepted, normalized and sorted', () => {
  const input = goodBatch();
  input.ticks.reverse();
  const res = validateBatch(input, CFG);
  assert.equal(res.ok, true);
  assert.deepEqual(res.batch.ticks.map((t) => t.assetId), ['GOLD', 'USD']);
});

test('unknown source / unknown origin / missing allowlist fail closed', () => {
  const bad = { ...goodBatch(), source: 'evil-feed' };
  const res = validateBatch(bad, CFG);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'unknown_source'));

  const originRes = validateBatch(goodBatch(), {
    ...CFG, allowedOrigins: ['https://radarprice.org'], origin: 'https://evil.example',
  });
  assert.ok(originRes.errors.some((e) => e.code === 'unknown_origin'));

  const noCfg = validateBatch(goodBatch(), { now: NOW });
  assert.equal(noCfg.ok, false);
  assert.equal(noCfg.errors[0].code, 'not_configured');
});

test('future and stale ticks are rejected', () => {
  const future = goodBatch();
  future.ticks[0].ts = NOW + 10 * 60_000;
  assert.ok(validateBatch(future, CFG).errors.some((e) => e.code === 'future_ts'));

  const stale = goodBatch();
  stale.ticks[0].ts = NOW - 60 * 60_000;
  assert.ok(validateBatch(stale, CFG).errors.some((e) => e.code === 'stale_ts'));
  // Backfill mode: maxAgeMs null disables staleness, future still rejected.
  assert.equal(validateBatch(stale, { ...CFG, maxAgeMs: null }).ok, true);
});

test('poisoned payloads are rejected: types, extras, pollution, ranges', () => {
  const cases = [
    (b) => { b.ticks[0].price = '2650.5'; }, // string price
    (b) => { b.ticks[0].price = Number.NaN; },
    (b) => { b.ticks[0].price = Infinity; },
    (b) => { b.ticks[0].price = 0; },
    (b) => { b.ticks[0].price = -5; },
    (b) => { b.ticks[0].price = 1e12; }, // absurd magnitude
    (b) => { b.ticks[0].assetId = 'gold; DROP TABLE'; },
    (b) => { b.ticks[0].extra = true; },
    (b) => { b.admin = true; },
    (b) => { b.ticks = []; },
    (b) => { b.batchId = 'x'; },
    (b) => { b.ticks[0].currency = 'usd'; },
  ];
  for (const mutate of cases) {
    const b = goodBatch();
    mutate(b);
    assert.equal(validateBatch(b, CFG).ok, false, JSON.stringify(b));
  }
  const polluted = JSON.parse('{"batchId":"batch-12345678","source":"feed-a","sentAt":'
    + NOW + ',"ticks":[{"assetId":"GOLD","ts":' + NOW + ',"price":1}],"__proto__":{"x":1}}');
  assert.equal(validateBatch(polluted, CFG).ok, false);
  assert.equal({}.x, undefined);
  assert.equal(validateBatch(null, CFG).ok, false);
  assert.equal(validateBatch('batch', CFG).ok, false);
});

test('exact duplicates collapse; conflicting duplicates reject the batch', () => {
  const dup = goodBatch();
  dup.ticks.push({ assetId: 'GOLD', ts: NOW, price: 2650.5 });
  const res = validateBatch(dup, CFG);
  assert.equal(res.ok, true);
  assert.equal(res.batch.ticks.length, 2);

  const conflict = goodBatch();
  conflict.ticks.push({ assetId: 'GOLD', ts: NOW, price: 9999 });
  const bad = validateBatch(conflict, CFG);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.code === 'conflicting_duplicate'));
});

test('oversized batch is rejected whole, not truncated', () => {
  const big = goodBatch();
  big.ticks = Array.from({ length: 1001 }, (_, i) => ({ assetId: `A${i}`, ts: NOW, price: 1 }));
  const res = validateBatch(big, CFG);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'too_many_ticks'));
});

test('upsert SQL is fully parameterized, chunked and replay-safe', () => {
  const { batch } = validateBatch(goodBatch(), CFG);
  const [stmt] = buildUpsertSql(batch, { chunkRows: 500 });
  assert.match(stmt.sql, /\("symbol", "src", "ts", "price"\)/); assert.doesNotMatch(stmt.sql, /currency|volume/);
  assert.match(stmt.sql, /\("symbol", "src", "ts", "price"\)/); assert.doesNotMatch(stmt.sql, /currency|volume/);
  assert.match(stmt.sql, /IS DISTINCT FROM/);
  assert.deepEqual(stmt.params, ['GOLD', 'feed-a', new Date(NOW).toISOString(), 2650.5,
    'USD', 'feed-a', new Date(NOW).toISOString(), 1]);
  assert.ok(!stmt.sql.includes('GOLD')); // no payload interpolation

  const chunked = buildUpsertSql(batch, { chunkRows: 1 });
  assert.equal(chunked.length, 2);
  assert.throws(() => buildUpsertSql(batch, { table: 'x"; DROP TABLE y; --' }), TypeError);
});

test('currency/volume stay out of SQL (real price_ticks has no such columns)', () => {
  const input = goodBatch();
  input.ticks[0].currency = 'USD';
  input.ticks[0].volume = 12;
  const { batch } = validateBatch(input, CFG);
  const [stmt] = buildUpsertSql(batch);
  assert.match(stmt.sql, /\("symbol", "src", "ts", "price"\)/); assert.doesNotMatch(stmt.sql, /currency|volume/);
  assert.equal(stmt.params.length, 8); // 2 ticks x 4 real columns
  assert.deepEqual(stmt.params.slice(4, 6), ['USD', 'feed-a']);
});

test('idempotency: duplicate replay vs conflicting batchId reuse', () => {
  const store = new MemoryIdempotencyStore({ now: () => NOW });
  const first = receiveBatch(goodBatch(), CFG, { store });
  assert.equal(first.status, 'accepted');
  assert.equal(first.idempotencyKey, 'feed-a:batch-20261225-1200');
  assert.equal(first.statements.length, 1);
  assert.match(first.idempotencyStatement.sql, /ON CONFLICT \("idempotency_key"\) DO NOTHING RETURNING/);

  const replay = receiveBatch(goodBatch(), CFG, { store });
  assert.equal(replay.status, 'duplicate');
  assert.equal(replay.fingerprint, first.fingerprint);

  const tampered = goodBatch();
  tampered.ticks[0].price = 1;
  const conflict = receiveBatch(tampered, CFG, { store });
  assert.equal(conflict.status, 'conflict');
  assert.notEqual(conflict.fingerprint, first.fingerprint);
});

test('fingerprint is order-insensitive; key is source-scoped', () => {
  const a = validateBatch(goodBatch(), CFG).batch;
  const reversed = goodBatch();
  reversed.ticks.reverse();
  const b = validateBatch(reversed, CFG).batch;
  assert.equal(batchFingerprint(a), batchFingerprint(b));
  assert.equal(idempotencyKey(a), 'feed-a:batch-20261225-1200');
  const stmt = buildIdempotencySql(a, { receivedAt: NOW });
  assert.deepEqual(stmt.params.slice(0, 3), ['feed-a:batch-20261225-1200', 'feed-a', 'batch-20261225-1200']);
});

test('rejected batches produce no SQL', () => {
  const res = receiveBatch({ ...goodBatch(), source: 'nope' }, CFG, { store: new MemoryIdempotencyStore() });
  assert.equal(res.status, 'rejected');
  assert.equal(res.statements, undefined);
});
