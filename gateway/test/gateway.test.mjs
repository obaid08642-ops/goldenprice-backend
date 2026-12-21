// Runnable with plain Node >= 20:  npm test   (no wrangler/miniflare needed;
// KV, Cache API, Durable Object storage and origin fetch are faked here).
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import worker, { KeyLimiter, syncKeys } from "../src/worker.js";
import { keyIdFor, inScope, recordUsable } from "../src/auth.js";
import { emptyState, seed, check, drainPending, requeuePending } from "../src/ratelimit.js";
import { overviewFor, priceFor } from "../src/snapshot.js";
import { diffKeys } from "../src/sync.js";
import { keyIdFor as backendKeyId, verifyInternal } from "../backend/gateway-sync.js";

const SECRET = "test-secret";
const KEY = "gp_" + "a".repeat(36);
const SNAP = {
  updated: "2026-12-11T00:00:00Z",
  items: { GOLD: { price: 2600 }, BTC: { price: 90000 } },
  rates: { updated: "2026-12-11T00:00:00Z", rates: { EGP: 50 } },
  catalog: [
    { sym: "GOLD", name: "Gold", kind: "precious" },
    { sym: "BTC", name: "Bitcoin", kind: "crypto" },
  ],
};
const REC = {
  clientId: 7, plan: "starter", planName: "Starter", scopes: ["kind:precious"],
  status: "approved", expiresAt: null, freshnessSec: 60,
  limits: { perMin: 30, daily: 500, monthly: 15000 }, costs: null,
  baseDay: 0, baseDayDate: new Date().toISOString().slice(0, 10),
  baseMonth: 0, baseMonthYm: new Date().toISOString().slice(0, 7),
};

function fakeEnv(rec = REC) {
  const kv = new Map();
  const doStore = new Map();
  const env = {
    GATEWAY_SECRET: SECRET, ORIGIN_URL: "https://origin.test", SNAPSHOT_TTL_SEC: "60",
    KEYS: {
      get: async (k, type) => { const v = kv.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v),
      delete: async (k) => kv.delete(k),
    },
    LIMITER: {
      idFromName: (n) => n,
      get: () => { const lim = new KeyLimiter({
        storage: {
          get: async (k) => doStore.get(k), put: async (k, v) => doStore.set(k, v),
          setAlarm: async () => {},
        },
      }, env); return { fetch: (u, o) => lim.fetch(new Request(u, o)) }; },
    },
    _kv: kv,
  };
  return (async () => { env._kv.set(`key:${await keyIdFor(SECRET, KEY)}`, JSON.stringify(rec)); return env; })();
}

function stubOrigin(t, handler) {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => handler(String(url), opts);
  t.after(() => { globalThis.fetch = orig; });
}
const snapshotOrigin = (url) => {
  if (url.endsWith("/internal/gateway/snapshot")) return Response.json(SNAP);
  throw new Error("unexpected origin call " + url);
};
const req = (path, headers = {}) =>
  new Request(`https://api.radarprice.org${path}`, { headers: { "x-api-key": KEY, ...headers } });

test("key id derivation matches backend (node) and worker (webcrypto)", async () => {
  assert.equal(await keyIdFor(SECRET, KEY), backendKeyId(SECRET, KEY));
});

test("scope + record usability", () => {
  assert.ok(inScope(["kind:precious"], { sym: "GOLD", kind: "precious" }));
  assert.ok(!inScope(["kind:precious"], { sym: "BTC", kind: "crypto" }));
  assert.ok(recordUsable(REC, Date.now()));
  assert.ok(!recordUsable({ ...REC, status: "disabled" }, Date.now()));
  assert.ok(!recordUsable({ ...REC, expiresAt: "2020-01-01" }, Date.now()));
});

test("ratelimit: minute/day/month caps, costs, rollover, seeding", () => {
  const now = Date.parse("2026-12-11T10:00:00Z");
  const st = seed(emptyState(), { baseDay: 498, baseDayDate: "2026-12-11", baseMonth: 498, baseMonthYm: "2026-12" }, now);
  const limits = { perMin: 2, daily: 500, monthly: 15000 };
  assert.ok(check(st, { limits, nowMs: now }).ok);
  assert.ok(check(st, { limits, nowMs: now }).ok);
  assert.equal(check(st, { limits, nowMs: now }).reason, "minute");
  assert.equal(check(st, { limits, nowMs: now + 61000 }).reason, "day"); // 498+2 = cap
  const st2 = emptyState();
  assert.ok(check(st2, { cost: 5, limits: { perMin: 10, daily: 5, monthly: null }, nowMs: now }).ok);
  assert.equal(check(st2, { cost: 1, limits: { perMin: 10, daily: 5, monthly: null }, nowMs: now + 61000 }).reason, "day");
  const next = check(st2, { limits: { perMin: 10, daily: 5, monthly: null }, nowMs: now + 86400000 });
  assert.ok(next.ok && next.usedDay === 1);
  const deltas = drainPending(st2);
  requeuePending(st2, deltas);
  assert.deepEqual(drainPending(st2), deltas);
});

test("snapshot shaping filters by scope", () => {
  const snap = { ...SNAP, catalogBySym: Object.fromEntries(SNAP.catalog.map((c) => [c.sym, c])) };
  assert.deepEqual(Object.keys(overviewFor(snap, REC).items), ["GOLD"]);
  assert.equal(priceFor(snap, "NOPE").status, 404);
  assert.equal(priceFor(snap, "GOLD").body.price, 2600);
});

test("sync diff: only changed puts, revoked deletes", async () => {
  const a = { id: "a", plan: "free" }, b = { id: "b", plan: "pro" };
  const first = await diffKeys({}, [a, b]);
  assert.equal(first.puts.length, 2);
  const second = await diffKeys(first.nextManifest, [a, { id: "b", plan: "business" }]);
  assert.deepEqual(second.puts.map((p) => p.id), ["b"]);
  const third = await diffKeys(second.nextManifest, [a]);
  assert.deepEqual(third.deletes, ["b"]);
});

test("backend internal signature verify: ok, tampered, stale", () => {
  const ts = "1700000000";
  const bodyHash = crypto.createHash("sha256").update("").digest("hex");
  const sig = crypto.createHmac("sha256", SECRET).update(`${ts}.GET./internal/gateway/keys.${bodyHash}`).digest("hex");
  assert.ok(verifyInternal(SECRET, { ts, sig, method: "GET", path: "/internal/gateway/keys" }, 1700000000));
  assert.ok(!verifyInternal(SECRET, { ts, sig, method: "GET", path: "/internal/gateway/snapshot" }, 1700000000));
  assert.ok(!verifyInternal(SECRET, { ts, sig, method: "GET", path: "/internal/gateway/keys" }, 1700001000));
});

test("worker: auth required, scoped overview, etag 304, usage", async (t) => {
  stubOrigin(t, snapshotOrigin);
  const env = await fakeEnv();
  assert.equal((await worker.fetch(new Request("https://api.radarprice.org/v1/overview"), env)).status, 401);
  assert.equal((await worker.fetch(req("/v1/overview", { "x-api-key": "gp_" + "b".repeat(36) }), env)).status, 401);
  const r = await worker.fetch(req("/v1/overview"), env);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(Object.keys(body.items), ["GOLD"]); // BTC out of scope
  assert.equal(r.headers.get("x-plan"), "Starter");
  const r304 = await worker.fetch(req("/v1/overview", { "if-none-match": r.headers.get("etag") }), env);
  assert.equal(r304.status, 304);
  assert.equal((await worker.fetch(req("/v1/price/BTC"), env)).status, 403);
  assert.equal((await worker.fetch(req("/v1/price/GOLD"), env)).status, 200);
  const usage = await (await worker.fetch(req("/v1/usage"), env)).json();
  assert.equal(usage.dailyLimit, 500);
  assert.ok(usage.usedToday >= 5);
});

test("worker: daily cap enforced at edge", async (t) => {
  stubOrigin(t, snapshotOrigin);
  const env = await fakeEnv({ ...REC, limits: { perMin: 100, daily: 2, monthly: null } });
  assert.equal((await worker.fetch(req("/v1/rates"), env)).status, 200);
  assert.equal((await worker.fetch(req("/v1/rates"), env)).status, 200);
  const r = await worker.fetch(req("/v1/rates"), env);
  assert.equal(r.status, 429);
  assert.match((await r.json()).error, /daily limit of 2/);
});

test("worker: key sync populates KV, revocation deletes", async (t) => {
  const id = await keyIdFor(SECRET, KEY);
  let keys = [{ id, ...REC }];
  stubOrigin(t, (url) => url.endsWith("/internal/gateway/keys")
    ? Response.json({ keys }) : snapshotOrigin(url));
  const env = await fakeEnv();
  env._kv.clear();
  assert.deepEqual(await syncKeys(env), { total: 1, puts: 1, deletes: 0 });
  assert.equal((await worker.fetch(req("/v1/rates"), env)).status, 200);
  keys = []; // revoked at backend
  assert.deepEqual(await syncKeys(env), { total: 0, puts: 0, deletes: 1 });
  assert.equal((await worker.fetch(req("/v1/rates"), env)).status, 401);
});

// Faithful limiter storage: values are cloned on get and put, like real
// serialized object storage. Sharing one object reference (as fakeEnv
// does) would mask instance-memory bugs — a fresh instance must see
// only what was actually persisted.
function fakeLimiter() {
  const store = new Map();
  const alarms = [];
  const storage = {
    get: async (k) => structuredClone(store.get(k)),
    put: async (k, v) => store.set(k, structuredClone(v)),
    setAlarm: async (t) => alarms.push(t),
  };
  const env = { GATEWAY_SECRET: SECRET, ORIGIN_URL: "https://origin.test" };
  return { store, alarms, make: () => new KeyLimiter({ storage }, env) };
}
const checkReq = (cost) => new Request("https://limiter/check", {
  method: "POST",
  body: JSON.stringify({ cost, limits: REC.limits, rec: REC }),
});
const today = () => new Date().toISOString().slice(0, 10);

test("limiter: usage flush survives a fresh instance waking for the alarm", async (t) => {
  const posts = [];
  stubOrigin(t, (url, opts) => {
    posts.push({ url, body: JSON.parse(opts.body), sig: opts.headers["X-Gateway-Sig"] });
    return Response.json({ ok: true });
  });
  const { store, make } = fakeLimiter();
  const r = await make().fetch(checkReq(3)); // instance 1 debits, then is evicted
  assert.equal(r.status, 200);
  assert.equal(store.get("s").clientId, 7); // attribution persisted, not just in memory
  await make().alarm(); // fresh instance: never saw the check request
  assert.equal(posts.length, 1);
  assert.ok(posts[0].url.endsWith("/internal/gateway/usage"));
  assert.deepEqual(posts[0].body, { clientId: 7, deltas: [{ day: today(), hits: 3 }] });
  assert.ok(posts[0].sig);
  assert.deepEqual(store.get("s").pending, {});
});

test("limiter: unattributed legacy pending is kept, then flushed after next check", async (t) => {
  const posts = [];
  stubOrigin(t, (url, opts) => { posts.push(JSON.parse(opts.body)); return Response.json({ ok: true }); });
  const { store, make } = fakeLimiter();
  // State persisted by the old code: pending usage, no clientId anywhere.
  store.set("s", {
    minute: [], day: { date: today(), n: 5 },
    month: { ym: today().slice(0, 7), n: 5 }, pending: { [today()]: 5 },
  });
  const lim = make();
  await lim.alarm(); // cannot attribute: must not drain or drop the 5
  assert.equal(posts.length, 0);
  assert.deepEqual(store.get("s").pending, { [today()]: 5 });
  assert.equal((await lim.fetch(checkReq(1))).status, 200); // persists clientId
  await make().alarm(); // fresh instance flushes legacy 5 + new 1
  assert.deepEqual(posts, [{ clientId: 7, deltas: [{ day: today(), hits: 6 }] }]);
  assert.deepEqual(store.get("s").pending, {});
});

test("limiter: failed usage flush re-queues and reschedules on a fresh instance", async (t) => {
  let fail = true;
  const posts = [];
  stubOrigin(t, (url, opts) => {
    posts.push(JSON.parse(opts.body));
    return fail ? new Response("no", { status: 500 }) : Response.json({ ok: true });
  });
  const { store, alarms, make } = fakeLimiter();
  assert.equal((await make().fetch(checkReq(2))).status, 200);
  const alarmsBefore = alarms.length;
  await make().alarm();
  assert.deepEqual(store.get("s").pending, { [today()]: 2 }); // re-queued, not lost
  assert.ok(alarms.length > alarmsBefore); // retry scheduled
  fail = false;
  await make().alarm();
  assert.deepEqual(posts.at(-1), { clientId: 7, deltas: [{ day: today(), hits: 2 }] });
  assert.deepEqual(store.get("s").pending, {});
});
