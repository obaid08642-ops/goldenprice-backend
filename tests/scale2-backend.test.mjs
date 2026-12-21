// Scale slice 2: response/render caches are byte-bounded, not just
// entry-count bounded, and the badge cache key carries only effective
// dimensions. Fixtures only: no network, no DB.
// Run: node --test tests/scale2-backend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BoundedLruCache, SnapshotCache } from "../snapshot-cache.js";
import { mountEmbedBadges } from "../embed-badge.js";

test("BoundedLruCache: byte cap evicts coldest, hot entry survives", () => {
  const c = new BoundedLruCache({ maxEntries: 100, maxBytes: 1000, sizeOf: (v) => v.length });
  for (let i = 0; i < 50; i++) c.set("k" + i, "x".repeat(100));
  assert.ok(c.bytes <= 1000, `bytes ${c.bytes} exceeds cap`);
  assert.ok(c.size <= 10);
  assert.equal(c.get("k0"), undefined); // coldest evicted
  // Refresh k49..k45, then add pressure: refreshed entries survive.
  for (let i = 45; i < 50; i++) assert.ok(c.get("k" + i));
  for (let i = 50; i < 55; i++) c.set("k" + i, "y".repeat(100));
  assert.ok(c.bytes <= 1000);
  assert.ok(c.get("k49"), "hot entry must survive eviction pressure");
});

test("BoundedLruCache: entry cap, oversized body, replacement, degenerate caps", () => {
  const c = new BoundedLruCache({ maxEntries: 3, maxBytes: 10_000, sizeOf: (v) => v.length });
  for (let i = 0; i < 20; i++) c.set("k" + i, "v" + i);
  assert.equal(c.size, 3);
  assert.equal(c.set("big", "x".repeat(20_000)), false); // served, never retained
  assert.equal(c.get("big"), undefined);
  const before = c.bytes;
  c.set("k19", "z".repeat(500)); // replacement re-accounts, no double count
  assert.equal(c.bytes, before - 3 + 500);
  c.delete("k19");
  assert.equal(c.bytes, before - 3);
  const zero = new BoundedLruCache({ maxEntries: 0, maxBytes: 0 });
  assert.equal(zero.set("a", "b"), false);
  assert.equal(zero.size, 0);
  const nan = new BoundedLruCache({ maxEntries: Number.NaN, maxBytes: Number.POSITIVE_INFINITY });
  assert.ok(Number.isFinite(nan.maxEntries) && Number.isFinite(nan.maxBytes));
});

test("SnapshotCache: retained bytes stay under the cap at full entry count", async () => {
  const c = new SnapshotCache({ maxEntries: 512, maxBytes: 1024 * 1024 });
  for (let i = 0; i < 512; i++) {
    await c.get("k" + i, 60_000, async () => ({ d: "x".repeat(200_000), i }));
  }
  const s = c.stats();
  assert.ok(s.bytes <= 1024 * 1024, `retained ${s.bytes} bytes over a 1 MiB cap`);
  assert.ok(s.entries < 512, "byte cap must evict before the entry cap is reached");
  // The newest entry is still a hit; the oldest was evicted and rebuilds.
  let builds = 0;
  const hit = await c.get("k511", 60_000, async () => { builds++; return {}; });
  assert.equal(hit.hit, true);
  const miss = await c.get("k0", 60_000, async () => { builds++; return { d: "y" }; });
  assert.equal(miss.hit, false);
  assert.equal(builds, 1);
});

test("SnapshotCache: a body larger than the byte cap is served, not retained", async () => {
  const c = new SnapshotCache({ maxBytes: 10_000 });
  let builds = 0;
  const build = async () => { builds++; return { d: "x".repeat(100_000) }; };
  const a = await c.get("big", 60_000, build);
  assert.ok(a.entry.json.length > 100_000); // caller still gets the body
  assert.equal(c.stats().bytes, 0);
  await c.get("big", 60_000, build);
  assert.equal(builds, 2); // nothing retained, so it rebuilt
});

test("SnapshotCache: distinct in-flight builds cannot park without bound", async () => {
  const c = new SnapshotCache({ maxEntries: 4, maxBytes: 1024 * 1024 });
  let release;
  const gate = new Promise((r) => { release = r; });
  const jobs = Array.from({ length: 50 }, (_, i) =>
    c.get("slow" + i, 60_000, async () => { await gate; return { i }; }));
  // While all 50 builds are in flight, parked markers stay bounded.
  assert.ok(c.map.size <= 4, `parked ${c.map.size} markers over a cap of 4`);
  release();
  const out = await Promise.all(jobs);
  assert.deepEqual(out.map((o) => JSON.parse(o.entry.json).i), Array.from({ length: 50 }, (_, i) => i));
  const s = c.stats();
  assert.ok(s.bytes <= s.maxBytes);
  assert.ok(s.entries <= 5, `entries ${s.entries} after burst`); // cap + at most one unparked insert
});

test("SnapshotCache: expired entry bytes are released on rebuild", async () => {
  let t = 1000;
  const c = new SnapshotCache({ maxBytes: 1024 * 1024, now: () => t });
  await c.get("k", 1000, async () => ({ d: "x".repeat(50_000) }));
  const first = c.stats().bytes;
  assert.ok(first > 0);
  t += 2000;
  await c.get("k", 1000, async () => ({ d: "y".repeat(50_000) }));
  assert.equal(c.stats().bytes, first); // replaced, not accumulated
  assert.equal(c.stats().entries, 1);
});

// ---- badge render cache ----
const GOLD = { sym: "GOLD", slug: "gold", kind: "precious", name: "Gold", units: [{ key: "gram", f: 1 / 31.1035 }] };
function mountBadge(bySym) {
  let builds = 0;
  const routes = {};
  const api = mountEmbedBadges({
    app: { get: (p, fn) => { routes[p] = fn; } },
    limited: () => false, clientIp: () => "203.0.113.1",
    getOverview: async () => {
      builds++;
      const items = Object.fromEntries(Object.keys(bySym).map((s) => [s, { price: 100, changePct: 1 }]));
      items.GOLD = { price: 3110.35, changePct: 1 };
      return { items };
    },
    getRates: () => ({ rates: { EGP: 50 } }), bySym,
    loadConfig: async () => ({ enabled: true }),
    site: "https://radarprice.org",
    localData: { costsFuel: {}, goldPremium: {}, localFactors: {} },
  });
  return { api, routes, builds: () => builds };
}
const fakeRes = () => ({
  statusCode: 200, headers: {}, body: null,
  set(h) { Object.assign(this.headers, h); return this; },
  status(c) { this.statusCode = c; return this; },
  type() { return this; },
  send(b) { this.body = b; return this; },
  end() { this.body = ""; return this; },
});

test("badge cache: junk-karat spray is one entry, one render", async () => {
  const { api, builds } = mountBadge({ GOLD });
  let etag = null;
  for (let i = 0; i < 2000; i++) {
    const res = fakeRes();
    await api.handleBadge(
      { query: { variant: "gold-gram", cc: "EG", lang: "en", karat: "junk" + i }, headers: {} },
      res, "GOLD");
    assert.equal(res.statusCode, 200);
    etag ??= res.headers.ETag;
    assert.equal(res.headers.ETag, etag); // identical effective badge
  }
  assert.equal(builds(), 1); // was 2000 renders / 2000 retained entries
  // Case variants of cc/sym share the entry too.
  const res = fakeRes();
  await api.handleBadge(
    { query: { variant: "gold-gram", cc: "eg", lang: "en", karat: "24" }, headers: {} },
    res, "gold");
  assert.equal(builds(), 1);
  // A genuinely different karat is a different badge and does render.
  const res21 = fakeRes();
  await api.handleBadge(
    { query: { variant: "gold-gram", cc: "EG", lang: "en", karat: "21" }, headers: {} },
    res21, "GOLD");
  assert.equal(builds(), 2);
  assert.notEqual(res21.headers.ETag, etag);
});

test("badge cache: retention is bounded under distinct-symbol pressure", async () => {
  const bySym = { GOLD };
  for (let i = 0; i < 1500; i++) {
    bySym["S" + i] = { sym: "S" + i, slug: "s" + i, kind: "crypto", name: "S" + i, units: [{ key: "coin", f: 1 }] };
  }
  const { api, builds } = mountBadge(bySym);
  const ask = async (sym) => {
    const res = fakeRes();
    await api.handleBadge({ query: { variant: "spot", cc: "EG", lang: "en" }, headers: {} }, res, sym);
    return res;
  };
  for (let i = 0; i < 1500; i++) {
    const res = await ask("S" + i);
    assert.equal(res.statusCode, 200);
  }
  assert.equal(builds(), 1500); // every distinct symbol rendered once
  await ask("S1499"); // newest still cached
  assert.equal(builds(), 1500);
  await ask("S0"); // coldest evicted by the 1024-entry cap: re-renders
  assert.equal(builds(), 1501);
});

test("wiring: card and badge render caches are the bounded cache", () => {
  const card = fs.readFileSync(new URL("../card.js", import.meta.url), "utf8");
  const badge = fs.readFileSync(new URL("../embed-badge.js", import.meta.url), "utf8");
  assert.ok(!/const renders = new Map\(\)/.test(card), "card.js must not use an unbounded render Map");
  assert.ok(!/const renders = new Map\(\)/.test(badge), "embed-badge.js must not use an unbounded render Map");
  assert.equal((card.match(/new BoundedLruCache\(/g) || []).length, 2); // asset + brief
  assert.equal((badge.match(/new BoundedLruCache\(/g) || []).length, 1);
});
