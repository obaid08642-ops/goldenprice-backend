// Snapshot max-age freshness guard (audit 2026-12-24).
// serveSnapshot always sent the full TTL as max-age, but max-age counts
// from the response, not from the build. A request served one second
// before a one-hour snapshot expired therefore got max-age=3600 and
// could reuse the body for ~2 hours without revalidating — twice the
// freshness bound the cache entry itself obeys. The header must carry
// only the lifetime remaining until entry.expires.
// Run: node tests/snapshot-max-age.test.mjs [repo-root]
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const { SnapshotCache, serveSnapshot } = await import(
  pathToFileURL(join(root, "snapshot-cache.js")).href
);

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const mockRes = () => {
  const res = {
    headers: {},
    code: 200,
    body: null,
    set(a, b) {
      if (typeof a === "string") this.headers[a] = b;
      else Object.assign(this.headers, a);
      return this;
    },
    status(code) { this.code = code; return this; },
    end(body) { this.body = body ?? null; return this; },
    json(body) { this.body = body; return this; },
  };
  return res;
};
const maxAgeOf = (res) => {
  const m = /max-age=(\d+)/.exec(res.headers["Cache-Control"] || "");
  return m ? Number(m[1]) : null;
};

let now = 1_000_000;
const cache = new SnapshotCache({ now: () => now });
let builds = 0;
const build = async () => ({ n: ++builds });
const req = () => ({ headers: {} });

// Fresh build of a one-hour snapshot: full TTL is correct here.
let res = mockRes();
await serveSnapshot(cache, req(), res, "symbols", 3_600_000, build);
check("fresh build sends the full TTL as max-age", maxAgeOf(res) === 3600);
check("fresh build is a miss", res.headers["X-Snapshot-Cache"] === "miss");

// 59:59 later the same snapshot is a hit with one second of life left;
// the header must say 1, not another 3600.
now += 3_599_000;
res = mockRes();
await serveSnapshot(cache, req(), res, "symbols", 3_600_000, build);
check("near-expiry hit does not rebuild", builds === 1);
check("near-expiry hit is served from cache",
  res.headers["X-Snapshot-Cache"] === "hit");
check("near-expiry hit sends only the remaining second",
  maxAgeOf(res) === 1);

// Under a second left: max-age=0 forces ETag revalidation instead of
// letting the client copy outlive the entry.
now += 500;
res = mockRes();
await serveSnapshot(cache, req(), res, "symbols", 3_600_000, build);
check("sub-second remainder sends max-age=0", maxAgeOf(res) === 0);

// Past expiry the snapshot rebuilds and the full TTL applies again.
now += 1_000;
res = mockRes();
await serveSnapshot(cache, req(), res, "symbols", 3_600_000, build);
check("expired snapshot rebuilds", builds === 2);
check("rebuilt snapshot sends the full TTL again", maxAgeOf(res) === 3600);

// Short price TTLs had the same doubling: 10s became up to ~20s.
now = 5_000_000;
const shortCache = new SnapshotCache({ now: () => now });
res = mockRes();
await serveSnapshot(shortCache, req(), res, "price", 10_000, build);
check("fresh 10s snapshot sends max-age=10", maxAgeOf(res) === 10);
now += 9_000;
res = mockRes();
await serveSnapshot(shortCache, req(), res, "price", 10_000, build);
check("9s-old 10s snapshot sends max-age=1, not 10", maxAgeOf(res) === 1);

if (fails) {
  console.error(`snapshot-max-age: ${fails} FAIL`);
  process.exit(1);
}
console.log("snapshot-max-age OK");
