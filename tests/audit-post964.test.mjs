// Post-964 deep audit: flush drain race, telegram replay, FCM token
// stampede/expiry/url/badge, webhook IPv6 forms, snapshot status month
// rollover + NaN cadence, observability telemetry/body disposal,
// admin-audit key caps, Svix timestamp/multi-recipient, write-transport
// body timeout. Each test failed against the pre-fix code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { WindowFlusher } from "../db-cadence.js";
import { createUpdateDeduper } from "../telegram.js";
import { fcmAccessToken, radarPushUrl, buildFcmMessage } from "../fcm-push.js";
import { isPrivateIp } from "../webhook-alerts.js";
import { SnapshotPusher, chooseCadenceSec, snapshotPushConfig } from "../snapshot-push.js";
import { aggregateAdTelemetry, createErrorTracker, createAlerter } from "../observability.js";
import { redactBodyKeys } from "../admin-audit.js";
import { verifySvix, suppressionsFromEvent } from "../email-suppression.js";
import { createHttpTransport } from "../workers-parallel/src/write-transport.js";
import crypto from "node:crypto";

test("flushNow drains items queued while a flush was in flight (force/shutdown)", async () => {
  const f = new WindowFlusher({ windowMs: 60000 });
  const queue = ["a"];
  let release;
  const gate = new Promise((r) => { release = r; });
  let first = true;
  const flushed = [];
  f.register("q", {
    size: () => queue.length,
    oldestAt: () => 0,
    flush: async () => {
      const batch = queue.splice(0);
      if (first) { first = false; await gate; }
      flushed.push(...batch);
      return batch.length;
    },
  });
  const p1 = f.flushNow("window");
  queue.push("b"); // queued after batch a left the queue, flush in flight
  const p2 = f.flushNow("force"); // must not resolve until b is flushed too
  release();
  await Promise.all([p1, p2]);
  assert.deepEqual(flushed, ["a", "b"]);
  assert.equal(queue.length, 0);
});

test("flushNow does not tight-retry a queue whose flush keeps failing", async () => {
  const f = new WindowFlusher({ windowMs: 60000 });
  let calls = 0;
  f.register("q", {
    size: () => 1,
    oldestAt: () => 0,
    flush: async () => { calls++; throw new Error("db down"); },
  });
  await f.flushNow("force");
  assert.equal(calls, 1);
});

test("telegram update deduper: replayed update_id dropped, bounded, junk ids pass", () => {
  const d = createUpdateDeduper(3);
  assert.equal(d.seen(100), false);
  assert.equal(d.seen(100), true); // Telegram at-least-once replay
  assert.equal(d.seen(101), false);
  assert.equal(d.seen(undefined), false);
  assert.equal(d.seen("x"), false);
  d.seen(102); d.seen(103); // evicts oldest (100)
  assert.equal(d.seen(100), false);
  assert.ok(d.size() <= 3);
});

const SA = { projectId: "p1", clientEmail: "a@p1.iam.gserviceaccount.com", privateKey: null };
function saWithKey() {
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { ...SA, privateKey: privateKey.export({ type: "pkcs8", format: "pem" }) };
}

test("FCM token exchange is single-flight under concurrent sends", async () => {
  const sa = saWithKey();
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true, json: async () => ({ access_token: "tok", expires_in: 3600 }) };
  };
  const out = await Promise.all(Array.from({ length: 8 }, () => fcmAccessToken(sa, fetchImpl)));
  assert.equal(calls, 1);
  assert.ok(out.every((t) => t === "tok"));
});

test("FCM token cache expiry is clamped to a sane TTL", async () => {
  const sa = { ...saWithKey(), clientEmail: "b@p1.iam.gserviceaccount.com" };
  let calls = 0;
  const fetchImpl = async () => ({ ok: true, json: async () => ({ access_token: `tok${++calls}`, expires_in: 1e12 }) });
  const t0 = Date.now();
  await fcmAccessToken(sa, fetchImpl, t0);
  // 2h later the real Google token (1h) is dead; cache must not pin it.
  const again = await fcmAccessToken(sa, fetchImpl, t0 + 2 * 3600e3);
  assert.equal(calls, 2);
  assert.equal(again, "tok2");
});

test("radarPushUrl rejects credentials and non-default ports", () => {
  assert.equal(radarPushUrl("https://user:pass@radarprice.org/en/"), null);
  assert.equal(radarPushUrl("https://radarprice.org:8443/en/"), null);
  assert.equal(radarPushUrl("https://radarprice.org/en/"), "https://radarprice.org/en/");
  assert.equal(radarPushUrl("https://world.radarprice.org:443/en/"), "https://world.radarprice.org/en/");
});

test("buildFcmMessage: badge null/absent sets no badge, badge 0 clears", () => {
  const base = { token: "t".repeat(30), title: "T", body: "B", url: "https://radarprice.org/en/" };
  assert.equal(buildFcmMessage({ ...base, badge: null }).message.apns.payload.aps.badge, undefined);
  assert.equal(buildFcmMessage(base).message.apns.payload.aps.badge, undefined);
  assert.equal(buildFcmMessage({ ...base, badge: 0 }).message.apns.payload.aps.badge, 0);
});

test("isPrivateIp catches expanded IPv6 mapped/NAT64/6to4 private forms", () => {
  assert.equal(isPrivateIp("0:0:0:0:0:ffff:10.0.0.1"), true);
  assert.equal(isPrivateIp("0:0:0:0:0:ffff:a00:1"), true);
  assert.equal(isPrivateIp("64:ff9b:0:0:0:0:a00:1"), true);
  assert.equal(isPrivateIp("2002:a00:1::"), true); // 6to4 embedding 10.0.0.1
  assert.equal(isPrivateIp("2002:808:808::"), false); // 6to4 embedding 8.8.8.8
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);
});

test("snapshot cadence fails safe (slow) on NaN egress figures", () => {
  assert.equal(chooseCadenceSec({ projectedBytes: NaN, bytes: NaN }), 60);
  assert.equal(chooseCadenceSec({ projectedBytes: 0, bytes: 0 }), 15);
});

test("snapshot status avg push bytes resets with the month", async () => {
  const cfg = snapshotPushConfig({
    SNAPSHOT_R2_BUCKET: "b", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s",
    SNAPSHOT_R2_ACCOUNT_ID: "acct",
  });
  let nowMs = Date.UTC(2027, 0, 31, 23, 59);
  const items = { GOLD: { price: 2000 } };
  for (let i = 0; i < 120; i++) items[`S${i}`] = { price: 1 };
  const pusher = new SnapshotPusher({
    cfg,
    getOverview: async () => ({ items, updated: nowMs }),
    getRates: async () => ({ base: "USD", rates: { EUR: 0.9 }, updated: nowMs }),
    fetchImpl: async () => ({ ok: true, status: 200, body: null }),
    now: () => nowMs,
    log: { warn() {}, error() {} },
  });
  await pusher.pushOnce();
  const janAvg = pusher.status().avgPushBytes;
  assert.ok(janAvg > 0);
  nowMs = Date.UTC(2027, 1, 1, 0, 1); // February: bytesMonth resets on account()
  items.GOLD = { price: 2001 };
  await pusher.pushOnce();
  // Avg must reflect February pushes only, not January bytes / all pushes.
  assert.equal(pusher.status().avgPushBytes, Math.round(pusher.bytesMonth / 1));
});

test("aggregateAdTelemetry only counts known events, never corrupts rows", () => {
  const rows = aggregateAdTelemetry([
    { net: "n", slot: "s", page: "p", ev: "assigned" },
    { net: "n", slot: "s", page: "p", ev: "network" },
    { net: "n", slot: "s", page: "p", ev: "__proto__" },
    { net: "n", slot: "s", page: "p", ev: "constructor" },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].network, "n");
  assert.equal(rows[0].assigned, 1);
});

test("error tracker and alerter dispose response bodies", async () => {
  let cancelled = 0;
  const fetchImpl = async () => ({
    ok: true, status: 200,
    body: { cancel: async () => { cancelled++; } },
  });
  const tracker = createErrorTracker({ env: { ERROR_WEBHOOK_URL: "https://hooks.example/x" }, fetchImpl });
  await tracker.capture(new Error("boom"));
  const alerter = createAlerter({ env: { OPS_ALERT_WEBHOOK_URL: "https://hooks.example/a" }, fetchImpl });
  await alerter.alert("k", "text");
  assert.equal(cancelled, 2);
});

test("admin audit body keys are length-capped", () => {
  const keys = redactBodyKeys({ ["x".repeat(100000)]: 1, symbol: "GOLD" });
  assert.ok(keys.every((k) => k.length <= 64));
});

test("Svix verify rejects non-numeric timestamp and non-v1 versions", () => {
  const secret = "whsec_" + Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
  const body = JSON.stringify({ type: "email.bounced" });
  const ts = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const sigFor = (t) => crypto.createHmac("sha256", key).update(`msg_1.${t}.${body}`).digest("base64");
  assert.equal(verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,${sigFor(ts)}` }, body), true);
  assert.equal(verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": "not-a-time", "svix-signature": `v1,${sigFor("not-a-time")}` }, body), false);
  assert.equal(verifySvix(secret, { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v0,${sigFor(ts)}` }, body), false);
});

test("suppression covers every recipient of a bounce/complaint", () => {
  const out = suppressionsFromEvent({
    type: "email.bounced",
    data: { to: ["a@example.com", "B@example.com", "junk"], bounce: { type: "Permanent" } },
  });
  assert.deepEqual(out.map((s) => s.email), ["a@example.com", "b@example.com"]);
  assert.ok(out.every((s) => s.reason === "bounce"));
});

test("write transport timeout covers the response body read", async () => {
  const transport = createHttpTransport({
    url: "https://write.example/batch", token: "t", timeoutMs: 30,
    fetchFn: async () => ({ status: 200, headers: new Headers(), json: () => new Promise(() => {}) }),
  });
  await assert.rejects(
    () => transport.send({ batchKey: "k", rows: [] }),
    (e) => /timeout/.test(e.message),
  );
});
