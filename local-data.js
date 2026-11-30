// Local retail dataset: per-country gold/silver tax, duty, making-charge and bar-premium
// structure, verified against official sources — the same files the website renders from
// (web/src/data/retail/<CC>.json), read at runtime; the backend service ships the whole
// repo, so the files are present in production. Internal audit evidence (the verbatim
// `quote` fields inside sources) is stripped here and never leaves the server; the public
// source name, URL and summary stay, because named sourcing is the product's promise.
import { readFileSync, readdirSync } from "node:fs";

const DIR = new URL("./web/src/data/retail/", import.meta.url);
const cache = new Map();

export const LOCAL_COUNTRIES = (() => {
  try { return readdirSync(DIR).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort(); }
  catch { return []; }
})();

function stripEvidence(v) {
  if (Array.isArray(v)) return v.map(stripEvidence);
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) if (k !== "quote") o[k] = stripEvidence(x); return o; }
  return v;
}

export function loadLocalCountry(cc) {
  cc = String(cc || "").toUpperCase();
  if (!LOCAL_COUNTRIES.includes(cc)) return null;
  if (!cache.has(cc)) {
    let d = null;
    try { const raw = JSON.parse(readFileSync(new URL(`${cc}.json`, DIR), "utf8")); if (raw && (raw.gold || raw.silver)) d = stripEvidence(raw); } catch { d = null; }
    cache.set(cc, d);
  }
  return cache.get(cc);
}

export function localCoverage() {
  return LOCAL_COUNTRIES.map((cc) => { const d = loadLocalCountry(cc); return d ? { country: cc, verifiedAt: d.verifiedAt || null, confidence: d.confidence || null, metals: ["gold", "silver"].filter((m) => d[m]) } : null; }).filter(Boolean);
}
