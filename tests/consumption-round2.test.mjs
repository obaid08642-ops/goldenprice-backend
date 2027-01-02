// Consumption round 2 (2027-01-02): zone 272,562 req/28h audit —
// snapshot 118,397, /sw.js 12,016, trace 3,877, ad-telemetry ~3.2k,
// 504s ~27k. Pins the safe cuts: cache modes that stop defeating the
// edge/browser caches, last-good serving instead of origin-fallback
// storms, pre-data retry ladder, SW update throttle, one trace per
// session, telemetry flush 60s, pointer s-maxage/stale-if-error.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSnapshotFetcher } from "../web/src/lib/snapshot-client.js";

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const NOW = 1_800_000_000_000;
const doc = (updated) => ({ seq: 1, updated, items: { GOLD: { price: 2600 } }, rates: { rates: { EGP: 50 } } });
const res = (body, { status = 200, etag } = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: (h) => (h === "etag" ? etag ?? null : null) },
  json: async () => body,
});

// Cache modes: pointer default (edge s-maxage can serve), epoch force-cache (immutable)
{
  const modes = [];
  const ptr = { v: 1, seq: 7, updated: NOW, key: "snapshot/7.json" };
  const f = createSnapshotFetcher({
    url: "https://snapshot.radarprice.org/snapshot/latest.json", now: () => NOW,
    fetchImpl: async (u, init) => { modes.push([u.split("/").pop(), init.cache]); return u.endsWith("latest.json") ? res(ptr, { etag: '"p7"' }) : res({ ...doc(NOW), seq: 7 }); },
  });
  await f.fetchSnapshot();
  ok(modes[0][1] === "default", "pointer fetch must not send cache:no-cache (defeats edge s-maxage)");
  ok(modes[1][1] === "force-cache", "immutable epoch fetch must be force-cache");
}

// Last-good serving: fresh held doc + snapshot 504 => degraded serve, no throw
{
  let fail = false;
  const f = createSnapshotFetcher({
    url: "https://cdn.example/s.json", now: () => NOW,
    fetchImpl: async () => (fail ? res(null, { status: 504 }) : res(doc(NOW - 30_000), { etag: '"v1"' })),
  });
  await f.fetchSnapshot();
  fail = true;
  const served = await f.fetchSnapshot();
  ok(served.degraded === true && served.overview.items.GOLD.price === 2600 && served.ageMs === 30_000,
    "fresh last-good served degraded on snapshot failure (no origin storm)");
}
// ...but no held doc, or held doc stale, still throws for origin fallback
{
  const f = createSnapshotFetcher({ url: "https://cdn.example/s.json", now: () => NOW, fetchImpl: async () => res(null, { status: 504 }) });
  await assert.rejects(() => f.fetchSnapshot(), /504/); n++;
  let t = NOW, fail = false;
  const g = createSnapshotFetcher({
    url: "https://cdn.example/s.json", now: () => t,
    fetchImpl: async () => (fail ? res(null, { status: 504 }) : res(doc(NOW), { etag: '"v1"' })),
  });
  await g.fetchSnapshot();
  t = NOW + 11 * 60_000; fail = true; // held doc now past staleMs
  await assert.rejects(() => g.fetchSnapshot(), /504/); n++;
}

// Source pins for the rest of the round
const live = read("web/src/scripts/live.ts");
ok(live.includes("preDataFails <= 6 ? 10_000") && live.includes("60_000)"), "pre-data retry ladder caps at 60s");
ok(!live.includes("pollDelay = ok ? POLL_MS : !data ? 10_000"), "flat forever 10s pre-data retry is gone");
ok(live.includes('sessionStorage.getItem("rp_region")'), "geo reuses consent-cached region");
const base = read("web/src/layouts/Base.astro");
ok(base.includes("rp-sw-upd") && base.includes("21600000") && base.includes("reg.update()"), "SW update throttled to 6h");
ok(read("web/src/components/AssetPage.astro").includes('sessionStorage.getItem("rp_region")'), "trace prefetch skipped when region cached");
ok(read("web/src/lib/consent.ts").includes("window.__rpGeoTrace=window.__rpGeoTrace||"), "consent shares its trace promise");
ok(read("web/src/scripts/mygold.ts").includes('sessionStorage.getItem("rp_region")'), "mygold reuses cached region");
ok(read("web/src/lib/ads.ts").includes("teleFlush()},60000)"), "telemetry flush 60s (pagehide unchanged)");
ok(read("snapshot-push.js").includes('cacheControl: "public, max-age=0, s-maxage=10, stale-while-revalidate=30, stale-if-error=60"'),
  "pointer edge cache 10s + stale-if-error");

console.log(`consumption-round2: ${n}/${n} pass`);
