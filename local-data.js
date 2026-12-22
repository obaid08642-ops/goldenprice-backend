// Local retail dataset: per-country gold/silver tax, duty, making-charge and bar-premium
// structure, verified against official sources — the same files the website renders from
// (web/src/data/retail/<CC>.json), read at runtime; the backend service ships the whole
// repo, so the files are present in production. Internal audit evidence (the verbatim
// `quote` fields inside sources) is stripped here and never leaves the server; the public
// source name, URL and summary stay, because named sourcing is the product's promise.
//
// Cache discipline (next70): the dataset is a static snapshot, so it is loaded
// ONCE, eagerly, when the module is created — the request path performs no
// synchronous file I/O (previously the first load per country, and the first
// localCoverage() over all countries, blocked the event loop mid-request).
// Entries are deep-frozen before sharing, so no caller can mutate the object
// every later caller receives. Growth is hard-capped: keys can only come
// from the on-disk allowlist, the cache holds at most LOCAL_CACHE_MAX entries
// (LRU eviction past that), and any single file over LOCAL_FILE_MAX_BYTES is
// rejected before it is read. Failures (missing/oversized/malformed/metal-less
// files) cache as null, so a bad file is never re-read per request; fixing a
// file on disk takes effect on restart, exactly as a new country file would
// (the allowlist itself is fixed at startup).
import { readFileSync, readdirSync, statSync } from "node:fs";

const DIR = new URL("./web/src/data/retail/", import.meta.url);

// Largest shipped retail file is ~6.7KB; 256KB leaves ample growth room
// while bounding what one file can make the process read and parse.
export const LOCAL_FILE_MAX_BYTES = 256 * 1024;

// Depth bound for stripEvidence: shipped files nest ~4 deep. An unbounded
// recursion let one deeply nested (yet under the byte cap) file overflow
// the stack at preload; the RangeError was swallowed and the country's
// whole dataset silently became null. Past the bound the branch is cut to
// null and the rest of the dataset survives.
const STRIP_MAX_DEPTH = 32;

function stripEvidence(v, depth = 0) {
  if (Array.isArray(v)) {
    if (depth >= STRIP_MAX_DEPTH) return null;
    return Object.freeze(v.map((x) => stripEvidence(x, depth + 1)));
  }
  if (v && typeof v === "object") {
    if (depth >= STRIP_MAX_DEPTH) return null;
    const o = {};
    for (const [k, x] of Object.entries(v)) if (k !== "quote" && k !== "__proto__") o[k] = stripEvidence(x, depth + 1);
    return Object.freeze(o);
  }
  return v;
}

// A malformed cap must neither disable the bound (Infinity: one oversized
// file read+parsed whole) nor empty the dataset (NaN/string: size <= NaN
// is false for every file). Only a finite positive number is a cap;
// anything else falls back to the documented default.
const capBytesOf = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : LOCAL_FILE_MAX_BYTES);

// Coverage fields are public shape: bounded string or null, never whatever
// structure a malformed file happened to carry.
const shortStr = (v) => (typeof v === "string" && v ? v.slice(0, 64) : null);

// Injectable fs seams (readFile/readdir/stat) exist so tests can count sync
// reads and exercise the caps against a fixture dataset; production uses the
// defaults. `preload: false` + a cacheMax below the allowlist size trades
// request-path reloads for a smaller footprint and is not used in production.
export function createLocalData({
  dir = DIR,
  cacheMax,
  fileMaxBytes = LOCAL_FILE_MAX_BYTES,
  readFile = readFileSync,
  readdir = readdirSync,
  stat = statSync,
  preload = true,
} = {}) {
  let countries = [];
  try { countries = readdir(dir).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort(); }
  catch { countries = []; }
  const allow = new Set(countries);
  const cap = Number.isInteger(cacheMax) && cacheMax >= 1 ? cacheMax : countries.length;
  const fileCap = capBytesOf(fileMaxBytes);
  const cache = new Map();

  function load(cc) {
    // Only a real string can name a country; String() on junk
    // (Object.create(null), a throwing toString) must not throw here.
    if (typeof cc !== "string") return null;
    cc = cc.toUpperCase();
    if (!allow.has(cc)) return null;
    if (cache.has(cc)) {
      const hit = cache.get(cc);
      cache.delete(cc); cache.set(cc, hit); // LRU touch
      return hit;
    }
    let d = null;
    try {
      const file = new URL(`${cc}.json`, dir);
      if (stat(file).size <= fileCap) {
        const raw = JSON.parse(readFile(file, "utf8"));
        if (raw && (raw.gold || raw.silver)) d = stripEvidence(raw);
      }
    } catch { d = null; }
    if (cap >= 1) {
      cache.set(cc, d);
      while (cache.size > cap) cache.delete(cache.keys().next().value);
    }
    return d;
  }

  function coverage() {
    return countries.map((cc) => { const d = load(cc); return d ? { country: cc, verifiedAt: shortStr(d.verifiedAt), confidence: shortStr(d.confidence), metals: ["gold", "silver"].filter((m) => d[m]) } : null; }).filter(Boolean);
  }

  if (preload) for (const cc of countries) load(cc);

  return { countries: Object.freeze(countries), load, coverage, cacheSize: () => cache.size, cacheMax: cap };
}

const shipped = createLocalData();

export const LOCAL_COUNTRIES = shipped.countries;
// The cap covers the whole allowlist, so preload never evicts and no load
// after startup touches the disk.
export const LOCAL_CACHE_MAX = shipped.cacheMax;
export const loadLocalCountry = shipped.load;
export const localCoverage = shipped.coverage;
