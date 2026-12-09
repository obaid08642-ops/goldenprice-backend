#!/usr/bin/env node
// Guard: the hard-coded FALLBACK sample in web/src/lib/api.ts must never
// drift silently away from reality. getData() already refuses to serve it
// when the backend is unreachable (it throws, failing the build), but the
// table remains in the codebase as a typed sample of last resort — and the
// 2026-12-09 integrity audit found it carrying a pre-devaluation IQD rate
// and a TRY rate 33% off live. This checker keeps it honest:
//   1. Age — FALLBACK_AS_OF may not be older than MAX_AGE_DAYS.
//   2. Deviation — when the live rate table is reachable, every fallback
//      rate must sit within its band of the live value (BAND_DEFAULT for
//      majors/managed currencies, BAND_WIDE for the high-inflation floats
//      whose normal monthly drift exceeds the default band).
// A failure names each offending currency and its deviation; the fix is to
// re-snapshot FALLBACK from the live /api/rates table and bump
// FALLBACK_AS_OF. If the live table is unreachable only the age leg runs
// (with a loud warning) — no hole opens, because getData() independently
// fails the build whenever the backend is down.
// Usage: node scripts/check-fallback.mjs [path-to-api.ts]
// Env:   FALLBACK_RATES_URL — override the live table URL (used by tests).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_AGE_DAYS = 45;
const BAND_DEFAULT = 0.02;
const BAND_WIDE = { ARS: 0.1, NGN: 0.1, RUB: 0.1 };

const apiPath = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "api.ts");
const src = fs.readFileSync(apiPath, "utf-8");
const fail = (msg) => { console.error(`check-fallback: FAIL — ${msg}`); process.exit(1); };

const asOfMatch = /FALLBACK_AS_OF\s*=\s*"(\d{4}-\d{2}-\d{2})"/.exec(src);
if (!asOfMatch) fail("FALLBACK_AS_OF stamp not found in api.ts — the fallback snapshot must carry its as-of date");
const asOf = asOfMatch[1];
const ageDays = Math.floor((Date.now() - Date.parse(`${asOf}T00:00:00Z`)) / 864e5);
if (!(ageDays >= 0)) fail(`FALLBACK_AS_OF ${asOf} is in the future`);
if (ageDays > MAX_AGE_DAYS) fail(`fallback snapshot is ${ageDays} days old (as of ${asOf}, limit ${MAX_AGE_DAYS}) — re-snapshot FALLBACK in web/src/lib/api.ts from the live /api/rates table and bump FALLBACK_AS_OF`);

const fbIdx = src.indexOf("const FALLBACK");
if (fbIdx < 0) fail("const FALLBACK not found in api.ts");
const ratesMatch = /rates:\s*\{([^}]*)\}/.exec(src.slice(fbIdx));
if (!ratesMatch) fail("FALLBACK.rates object not found in api.ts");
const fallback = {};
for (const m of ratesMatch[1].matchAll(/([A-Z]{3})\s*:\s*([\d.]+)/g)) fallback[m[1]] = Number(m[2]);
const codes = Object.keys(fallback);
if (codes.length < 20) fail(`only ${codes.length} fallback rates parsed — the table looks truncated`);

const apiBase = process.env.PUBLIC_API_URL || "https://goldenprice-backend.onrender.com";
const liveUrl = process.env.FALLBACK_RATES_URL || `${apiBase}/api/rates`;
let live = null;
try {
  const r = await fetch(liveUrl, { signal: AbortSignal.timeout(20000) });
  if (r.ok) { const j = await r.json(); if (j && j.rates && j.rates.EUR) live = j.rates; }
} catch {}
if (!live) {
  console.warn(`check-fallback: WARN — live rate table unreachable at ${liveUrl}; deviation check skipped (age check passed: snapshot ${ageDays}d old, limit ${MAX_AGE_DAYS}d). getData() already fails the build when the backend is down, so no stale table can be baked by this build.`);
  process.exit(0);
}
const bad = [];
for (const [cur, val] of Object.entries(fallback)) {
  const ref = live[cur];
  if (!ref) { bad.push(`${cur}: missing from the live table`); continue; }
  const band = BAND_WIDE[cur] ?? BAND_DEFAULT;
  const dev = Math.abs(val - ref) / ref;
  if (dev > band) bad.push(`${cur}: fallback ${val} vs live ${ref} = ${(dev * 100).toFixed(1)}% off (band ${(band * 100).toFixed(0)}%)`);
}
if (bad.length) fail(`fallback snapshot deviates from the live table:\n  - ${bad.join("\n  - ")}\nRe-snapshot FALLBACK in web/src/lib/api.ts from ${liveUrl} and bump FALLBACK_AS_OF.`);
console.log(`check-fallback: OK — ${codes.length} fallback rates within band of the live table; snapshot ${ageDays}d old (limit ${MAX_AGE_DAYS}d, as of ${asOf}).`);
