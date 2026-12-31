// Phase 4 slice C: snapshot CDN client switch.
// Run: node tests/p4-snapshot-client.test.mjs
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { createSnapshotFetcher, normalizeSnapshotDoc, isSnapshotStale, snapshotAgeMs, resolveSnapshotPointer } from "../web/src/lib/snapshot-client.js";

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

// pointer following (Phase 13 slice 6): latest.json -> epoch document
{
  const ptr = (seq) => ({ v: 1, seq, updated: NOW, key: `snapshot/${seq}.json`, sha256: "x", bytes: 1 });
  ok(resolveSnapshotPointer(ptr(7), "https://snapshot.radarprice.org/snapshot/latest.json") ===
     "https://snapshot.radarprice.org/snapshot/7.json", "key resolved, no doubled segment");
  ok(resolveSnapshotPointer({ key: "https://evil.example/x.json" },
     "https://snapshot.radarprice.org/snapshot/latest.json") === null, "cross-origin key rejected");
  ok(resolveSnapshotPointer({ key: "../x.json" },
     "https://snapshot.radarprice.org/snapshot/latest.json") === null, "traversal key rejected");

  const seen = [];
  let pointerSeq = 7, pointerEtag = '"p7"';
  const f = createSnapshotFetcher({
    url: "https://snapshot.radarprice.org/snapshot/latest.json", now: () => NOW,
    fetchImpl: async (u, init) => {
      seen.push([u, init.headers["if-none-match"] || null]);
      if (u.endsWith("latest.json")) {
        if (init.headers["if-none-match"] === pointerEtag) return res(null, { status: 304 });
        return res(ptr(pointerSeq), { etag: pointerEtag });
      }
      return res({ seq: pointerSeq, updated: NOW, items: doc(NOW).items, rates: { base: "USD", rates: { EGP: 50 }, updated: NOW } });
    },
  });
  const a = await f.fetchSnapshot();
  ok(a.overview.items.GOLD.price === 2600 && a.rates.rates.EGP === 50, "pointer followed to epoch");
  ok(seen[1][0] === "https://snapshot.radarprice.org/snapshot/7.json", "epoch URL resolved relative");
  const b = await f.fetchSnapshot(); // pointer 304
  ok(b.notModified === true && seen.length === 3, "pointer 304 reuses epoch doc");
  pointerEtag = '"p7b"'; // pointer rewritten, same epoch key: no epoch re-fetch
  const c = await f.fetchSnapshot();
  ok(c.notModified === true && seen.length === 4 && seen[3][0].endsWith("latest.json"),
     "same key: epoch body not re-fetched");
  pointerSeq = 8; pointerEtag = '"p8"'; // pointer moves: new epoch fetched
  const d = await f.fetchSnapshot();
  ok(d.notModified === false && seen.at(-1)[0].endsWith("snapshot/8.json"), "moved pointer fetches new epoch");

  // epoch failure must not commit the pointer ETag (else 304 pins old doc)
  let failEpoch = true; const sentEtags = [];
  const g = createSnapshotFetcher({
    url: "https://snapshot.radarprice.org/snapshot/latest.json", now: () => NOW,
    fetchImpl: async (u, init) => {
      if (u.endsWith("latest.json")) {
        sentEtags.push(init.headers["if-none-match"] || null);
        return res(ptr(9), { etag: '"p9"' });
      }
      return failEpoch ? res(null, { status: 503 })
        : res({ seq: 9, updated: NOW, items: doc(NOW).items, rates: { rates: { EGP: 50 } } });
    },
  });
  await assert.rejects(() => g.fetchSnapshot(), /epoch HTTP 503/); n++;
  failEpoch = false;
  ok((await g.fetchSnapshot()).overview.items.GOLD.price === 2600, "retry after epoch failure succeeds");
  ok(sentEtags[1] === null, "pointer etag not committed before epoch success");

  // pointer chain / seq mismatch rejected
  const chain = createSnapshotFetcher({
    url: "https://snapshot.radarprice.org/snapshot/latest.json", now: () => NOW,
    fetchImpl: async (u) => res(u.endsWith("latest.json") ? ptr(1) : ptr(2)),
  });
  await assert.rejects(() => chain.fetchSnapshot(), /pointer chain/); n++;
}

// CSP pin: snapshot host allowed in connect-src (report-only policy)
ok(read("web/public/_headers").includes("connect-src 'self' https://api.radarprice.org https://snapshot.radarprice.org"),
   "CSP connect-src includes snapshot host");

console.log(`p4-snapshot-client: ${n}/${n} pass`);
