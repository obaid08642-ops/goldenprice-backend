// Phase 4 slice C: snapshot CDN client switch.
// Run: node tests/p4-snapshot-client.test.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { createSnapshotFetcher, normalizeSnapshotDoc, isSnapshotStale, snapshotAgeMs } from "../web/src/lib/snapshot-client.js";

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const NOW = Date.UTC(2026, 11, 31, 12, 0, 0);
const doc = (updated) => ({ updated, items: { GOLD: { price: 2600, t: updated }, SILVER: { price: 30, t: updated } }, rates: { EGP: 50, SAR: 3.75 } });
const res = (body, { status = 200, etag = null } = {}) => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: (h) => (h.toLowerCase() === "etag" ? etag : null) },
  json: async () => body,
});

// normalize: flat, nested rates, nested overview, implausible rejected
ok(normalizeSnapshotDoc(doc(NOW), NOW).rates.rates.EGP === 50, "flat doc");
ok(normalizeSnapshotDoc({ ...doc(NOW), rates: { rates: { EGP: 51 } } }, NOW).rates.rates.EGP === 51, "nested rates");
ok(normalizeSnapshotDoc({ overview: doc(NOW) }, NOW).overview.items.GOLD.price === 2600, "nested overview");
ok(normalizeSnapshotDoc({ updated: NOW, items: {}, rates: { EGP: 1 } }, NOW) === null, "no GOLD rejected");
ok(normalizeSnapshotDoc({ updated: NOW, items: { GOLD: { price: -1 } } }, NOW) === null, "negative GOLD rejected");
ok(normalizeSnapshotDoc(null, NOW) === null, "null rejected");
ok(normalizeSnapshotDoc({ items: { GOLD: { price: 1 } }, updated: 123 }, NOW).updated === null, "implausible stamp nulled");

// age/stale honesty
ok(snapshotAgeMs(NOW - 60_000, NOW) === 60_000, "age computed");
ok(isSnapshotStale(NOW - 60_000, NOW) === false, "1min fresh");
ok(isSnapshotStale(NOW - 11 * 60_000, NOW) === true, "11min stale");
ok(isSnapshotStale(null, NOW) === true, "no stamp = stale");

// disabled by default: no URL / non-https => not enabled (origin behaviour)
ok(createSnapshotFetcher({}).enabled === false, "no url disabled");
ok(createSnapshotFetcher({ url: "http://x.example/s.json" }).enabled === false, "http disabled");
ok(createSnapshotFetcher({ url: "https://cdn.example/s.json" }).enabled === true, "https enabled");

// ETag/304 round trip
{
  const seen = [];
  let call = 0;
  const f = createSnapshotFetcher({
    url: "https://cdn.example/s.json", now: () => NOW,
    fetchImpl: async (u, init) => { seen.push(init.headers); call++; return call === 1 ? res(doc(NOW), { etag: '"v1"' }) : res(null, { status: 304 }); },
  });
  const a = await f.fetchSnapshot();
  ok(a.overview.items.GOLD.price === 2600 && a.notModified === false && a.ageMs === 0, "first fetch");
  const b = await f.fetchSnapshot();
  ok(seen[1]["if-none-match"] === '"v1"', "etag replayed");
  ok(b.notModified === true && b.overview.items.GOLD.price === 2600, "304 reuses last doc");
}

// failure throws (caller falls back to origin)
{
  const f = createSnapshotFetcher({ url: "https://cdn.example/s.json", now: () => NOW, fetchImpl: async () => res(null, { status: 503 }) });
  await assert.rejects(() => f.fetchSnapshot(), /503/); n++;
  const g = createSnapshotFetcher({ url: "https://cdn.example/s.json", now: () => NOW, fetchImpl: async () => res({ junk: 1 }) });
  await assert.rejects(() => g.fetchSnapshot(), /implausible/); n++;
}

// stale: first stale poll throws for origin fallback, cooldown then
// serves the stale doc with honest age (egress protection)
{
  let t = NOW;
  const f = createSnapshotFetcher({
    url: "https://cdn.example/s.json", now: () => t,
    fetchImpl: async () => res(doc(NOW - 20 * 60_000)),
  });
  await assert.rejects(() => f.fetchSnapshot(), (e) => e.code === "SNAPSHOT_STALE" && e.snapshot.ageMs === 20 * 60_000); n++;
  t = NOW + 60_000; // inside 5min cooldown
  const served = await f.fetchSnapshot();
  ok(served.stale === true && served.ageMs === 21 * 60_000 && served.updated === NOW - 20 * 60_000, "stale served honestly in cooldown");
  t = NOW + 6 * 60_000; // cooldown elapsed: fallback again
  await assert.rejects(() => f.fetchSnapshot(), (e) => e.code === "SNAPSHOT_STALE"); n++;
}

// wiring pins: flag default off, both pollers switched, chart stays origin
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const live = read("web/src/scripts/live.ts"), mygold = read("web/src/scripts/mygold.ts");
const asset = read("web/src/components/AssetPage.astro"), server = read("server.js");
ok(asset.includes("PUBLIC_SNAPSHOT_URL || undefined"), "boot.snapshot from build env, default unset");
ok(live.includes("createSnapshotFetcher({ url: boot.snapshot })") && live.includes("snapshot.enabled"), "live poller switched");
ok(live.includes("/api/overview") && live.includes("/api/chart/"), "live origin fallback + chart origin kept");
ok(mygold.includes("createSnapshotFetcher({ url: boot.snapshot })"), "mygold poller switched");
ok(server.includes('s-maxage=300, stale-while-revalidate=600'), "chart/history CDN shared-cache headers");
ok(server.includes('s-maxage=30, stale-while-revalidate=60'), "ticks CDN shared-cache headers");

console.log(`p4-snapshot-client: ${n}/${n} pass`);
