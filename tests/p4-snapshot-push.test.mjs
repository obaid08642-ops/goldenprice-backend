// Phase 4 slice A: snapshot push to R2 (mocked — no network).
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import {
  SnapshotPusher, snapshotPushConfig, buildSnapshot, chooseCadenceSec,
  egressAlert, signS3Put, verifySnapshotSignature,
} from "../snapshot-push.js";

const ENV = {
  SNAPSHOT_R2_BUCKET: "radarprice-snapshot",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  SNAPSHOT_R2_ACCOUNT_ID: "acct123",
};

function fakeOverview(n = 157, gold = 2650.5) {
  const items = { GOLD: { price: gold, unit: "usd", src: "radarprice", t: 1000, stale: false, status: "near-real-time", changePct: 0.4, spark: [1, 2], perf: { d7: 1 }, hi52: 9, provider: "x" } };
  for (let i = 1; i < n; i++) items[`SYM${i}`] = { price: i + 0.5, unit: "usd", t: 1000, stale: false, status: "delayed", perf: { d7: 2 } };
  return { updated: 123456, items };
}
const fakeRates = () => ({ base: "USD", rates: { EGP: 48.5, SAR: 3.75 }, updated: 999, source: "upstream-host" });

function mockR2(behavior = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    const status = behavior.statusFor ? behavior.statusFor(url, calls.length) : 200;
    return { ok: status >= 200 && status < 300, status, body: { cancel: async () => {} } };
  };
  return { calls, fetchImpl };
}

function makePusher(over = {}) {
  const egress = [];
  const pusher = new SnapshotPusher({
    cfg: snapshotPushConfig(ENV),
    getOverview: async () => fakeOverview(),
    getRates: fakeRates,
    egressStatus: () => ({ bytes: 1e9, projectedBytes: 2e9, capBytes: 5e9 }),
    onEgress: (b, k) => egress.push([b, k]),
    fetchImpl: mockR2().fetchImpl,
    now: () => 1_700_000_000_000,
    log: { warn() {}, error() {} },
    random: () => 0,
    ...over,
  });
  return { pusher, egress };
}

test("config: off without env, off with kill switch, on with full env", () => {
  assert.equal(snapshotPushConfig({}).configured, false);
  assert.equal(snapshotPushConfig({ ...ENV, SNAPSHOT_PUSH: "off" }).configured, false);
  assert.equal(snapshotPushConfig({ ...ENV, R2_SECRET_ACCESS_KEY: "" }).configured, false);
  const cfg = snapshotPushConfig(ENV);
  assert.equal(cfg.configured, true);
  assert.equal(cfg.endpoint, "https://acct123.r2.cloudflarestorage.com");
  assert.equal(snapshotPushConfig({ ...ENV, SNAPSHOT_R2_ACCOUNT_ID: "", CF_ACCOUNT_ID: "cf9" }).endpoint,
    "https://cf9.r2.cloudflarestorage.com");
});

test("builder: trimmed items, neutral rates source, shape contract", () => {
  const doc = buildSnapshot({ overview: fakeOverview(), rates: fakeRates(), seq: 42, now: 5000 });
  assert.equal(doc.seq, 42);
  assert.equal(doc.updated, 123456);
  assert.equal(Object.keys(doc.items).length, 157);
  assert.equal(doc.items.GOLD.price, 2650.5);
  assert.equal(doc.items.GOLD.perf, undefined);
  assert.equal(doc.items.GOLD.hi52, undefined);
  assert.equal(doc.items.GOLD.provider, undefined);
  assert.deepEqual(doc.rates, { base: "USD", rates: { EGP: 48.5, SAR: 3.75 }, updated: 999, source: "Radar Price" });
  // kinds: compact catalog map for the gateway scope catalog (slice 6)
  assert.equal(doc.kinds.GOLD, "precious");
  assert.ok(Object.keys(doc.kinds).length >= 150);
});

test("builder: refuses implausible snapshots (last-good protection)", () => {
  assert.throws(() => buildSnapshot({ overview: fakeOverview(10), seq: 1 }), /implausible/);
  assert.throws(() => buildSnapshot({ overview: fakeOverview(157, null), seq: 1 }), /GOLD/);
  assert.throws(() => buildSnapshot({ overview: null, seq: 1 }), /missing/);
  // rates not ready must not block the price snapshot
  const doc = buildSnapshot({ overview: fakeOverview(), rates: null, seq: 1 });
  assert.deepEqual(doc.rates.rates, {});
});

test("signature: verifies, tamper fails", () => {
  const doc = buildSnapshot({ overview: fakeOverview(), rates: fakeRates(), seq: 7, signingSecret: "s3cret" });
  assert.equal(verifySnapshotSignature(doc, "s3cret"), true);
  assert.equal(verifySnapshotSignature({ ...doc, items: { ...doc.items, GOLD: { price: 1 } } }, "s3cret"), false);
  assert.equal(verifySnapshotSignature(doc, "wrong"), false);
});

test("governor: 15s normal, 30s approaching, 60s past usable cap; alert at 70%", () => {
  const mid = new Date(Date.UTC(2027, 0, 15));
  assert.equal(chooseCadenceSec({ projectedBytes: 2.98e9, bytes: 1e9, now: mid }), 15);
  assert.equal(chooseCadenceSec({ projectedBytes: 4.4e9, bytes: 2e9, now: mid }), 30);
  assert.equal(chooseCadenceSec({ projectedBytes: 4.95e9, bytes: 3e9, now: mid }), 60); // > 5GB*0.98
  // burn ahead of calendar: 75% spent by day 10 -> 30s; 90% -> 60s
  const day10 = new Date(Date.UTC(2027, 0, 10));
  assert.equal(chooseCadenceSec({ projectedBytes: 1e9, bytes: 3.75e9, now: day10 }), 30);
  assert.equal(chooseCadenceSec({ projectedBytes: 1e9, bytes: 4.5e9, now: day10 }), 60);
  assert.equal(egressAlert({ bytes: 3.5e9 }), true);
  assert.equal(egressAlert({ projectedBytes: 3.5e9 }), true);
  assert.equal(egressAlert({ bytes: 3.4e9, projectedBytes: 3.4e9 }), false);
});

test("SigV4: deterministic signed PUT headers", () => {
  const cfg = snapshotPushConfig(ENV);
  const { url, headers } = signS3Put({
    cfg, key: "snapshot/123.json", body: Buffer.from("hello"),
    contentType: "application/json", contentEncoding: "gzip",
    cacheControl: "public, max-age=31536000, immutable",
    now: new Date("2027-01-01T00:00:00Z"),
  });
  assert.equal(url, "https://acct123.r2.cloudflarestorage.com/radarprice-snapshot/snapshot/123.json");
  assert.match(headers.Authorization, /^AWS4-HMAC-SHA256 Credential=test-access-key\/20270101\/auto\/s3\/aws4_request, SignedHeaders=cache-control;content-encoding;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.equal(headers["x-amz-content-sha256"].length, 64);
});

test("push: epoch object first (gzip), then tiny latest pointer; egress accounted", async () => {
  const r2 = mockR2();
  const { pusher, egress } = makePusher({ fetchImpl: r2.fetchImpl });
  const out = await pusher.pushOnce();
  assert.equal(out.pushed, true);
  assert.equal(r2.calls.length, 2);
  assert.match(r2.calls[0].url, /\/snapshot\/1700000000000\.json$/);
  assert.equal(r2.calls[0].headers["content-encoding"], "gzip");
  const doc = JSON.parse(zlib.gunzipSync(r2.calls[0].body).toString());
  assert.equal(doc.seq, 1700000000000);
  assert.equal(Object.keys(doc.items).length, 157);
  assert.match(r2.calls[1].url, /\/snapshot\/latest\.json$/);
  const pointer = JSON.parse(r2.calls[1].body.toString());
  assert.equal(pointer.key, "snapshot/1700000000000.json");
  assert.equal(pointer.seq, doc.seq);
  assert.ok(r2.calls[1].body.length < 400, "pointer stays tiny");
  // egress: both bodies + header estimates, kind snapshot-push
  assert.equal(egress.length, 2);
  assert.ok(egress.every(([, k]) => k === "snapshot-push"));
  assert.equal(egress[0][0], r2.calls[0].body.length + 512);
  const st = pusher.status();
  assert.equal(st.enabled, true);
  assert.equal(st.cadenceSec, 15);
  assert.equal(st.lastGood.seq, doc.seq);
  assert.equal(st.alert70, false);
});

test("push: unchanged content skipped inside heartbeat, pushed after", async () => {
  const r2 = mockR2();
  let now = 1_700_000_000_000;
  const { pusher } = makePusher({ fetchImpl: r2.fetchImpl, now: () => now });
  assert.equal((await pusher.pushOnce()).pushed, true);
  now += 15_000;
  const skipped = await pusher.pushOnce();
  assert.equal(skipped.skipped, "unchanged");
  assert.equal(r2.calls.length, 2);
  now += 45_000; // 60s after last success: heartbeat push
  assert.equal((await pusher.pushOnce()).pushed, true);
  assert.equal(r2.calls.length, 4);
  assert.ok(pusher.seq > 1_700_000_000_000, "seq strictly increases");
});

test("push: 5xx retried with backoff, 4xx not retried, last-good retained", async () => {
  let n = 0;
  const flaky = mockR2({ statusFor: () => (++n === 1 ? 500 : 200) });
  const { pusher } = makePusher({ fetchImpl: flaky.fetchImpl });
  // shrink backoff via random=0 already; real sleep 1s — accept it once
  assert.equal((await pusher.pushOnce()).pushed, true);
  assert.equal(flaky.calls.length, 3); // epoch 500, epoch 200, pointer 200

  const denied = mockR2({ statusFor: () => 403 });
  const { pusher: p2 } = makePusher({ fetchImpl: denied.fetchImpl });
  const out = await p2.pushOnce();
  assert.equal(out.pushed, false);
  assert.equal(denied.calls.length, 1, "403 must not retry");
  assert.equal(p2.lastGood, null);
  assert.match(p2.lastError, /403/);
});

test("push: pointer failure keeps previous last-good (no dangling latest)", async () => {
  let failPointer = false;
  const r2 = mockR2({ statusFor: (url) => (failPointer && url.endsWith("latest.json") ? 403 : 200) });
  let now = 1_700_000_000_000;
  let gold = 2650;
  const { pusher } = makePusher({
    fetchImpl: r2.fetchImpl, now: () => now,
    getOverview: async () => fakeOverview(157, gold),
  });
  assert.equal((await pusher.pushOnce()).pushed, true);
  const goodSeq = pusher.lastGood.seq;
  failPointer = true; gold = 2660; now += 15_000;
  assert.equal((await pusher.pushOnce()).pushed, false);
  assert.equal(pusher.lastGood.seq, goodSeq, "last-good unchanged");
  assert.equal(pusher.failures, 1);
});

test("push: not configured = no network, start() refuses", async () => {
  const r2 = mockR2();
  const { pusher } = makePusher({ cfg: snapshotPushConfig({}), fetchImpl: r2.fetchImpl });
  assert.equal((await pusher.pushOnce()).reason, "not-configured");
  assert.equal(pusher.start(0), false);
  assert.equal(r2.calls.length, 0);
  assert.equal(pusher.status().enabled, false);
});

test("status: alert70 + cadence reflect egress pace", async () => {
  const { pusher } = makePusher({
    egressStatus: () => ({ bytes: 3.6e9, projectedBytes: 4.95e9, capBytes: 5e9 }),
    now: () => Date.UTC(2027, 0, 15),
  });
  await pusher.pushOnce();
  const st = pusher.status();
  assert.equal(st.alert70, true);
  assert.equal(st.cadenceSec, 60);
  assert.equal(st.egressPctOfCap, 72);
});
