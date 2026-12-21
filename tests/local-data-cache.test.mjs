// Bounded, safely-shared local-data cache (next70).
// Defects proven on the pre-fix module:
//  1. Unsafe sharing: loadLocalCountry returned the SAME mutable object to
//     every caller, so one caller's mutation was visible to all later
//     callers (probe: a.__probe = 123 showed up on the next load).
//  2. Synchronous reads on the request path: the first load per country
//     (and the first localCoverage(), which loads all 201 countries) ran
//     readFileSync+JSON.parse inside the request, blocking the event loop
//     for every concurrent request (measured ~44.5ms for first coverage).
//     No duplicate-load race existed (the sync load is atomic on Node's
//     single thread), and growth was implicitly bounded by the on-disk
//     allowlist, but neither bound was explicit and no per-file size cap
//     existed: one oversized retail JSON would be read and parsed whole.
// Fix pinned here: explicit cache cap (LRU) covering the allowlist, a
// per-file byte cap checked before reading, deep-frozen shared entries,
// and an eager preload at module creation so the request path does no
// sync I/O at all. Public shapes (LOCAL_COUNTRIES / loadLocalCountry /
// localCoverage) are unchanged.
// Run: node --test tests/local-data-cache.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as localData from "../local-data.js";

const { LOCAL_COUNTRIES, loadLocalCountry, localCoverage, createLocalData, LOCAL_CACHE_MAX, LOCAL_FILE_MAX_BYTES } = localData;

const row = (cc, extra = {}) => JSON.stringify({
  country: cc, verifiedAt: "2026-12-01", confidence: "high",
  gold: { vatPct: 15, barPremiumPct: { "100g": 2.5 } },
  silver: { vatPct: 15 },
  sources: [{ name: "Official", url: "https://example.test", quote: "verbatim evidence" }],
  ...extra,
});

// Fixture dataset in a temp dir (never the repo tree), with a counting
// reader so "how many sync reads happened" is directly observable.
function fixture(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "local-data-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  let reads = 0;
  const readFile = (url, enc) => { reads++; return readFileSync(url, enc); };
  return { dir: pathToFileURL(dir + "/"), readFile, reads: () => reads };
}

function hasQuote(v) {
  if (Array.isArray(v)) return v.some(hasQuote);
  if (v && typeof v === "object") return "quote" in v || Object.values(v).some(hasQuote);
  return false;
}

test("caps are exported, explicit, and cover the shipped allowlist", () => {
  assert.ok(Number.isInteger(LOCAL_CACHE_MAX) && LOCAL_CACHE_MAX >= LOCAL_COUNTRIES.length,
    "cache cap must cover every allowlisted country or preload would evict and reload on the request path");
  assert.ok(Number.isInteger(LOCAL_FILE_MAX_BYTES) && LOCAL_FILE_MAX_BYTES >= 64 * 1024 && LOCAL_FILE_MAX_BYTES <= 1024 * 1024);
  assert.equal(typeof createLocalData, "function");
});

test("shared entries are deep-frozen: one caller cannot poison the cache", () => {
  const a = loadLocalCountry("SA");
  assert.ok(a && a.gold, "SA dataset must load");
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.gold) && Object.isFrozen(a.sources) && Object.isFrozen(a.sources[0]));
  assert.throws(() => { a.__probe = 123; }, TypeError);
  assert.throws(() => { a.gold.vatPct = 0; }, TypeError);
  const b = loadLocalCountry("sa");
  assert.equal(b, a, "same shared reference, now safe because immutable");
  assert.equal(b.__probe, undefined);
  assert.ok(Object.isFrozen(LOCAL_COUNTRIES));
});

test("preload does all sync reads up front; concurrent loads add none", async (t) => {
  const fx = fixture(t, { "AA.json": row("AA"), "BB.json": row("BB"), "CC.json": row("CC"), "notes.txt": "ignored" });
  const api = createLocalData({ dir: fx.dir, readFile: fx.readFile });
  assert.deepEqual([...api.countries], ["AA", "BB", "CC"]);
  assert.equal(fx.reads(), 3, "exactly one read per country, at creation");
  const out = await Promise.all(Array.from({ length: 100 }, async (_, i) => api.load(["aa", "BB", "Cc"][i % 3])));
  assert.equal(fx.reads(), 3, "no request-path reads, no duplicate loads under concurrency");
  assert.equal(out[0], api.load("AA"));
  assert.equal(api.cacheSize(), 3);
  assert.deepEqual(api.coverage().map((c) => c.country), ["AA", "BB", "CC"]);
  assert.equal(fx.reads(), 3);
});

test("garbage country codes mint no entries and trigger no reads", (t) => {
  const fx = fixture(t, { "AA.json": row("AA") });
  const api = createLocalData({ dir: fx.dir, readFile: fx.readFile });
  for (let i = 0; i < 1000; i++) assert.equal(api.load(`Z${i}`), null);
  for (const bad of ["", null, undefined, "../AA", "..\\AA", "AAA", "A1", " AA "]) assert.equal(api.load(bad), null);
  assert.equal(api.cacheSize(), 1);
  assert.equal(fx.reads(), 1);
});

test("cache is hard-capped with LRU eviction when cap < allowlist", (t) => {
  const fx = fixture(t, { "AA.json": row("AA"), "BB.json": row("BB"), "CC.json": row("CC") });
  const api = createLocalData({ dir: fx.dir, readFile: fx.readFile, cacheMax: 2, preload: false });
  api.load("AA"); api.load("BB"); api.load("AA"); // AA now hottest
  api.load("CC"); // evicts BB (coldest), never exceeds the cap
  assert.equal(api.cacheSize(), 2);
  const before = fx.reads();
  api.load("AA"); api.load("CC");
  assert.equal(fx.reads(), before, "hot entries survive without re-reading");
  api.load("BB");
  assert.equal(fx.reads(), before + 1, "evicted entry reloads exactly once");
  assert.equal(api.cacheSize(), 2);
});

test("oversized, malformed and metal-less files fail closed to null, read at most once", (t) => {
  const fx = fixture(t, {
    "AA.json": row("AA", { pad: "x".repeat(4096) }),
    "BB.json": "{not json",
    "CC.json": JSON.stringify({ country: "CC", notes: "no metals" }),
  });
  const api = createLocalData({ dir: fx.dir, readFile: fx.readFile, fileMaxBytes: 1024, preload: false });
  assert.equal(api.load("AA"), null, "oversized file must not be parsed into the cache");
  assert.equal(fx.reads(), 0, "size cap is checked before reading the body");
  assert.equal(api.load("BB"), null);
  assert.equal(api.load("CC"), null);
  const before = fx.reads();
  api.load("AA"); api.load("BB"); api.load("CC");
  assert.equal(fx.reads(), before, "failures are cached: no repeated sync reads per request");
  assert.deepEqual(api.coverage(), []);
});

test("evidence quotes are stripped and __proto__ cannot mutate the shared object", (t) => {
  const fx = fixture(t, { "AA.json": row("AA", JSON.parse('{"__proto__":{"polluted":true}}')) });
  const api = createLocalData({ dir: fx.dir, readFile: fx.readFile });
  const d = api.load("AA");
  assert.equal(hasQuote(d), false);
  assert.equal(d.sources[0].name, "Official");
  assert.equal({}.polluted, undefined);
  assert.equal(Object.getPrototypeOf(d), Object.prototype);
});

test("shipped dataset: shapes preserved, quotes never leave the server", () => {
  assert.ok(LOCAL_COUNTRIES.length > 100);
  assert.deepEqual([...LOCAL_COUNTRIES], [...LOCAL_COUNTRIES].sort());
  for (const cc of LOCAL_COUNTRIES) assert.match(cc, /^[A-Z]{2}$/);
  const sa = loadLocalCountry("SA");
  assert.ok(sa.gold && sa.silver);
  assert.equal(hasQuote(sa), false);
  assert.equal(loadLocalCountry("ZZ"), null);
  assert.equal(loadLocalCountry("../../etc/passwd"), null);
  const cov = localCoverage();
  assert.ok(cov.length > 100 && cov.length <= LOCAL_COUNTRIES.length);
  for (const c of cov) {
    assert.match(c.country, /^[A-Z]{2}$/);
    assert.ok(Array.isArray(c.metals) && c.metals.length >= 1);
  }
  assert.ok(cov.some((c) => c.country === "SA"));
});
