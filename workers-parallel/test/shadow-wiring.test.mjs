// Shadow-wiring slice (2026-12-26, rebased onto main bd87e1a4):
// env validation fail-closed, health/readiness, cron lease + limiter
// adapter over the EXISTING slice-4 Coordinator DO (no second DO
// class), feed->write wiring, shadow-compare tolerance/error capture,
// wrangler cron disarmed with the DO binding kept active.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateEnv, featureReady } from "../src/env.js";
import { acquireLease, releaseLease, coordinatorLimiter } from "../src/coordinator.js";
import { Coordinator } from "../src/do/coordinator.mjs";
import { handle, scheduled } from "../src/worker.js";
import { WriteBuffer } from "../src/write-batch.js";
import { compareRoute, compareRoutes, diffJson } from "../src/compare.js";

const req = (path, init) => new Request(`https://parallel.invalid${path}`, init);

test("env: defaults are safe (warnings only), half-configured features error", () => {
  const d = validateEnv({});
  assert.equal(d.ok, true);
  assert.ok(d.warnings.some((w) => w.code.startsWith("v1-not-configured")));
  assert.equal(featureReady(validateEnv({ FEED_SWEEP_ENABLED: "1" }), "feed"), false);
  assert.equal(featureReady(validateEnv({ FEED_SWEEP_ENABLED: "yes" }), "feed"), false);
  assert.equal(featureReady(validateEnv({ WRITE_TRANSPORT: "dry-run" }), "write"), false);
  assert.equal(featureReady(validateEnv({ WRITE_TRANSPORT: "dry-run", ALLOW_DRY_RUN: "1" }), "write"), true);
  assert.equal(featureReady(validateEnv({ WRITE_TRANSPORT: "http", WRITE_URL: "https://w.invalid/b" }), "write"), false); // no token
  assert.equal(featureReady(validateEnv({ WRITE_TRANSPORT: "service-binding" }), "write"), false); // no binding
  assert.equal(featureReady(validateEnv({ V1_KEY_PEPPER: "x" }), "v1"), false); // pepper, no directory
  assert.equal(featureReady(validateEnv({ V1_KEY_HASHES: "{}" }), "v1"), false); // directory, no pepper
  assert.equal(featureReady(validateEnv({ ORIGIN_URL: "not a url" }), "origin"), false);
  assert.equal(featureReady(validateEnv({ ORIGIN_URL: "http://example.com" }), "origin"), false);
  // secrets never appear in the validation output
  const s = JSON.stringify(validateEnv({ WRITE_TOKEN: "sekret-value", V1_KEY_PEPPER: "pepper-value" }));
  assert.ok(!s.includes("sekret-value") && !s.includes("pepper-value"));
});

test("health reports config; readiness 503s on misconfiguration; bad origin is 503 not throw", async () => {
  const okRes = await handle(req("/__parallel/ready"), {}, { cache: null });
  assert.equal(okRes.status, 200);
  const bad = await handle(req("/__parallel/ready"), { FEED_SWEEP_ENABLED: "1" }, { cache: null });
  assert.equal(bad.status, 503);
  const body = await bad.json();
  assert.ok(body.errors.some((e) => e.code === "feed-enabled-without-slots"));
  const health = await handle(req("/__parallel/health"), { FEED_SWEEP_ENABLED: "1" }, { cache: null });
  assert.equal(health.status, 200); // up, but ok:false inside
  assert.equal((await health.json()).ok, false);
  const post = await handle(req("/__parallel/health", { method: "POST" }), {}, { cache: null });
  assert.equal(post.status, 405);
  const broken = await handle(req("/api/overview"), { ORIGIN_URL: "::bad" },
    { cache: null, fetch: async () => { throw new Error("must not fetch"); } });
  assert.equal(broken.status, 503);
  // slice-5 surface preserved: jobs in health, billing refused 501
  const healthBody = await (await handle(req("/__parallel/health"), {}, { cache: null })).json();
  assert.equal(healthBody.jobs.payments, "refused-501");
  const billing = await handle(req("/api/billing/checkout"), {}, { cache: null });
  assert.equal(billing.status, 501);
});

// Fake COORDINATOR namespace backed by the real slice-4 DO class,
// one instance per idFromName (cron-lease and global stay separate).
function fakeCoordinatorEnv(clock = { now: Date.now() }) {
  const instances = new Map();
  const make = () => {
    const store = new Map();
    return new Coordinator({ storage: {
      get: async (k) => store.get(k) === undefined ? undefined : structuredClone(store.get(k)),
      put: async (k, v) => store.set(k, structuredClone(v)),
      delete: async (k) => store.delete(k),
      list: async () => new Map([...store].map(([k, v]) => [k, structuredClone(v)])),
      getAlarm: async () => null, setAlarm: async () => {},
    }}, { now: () => clock.now });
  };
  return { COORDINATOR: {
    idFromName: (n) => n,
    get: (name) => {
      if (!instances.has(name)) instances.set(name, make());
      const coord = instances.get(name);
      return { fetch: (r) => coord.fetch(r) };
    },
  }};
}

test("coordinator: lease excludes second holder until expiry/release; limiter counts globally", async () => {
  const clock = { now: 1_700_000_000_000 };
  const env = fakeCoordinatorEnv(clock);
  const t0 = clock.now;
  const first = await acquireLease(env, "a", 55_000);
  assert.equal(first.acquired, true);
  assert.equal((await acquireLease(env, "b", 55_000)).acquired, false);
  clock.now = t0 + 56_000;
  const second = await acquireLease(env, "b", 55_000); // expired
  assert.equal(second.acquired, true);
  await releaseLease(env, second.token);
  assert.equal((await acquireLease(env, "c", 55_000)).acquired, true); // released
  assert.equal(await acquireLease({}, "a", 1000), null); // unbound = no-op

  const limiter = coordinatorLimiter(env);
  const limits = { perMin: 2, daily: 10 };
  assert.equal((await limiter.check("keyhash", limits, t0)).ok, true);
  assert.equal((await limiter.check("keyhash", limits, t0)).ok, true);
  const third = await limiter.check("keyhash", limits, t0);
  assert.equal(third.ok, false); assert.equal(third.reason, "minute");
  assert.equal((await limiter.peek("keyhash", t0)).usedDay, 2);
  assert.equal(coordinatorLimiter({}), undefined);
  // coordinator failure fails closed, never open
  const dead = coordinatorLimiter({ COORDINATOR: { idFromName: (n) => n,
    get: () => ({ fetch: async () => { throw new Error("down"); } }) } });
  assert.equal((await dead.check("k", limits, t0)).ok, false);
});

test("scheduled: lease-held tick skips; feed error does not block write; feed results enqueue+flush", async () => {
  const warmFetch = async () => new Response(JSON.stringify({ ok: 1 }),
    { status: 200, headers: { "content-type": "application/json", "cache-control": "public, s-maxage=10" } });
  const env = fakeCoordinatorEnv();
  await acquireLease(env, "other-colo", 55_000);
  const skipped = await scheduled({ ...env, ORIGIN_URL: "https://origin.invalid" },
    { fetch: warmFetch, cache: null });
  assert.equal(skipped.skipped, "lease-held");

  // feed misconfigured + write dry-run unallowed: both reported, no throw
  const bad = await scheduled(
    { ORIGIN_URL: "https://origin.invalid", FEED_SWEEP_ENABLED: "1", WRITE_TRANSPORT: "dry-run" },
    { fetch: warmFetch, cache: null });
  assert.equal(bad.feed.reason, "config-error");
  assert.equal(bad.write.status, "config-error");

  // feed results -> buffer -> one flush through injected transport
  const now = Date.now();
  const sent = [];
  const buffer = new WriteBuffer();
  const out = await scheduled(
    { ORIGIN_URL: "https://origin.invalid", FEED_SWEEP_ENABLED: "1",
      FEED_SLOTS_JSON: "{}", WRITE_TRANSPORT: "dry-run", ALLOW_DRY_RUN: "1" },
    { fetch: warmFetch, cache: null, writeBuffer: buffer, nowMs: now,
      writeTransport: { kind: "test", async send(batch) {
        sent.push(batch);
        return { status: "applied", applied: batch.rows.map((r) => r.symbol), duplicates: [] };
      } },
      feedDeps: { symbols: ["BTC"], fetcher: { stats: { httpRequests: 0 },
        fetchSlot: async (slot, sym) => ({ symbol: sym, price: 100000, ts: now }) } } });
  assert.equal(out.feed.summary.ok, 1);
  assert.equal(out.write.enqueued.accepted, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].rows[0].symbol, "BTC");
  assert.equal(buffer.size, 0);
  assert.equal(out.feed.results, undefined); // counts-only summary
  assert.equal(out.jobs.telegram.status, "off"); // slice-5 jobs still run, all off
});

test("shadow compare: tolerance, volatile, fetch-error capture, bounded run", async () => {
  const d = diffJson({ price: 100, ts: 1 }, { price: 100.05, ts: 2 }, "",
    { diffs: [], volatile: [], withinTolerance: [] }, { tolerancePct: 0.1 });
  assert.equal(d.diffs.length, 0);
  assert.equal(d.withinTolerance.length, 1);
  assert.equal(d.volatile.length, 1);
  const exact = diffJson({ price: 100 }, { price: 100.05 });
  assert.equal(exact.diffs.length, 1); // default stays exact

  const fetchFn = async (url) => {
    if (url.includes("parallel")) throw new Error("connection refused");
    return new Response(JSON.stringify({ price: 1 }), { status: 200,
      headers: { "content-type": "application/json" } });
  };
  const row = await compareRoute("/api/overview",
    { originBase: "https://origin.invalid", parallelBase: "https://parallel.invalid", fetchFn });
  assert.equal(row.ok, false);
  assert.ok(row.errors[0].includes("parallel"));
  const run = await compareRoutes(["/a", "/b"],
    { originBase: "https://origin.invalid", parallelBase: "https://origin.invalid",
      fetchFn: async () => new Response("{}", { status: 200 }) });
  assert.equal(run.ok, 2); assert.equal(run.byteIdentical, 2);
});

test("wrangler: cron disarmed, no production route, DO binding kept, other bindings commented", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const active = toml.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
  assert.ok(!active.some((l) => l.includes("[triggers]") || l.startsWith("crons")));
  assert.ok(!active.some((l) => l.startsWith("routes")));
  assert.ok(!active.some((l) => l.includes("kv_namespaces") || l.includes("r2_buckets") ||
    l.includes("[[services]]")));
  // slice-4 DO binding + migration + preview guard stay active
  assert.ok(active.some((l) => l.includes("[[durable_objects.bindings]]")));
  assert.ok(active.some((l) => l.includes('tag = "v1"')));
  assert.ok(active.some((l) => l.trim() === "preview_urls = false"));
  assert.ok(active.some((l) => l.includes('FEED_SWEEP_ENABLED = "0"')));
  assert.ok(active.some((l) => l.includes('WRITE_TRANSPORT = "off"')));
  assert.ok(active.some((l) => l.includes('ALLOW_DRY_RUN = "0"')));
  // slice-5 job flags are Worker vars (were under [triggers] on main)
  for (const f of ["TELEGRAM_PARALLEL_ENABLED", "VIDEO_PARALLEL_ENABLED", "ALERTS_PARALLEL_ENABLED"]) {
    assert.ok(active.some((l) => l.includes(`${f} = "0"`)), f);
  }
});
