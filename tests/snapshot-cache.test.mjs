// Shared-snapshot cache + per-plan egress accounting.
// Run: node --test tests/snapshot-cache.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { SnapshotCache, sendSnapshot, serveSnapshot } from "../snapshot-cache.js";
import { EgressGuard } from "../cadence.js";

const fakeRes = () => {
  const r = { headers: {}, statusCode: 200, body: null,
    set(h) { Object.assign(this.headers, h); return this; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = Buffer.from(JSON.stringify(o)); return this; },
    end(b) { this.body = b ?? Buffer.alloc(0); return this; } };
  return r;
};

test("identical queries build once inside TTL, rebuild after", async () => {
  let t = 1000, builds = 0;
  const c = new SnapshotCache({ now: () => t });
  const build = async () => ({ n: ++builds });
  const a = await c.get("ov|pro|all", 10000, build);
  const b = await c.get("ov|pro|all", 10000, build);
  assert.equal(builds, 1);
  assert.equal(a.hit, false); assert.equal(b.hit, true);
  assert.equal(a.entry, b.entry); // same shared buffer object
  t += 10001;
  const d = await c.get("ov|pro|all", 10000, build);
  assert.equal(builds, 2); assert.equal(d.hit, false);
});

test("different plan/scopes keys never share a body", async () => {
  const c = new SnapshotCache();
  const a = await c.get("ov|free|kind:crypto", 10000, async () => ({ items: ["BTC"] }));
  const b = await c.get("ov|pro|all", 10000, async () => ({ items: ["BTC", "GOLD"] }));
  assert.notEqual(a.entry.json.toString(), b.entry.json.toString());
});

test("concurrent identical queries share one in-flight build", async () => {
  let builds = 0;
  const c = new SnapshotCache();
  const build = async () => { builds++; await new Promise((r) => setTimeout(r, 20)); return { ok: 1 }; };
  const [a, b, d] = await Promise.all([c.get("k", 1000, build), c.get("k", 1000, build), c.get("k", 1000, build)]);
  assert.equal(builds, 1);
  assert.equal(a.entry, b.entry); assert.equal(b.entry, d.entry);
});

test("errors are never cached", async () => {
  let builds = 0;
  const c = new SnapshotCache();
  const build = async () => { if (++builds === 1) throw { status: 503, error: "rates not ready" }; return { ok: 1 }; };
  await assert.rejects(() => c.get("rates", 60000, build));
  const ok = await c.get("rates", 60000, build);
  assert.equal(builds, 2);
  assert.equal(JSON.parse(ok.entry.json).ok, 1);
});

test("ETag revalidation returns 304 with no body", async () => {
  const c = new SnapshotCache();
  const got = await c.get("price|GOLD||", 10000, async () => ({ symbol: "GOLD", price: 1 }));
  const res = fakeRes();
  sendSnapshot({ headers: { "if-none-match": got.entry.etag } }, res, got, 10);
  assert.equal(res.statusCode, 304);
  assert.equal(res.body.length, 0);
  assert.equal(res.headers["Cache-Control"], "private, max-age=10");
});

test("gzip buffer round-trips and is smaller for overview-sized bodies", async () => {
  const c = new SnapshotCache();
  const big = { items: Object.fromEntries(Array.from({ length: 157 }, (_, i) => ["SYM" + i, { price: i * 1.5, spark: [1, 2, 3, 4, 5, 6, 7, 8] }])) };
  const got = await c.get("ov", 10000, async () => big);
  assert.ok(got.entry.gz.length < got.entry.json.length / 2);
  assert.equal(zlib.gunzipSync(got.entry.gz).toString(), got.entry.json.toString());
  const res = fakeRes();
  sendSnapshot({ headers: { "accept-encoding": "gzip, deflate" } }, res, got, 10);
  assert.equal(res.headers["Content-Encoding"], "gzip");
  assert.equal(res.body, got.entry.gz);
});

test("serveSnapshot maps {status,error} and sets hit header", async () => {
  const c = new SnapshotCache();
  const res1 = fakeRes();
  await serveSnapshot(c, { headers: {} }, res1, "rates", 60000, async () => { throw { status: 503, error: "rates not ready" }; });
  assert.equal(res1.statusCode, 503);
  const res2 = fakeRes();
  await serveSnapshot(c, { headers: {} }, res2, "rates", 60000, async () => ({ updated: 1 }));
  assert.equal(res2.headers["X-Snapshot-Cache"], "miss");
  const res3 = fakeRes();
  await serveSnapshot(c, { headers: {} }, res3, "rates", 60000, async () => ({ updated: 2 }));
  assert.equal(res3.headers["X-Snapshot-Cache"], "hit");
  assert.equal(JSON.parse(res3.body).updated, 1); // shared snapshot, not rebuilt
});

test("egress guard accounts HTTP bytes per plan and persists them", () => {
  const g = new EgressGuard({ now: new Date("2026-12-10T00:00:00Z") });
  g.record(1000, "http", new Date("2026-12-10T01:00:00Z"), "pro");
  g.record(500, "http", new Date("2026-12-10T02:00:00Z"), "pro");
  g.record(200, "http", new Date("2026-12-10T03:00:00Z"), "free");
  g.record(999, "upstream", new Date("2026-12-10T04:00:00Z")); // no plan
  assert.deepEqual(g.status(new Date("2026-12-10T05:00:00Z")).byPlan, { pro: 1500, free: 200 });
  const g2 = new EgressGuard({ state: g.serialize(), now: new Date("2026-12-11T00:00:00Z") });
  assert.deepEqual(g2.status(new Date("2026-12-11T01:00:00Z")).byPlan, { pro: 1500, free: 200 });
  // Month rollover clears per-plan counters with the rest.
  g2.record(10, "http", new Date("2027-01-01T00:00:00Z"), "pro");
  assert.deepEqual(g2.status(new Date("2027-01-01T01:00:00Z")).byPlan, { pro: 10 });
});

test("sendSnapshot reports sent bytes for the bandwidth cap; 304 reports none", async () => {
  const c = new SnapshotCache();
  const big = { items: Object.fromEntries(Array.from({ length: 157 }, (_, i) => ["SYM" + i, { price: i, spark: [1, 2, 3, 4, 5, 6, 7, 8] }])) };
  const got = await c.get("ov", 10000, async () => big);
  let reported = 0;
  const req = { headers: { "accept-encoding": "gzip" }, onApiBytes(n) { reported = n; } };
  sendSnapshot(req, fakeRes(), got, 10);
  assert.equal(reported, got.entry.gz.length); // post-gzip bytes, as sent
  reported = 0;
  sendSnapshot({ headers: {}, onApiBytes(n) { reported = n; } }, fakeRes(), got, 10);
  assert.equal(reported, got.entry.json.length); // identity bytes
  reported = 0;
  const res304 = fakeRes();
  sendSnapshot({ headers: { "if-none-match": got.entry.etag }, onApiBytes(n) { reported = n; } }, res304, got, 10);
  assert.equal(res304.statusCode, 304);
  assert.equal(reported, 0);
});
