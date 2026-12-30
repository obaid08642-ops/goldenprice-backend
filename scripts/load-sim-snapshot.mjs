#!/usr/bin/env node
// load-sim-snapshot.mjs — LOCAL mock proving snapshot-serving math.
// NEVER production: binds 127.0.0.1 only and refuses any non-local target.
// Model: one bundled snapshot (17,228 B gzip, all assets) pushed every
// 15s to R2/CDN; public readers poll the CDN copy (s-maxage=15, SWR), so
// origin sees only the pushes; authenticated /v1 readers each cost 1
// Worker request against the 80k/day operating budget.
import http from "node:http";
import zlib from "node:zlib";
import { snapshotPushMonthlyBytes, subscriberCapacity, choosePushInterval,
  RENDER_EGRESS_CAP_BYTES, CF_OPERATING_BUDGET } from "../ops-budget.js";

if (process.argv.some((a) => /radarprice|onrender|cloudflare\.com/.test(a))) {
  console.error("REFUSING: this simulation is local-only, never production.");
  process.exit(2);
}
const snapshot = { updated: new Date().toISOString(),
  items: Array.from({ length: 157 }, (_, i) => ({ sym: `A${i}`, price: 100 + i, chg: 0.1 })) };
const raw = Buffer.from(JSON.stringify(snapshot));
const gz = zlib.gzipSync(raw);
let originHits = 0, cdnHits = 0, cached = null, cachedAt = 0;
const server = http.createServer((req, res) => {
  const now = Date.now();
  if (!cached || now - cachedAt > 15_000) { cached = gz; cachedAt = now; originHits++; }
  cdnHits++;
  res.writeHead(200, { "content-type": "application/json", "content-encoding": "gzip",
    "cache-control": "public, s-maxage=15, stale-while-revalidate=60" });
  res.end(cached);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const READERS = 2000; // simulated public pollers in one burst window
await Promise.all(Array.from({ length: READERS }, () =>
  fetch(`http://127.0.0.1:${port}/snapshot.json`).then((r) => r.arrayBuffer())));
server.close();

const push15 = snapshotPushMonthlyBytes(15, 17_228);
const report = {
  mockSnapshotRawBytes: raw.length, mockSnapshotGzipBytes: gz.length,
  measuredLiveGzipBytes: 17_228,
  publicReadersSimulated: READERS, cdnHits, originHitsDuringBurst: originHits,
  pushEvery15sMonthlyGB: +(push15 / 1e9).toFixed(2),
  pushEvery30sMonthlyGB: +(snapshotPushMonthlyBytes(30, 17_228) / 1e9).toFixed(2),
  pushEvery60sMonthlyGB: +(snapshotPushMonthlyBytes(60, 17_228) / 1e9).toFixed(2),
  renderCapGB: RENDER_EGRESS_CAP_BYTES / 1e9,
  chosenIntervalSec: choosePushInterval({}),
  cfOperatingBudgetPerDay: CF_OPERATING_BUDGET,
  subscribersOverview5min: subscriberCapacity(288),
  subscribersOverview15min: subscriberCapacity(96),
  subscribersHourly: subscriberCapacity(24),
  verdict: originHits <= 2 && push15 < RENDER_EGRESS_CAP_BYTES * 0.7
    ? "PASS: public burst served from cache; 15s push fits free egress with headroom"
    : "FAIL: re-check cache/cadence math",
};
console.log(JSON.stringify(report, null, 2));
if (!report.verdict.startsWith("PASS")) process.exit(1);
