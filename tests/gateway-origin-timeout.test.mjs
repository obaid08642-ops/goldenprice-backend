// The gateway Worker's four origin fetches (snapshot, proxy, key sync,
// usage flush) must bound their upstream wait, like every Pages proxy
// already does (15 s client-facing): a hung (not refused) origin held
// the snapshot singleflight forever — the 15-minute stale fallback only
// runs on rejection, so it was unreachable — and held proxied client
// requests, the 5-minute key-sync cron and the usage-flush alarm open
// indefinitely. The proxy also had no error path at all: an origin
// failure threw out of the Worker instead of answering in API shape.
import test from "node:test";
import assert from "node:assert/strict";
import worker, { KeyLimiter, syncKeys } from "../gateway/src/worker.js";
import { keyIdFor } from "../gateway/src/auth.js";
import { emptyState } from "../gateway/src/ratelimit.js";

const SECRET = "test-secret";
const KEY = "gp_" + "a".repeat(36);
const SNAP = {
  updated: "2026-12-11T00:00:00Z",
  items: { GOLD: { price: 2600 } },
  rates: { updated: "2026-12-11T00:00:00Z", rates: { EGP: 50 } },
  catalog: [{ sym: "GOLD", name: "Gold", kind: "precious" }],
};
const REC = {
  clientId: 7, plan: "starter", planName: "Starter", scopes: ["kind:precious"],
  status: "approved", expiresAt: null, freshnessSec: 60,
  limits: { perMin: 30, daily: 500, monthly: 15000 }, costs: null,
  baseDay: 0, baseDayDate: new Date().toISOString().slice(0, 10),
  baseMonth: 0, baseMonthYm: new Date().toISOString().slice(0, 7),
};

async function fakeEnv() {
  const kv = new Map();
  const doStore = new Map();
  const env = {
    GATEWAY_SECRET: SECRET,
    ORIGIN_URL: "https://origin.test",
    SNAPSHOT_TTL_SEC: "60",
    KEYS: {
      get: async (k, type) => { const v = kv.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
      put: async (k, v) => kv.set(k, v),
      delete: async (k) => kv.delete(k),
    },
    LIMITER: {
      idFromName: (n) => n,
      get: () => {
        const lim = new KeyLimiter({
          storage: {
            get: async (k) => doStore.get(k), put: async (k, v) => doStore.set(k, v),
            setAlarm: async () => {},
          },
        }, env);
        return { fetch: (u, o) => lim.fetch(new Request(u, o)) };
      },
    },
  };
  kv.set(`key:${await keyIdFor(SECRET, KEY)}`, JSON.stringify(REC));
  return env;
}

function stubOrigin(t, handler) {
  const orig = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, opts) => { seen.push({ url: String(url), opts }); return handler(String(url), opts); };
  t.after(() => { globalThis.fetch = orig; });
  return seen;
}

const assertSignal = (seen, suffix) => {
  const call = seen.find((c) => c.url.endsWith(suffix));
  assert.ok(call, `origin call to ${suffix} happened`);
  assert.ok(call.opts?.signal instanceof AbortSignal, `${suffix} fetch must carry an AbortSignal`);
  assert.equal(call.opts.signal.aborted, false);
};

// Runs first: module-level snapshot memory is still empty, so a timed-out
// snapshot fetch must answer 503 (and clear the singleflight for retry),
// not hang or throw.
test("negative: aborted snapshot fetch answers 503 JSON, not a hang/throw", async (t) => {
  stubOrigin(t, () => { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; });
  const env = await fakeEnv();
  const r = await worker.fetch(
    new Request("https://api.radarprice.org/v1/overview", { headers: { "x-api-key": KEY } }), env);
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "snapshot unavailable" });
});

test("snapshot fetch carries an AbortSignal", async (t) => {
  const seen = stubOrigin(t, (url) => {
    if (url.endsWith("/internal/gateway/snapshot")) return Response.json(SNAP);
    throw new Error("unexpected origin call " + url);
  });
  const env = await fakeEnv();
  const r = await worker.fetch(
    new Request("https://api.radarprice.org/v1/overview", { headers: { "x-api-key": KEY } }), env);
  assert.equal(r.status, 200);
  assertSignal(seen, "/internal/gateway/snapshot");
});

test("proxy fetch carries an AbortSignal (public /v1/plans)", async (t) => {
  const seen = stubOrigin(t, () => Response.json({ plans: [] }));
  const env = await fakeEnv();
  const r = await worker.fetch(new Request("https://api.radarprice.org/v1/plans"), env);
  assert.equal(r.status, 200);
  assertSignal(seen, "/v1/plans");
});

test("negative: aborted proxy fetch answers 502 JSON, not a Worker throw", async (t) => {
  stubOrigin(t, () => { const e = new Error("timed out"); e.name = "TimeoutError"; throw e; });
  const env = await fakeEnv();
  const r = await worker.fetch(new Request("https://api.radarprice.org/v1/plans"), env);
  assert.equal(r.status, 502);
  assert.deepEqual(await r.json(), { error: "upstream unavailable" });
});

test("key-sync fetch carries an AbortSignal", async (t) => {
  const seen = stubOrigin(t, () => Response.json({ keys: [] }));
  const env = await fakeEnv();
  const out = await syncKeys(env);
  assert.equal(out.total, 0);
  assertSignal(seen, "/internal/gateway/keys");
});

test("usage-flush fetch carries an AbortSignal", async (t) => {
  const seen = stubOrigin(t, () => Response.json({ ok: true }));
  const env = await fakeEnv();
  const st = { ...emptyState(), clientId: 7, pending: { "2026-12-21": 3 } };
  const lim = new KeyLimiter({
    storage: { get: async () => st, put: async () => {}, setAlarm: async () => {} },
  }, env);
  await lim.alarm();
  assertSignal(seen, "/internal/gateway/usage");
  assert.equal(st.inflight, null, "acknowledged batch cleared");
});
