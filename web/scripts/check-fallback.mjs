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
// Comments are stripped before parsing: a commented-out FALLBACK_AS_OF
// stamp or rates table must not satisfy the guard for the live code.
const fail = (msg) => { console.error(`check-fallback: FAIL — ${msg}`); process.exit(1); };
let raw;
try { raw = fs.readFileSync(apiPath, "utf-8"); }
catch { fail(`api.ts unreadable at ${apiPath} — the fallback snapshot cannot be checked`); }
const src = raw
  .replace(/\/\*[^]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

// 145: the stamp must be the one real declaration, anchored at line start.
// A bare /FALLBACK_AS_OF = "..."/ scan took the first match anywhere — a
// trailing comment, a string literal, or a duplicate fresh declaration
// ahead of the real (old) stamp satisfied the age leg for a stale table.
const stamps = [...src.matchAll(/^export const FALLBACK_AS_OF\s*=\s*"(\d{4}-\d{2}-\d{2})"\s*;/gm)];
if (stamps.length !== 1) fail(`expected exactly one exported FALLBACK_AS_OF declaration in api.ts, found ${stamps.length} — the fallback snapshot must carry one as-of date`);
const asOfMatch = stamps[0];
const asOf = asOfMatch[1];
{ // calendar-valid, not merely regex-shaped ("2026-02-30" rolls to Mar 2)
  const [y, m, d] = asOf.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d)
    fail(`FALLBACK_AS_OF ${asOf} is not a valid calendar date`);
}
const ageDays = Math.floor((Date.now() - Date.parse(`${asOf}T00:00:00Z`)) / 864e5);
if (!(ageDays >= 0)) fail(`FALLBACK_AS_OF ${asOf} is in the future`);
// Early warning, not a failure: drift is continuous, so the hard band
// alone means the first signal is a blocked publish (AUD crossed 2% and
// stopped the 2026-12-18 world publish). Warn from half the band / 30 days
// so any CI or build log flags the coming re-snapshot while there is time.
if (ageDays > 30) console.warn(`check-fallback: WARN — snapshot is ${ageDays}d old (limit ${MAX_AGE_DAYS}d); re-snapshot soon: node scripts/resnapshot-fallback.mjs`);
if (ageDays > MAX_AGE_DAYS) fail(`fallback snapshot is ${ageDays} days old (as of ${asOf}, limit ${MAX_AGE_DAYS}) — re-snapshot FALLBACK in web/src/lib/api.ts from the live /api/rates table and bump FALLBACK_AS_OF`);

// 145: anchor on the FALLBACK declaration itself. indexOf("const FALLBACK")
// matched the FALLBACK_AS_OF line above it, so the rates scan started
// before FALLBACK and read the first rates object anywhere after the
// stamp — a decoy table ahead of a truncated FALLBACK passed the floor.
const fbMatch = /^const FALLBACK(?::\s*Data)?\s*=\s*\{/m.exec(src);
if (!fbMatch) fail("const FALLBACK declaration not found in api.ts");
const ratesMatch = /rates:\s*\{([^}]*)\}/.exec(src.slice(fbMatch.index));
if (!ratesMatch) fail("FALLBACK.rates object not found in api.ts");
const fallback = {};
// Strict tokens: the old [\d.]+ scan parsed "1.2.3" as NaN, and NaN
// deviation comparisons are all false, so a malformed rate passed the
// band check; "1e2" was silently truncated to 1; duplicates overwrote.
// 145: full consumption — every comma-separated entry must be exactly
// CODE: number. The token scan silently ignored anything else (a
// lowercase code, a spread, a quoted/computed key, bare garbage), so
// entries the guard never saw could carry unchecked rates.
for (const entry of ratesMatch[1].split(",")) {
  const e = entry.trim();
  if (!e) continue;
  const m = /^([A-Z]{3})\s*:\s*(\S+)$/.exec(e);
  if (!m) fail(`FALLBACK.rates entry "${e.slice(0, 60)}" is not a plain CODE: number pair`);
  if (!/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(m[2]) || !(Number(m[2]) > 0) || !Number.isFinite(Number(m[2])))
    fail(`FALLBACK rate ${m[1]}: "${m[2]}" is not a positive finite number`);
  if (m[1] in fallback) fail(`FALLBACK rate ${m[1]} is declared twice`);
  fallback[m[1]] = Number(m[2]);
}
const codes = Object.keys(fallback);
if (codes.length < 20) fail(`only ${codes.length} fallback rates parsed — the table looks truncated`);

const apiBase = process.env.PUBLIC_API_URL || "https://goldenprice-backend.onrender.com";
const liveUrl = process.env.FALLBACK_RATES_URL || `${apiBase}/api/rates`;
let live = null;
try {
  const r = await fetch(liveUrl, { signal: AbortSignal.timeout(20000) });
  if (r.ok && r.body) {
    // 145: streamed cap — r.json() buffered an unbounded body from the
    // rates endpoint into the build. The real table is a few KB; past
    // 1 MiB the deviation leg is skipped like an unreachable table
    // (age leg + getData()'s own refusal still guard the build).
    const chunks = [];
    let total = 0;
    for await (const chunk of r.body) {
      total += chunk.length;
      if (total > 1024 * 1024) throw new Error("live rates body over 1 MiB cap");
      chunks.push(chunk);
    }
    const j = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
    if (j && j.rates && typeof j.rates === "object" && !Array.isArray(j.rates)
      && typeof j.rates.EUR === "number" && Number.isFinite(j.rates.EUR) && j.rates.EUR > 0) live = j.rates;
  }
} catch {}
if (!live) {
  console.warn(`check-fallback: WARN — live rate table unreachable at ${liveUrl}; deviation check skipped (age check passed: snapshot ${ageDays}d old, limit ${MAX_AGE_DAYS}d). getData() already fails the build when the backend is down, so no stale table can be baked by this build.`);
  process.exit(0);
}
const bad = [];
for (const [cur, val] of Object.entries(fallback)) {
  const ref = live[cur];
  if (!(typeof ref === "number" && Number.isFinite(ref) && ref > 0)) { bad.push(`${cur}: missing or invalid in the live table`); continue; }
  const band = BAND_WIDE[cur] ?? BAND_DEFAULT;
  const dev = Math.abs(val - ref) / ref;
  if (dev > band / 2 && dev <= band) console.warn(`check-fallback: WARN — ${cur} fallback ${val} vs live ${ref} = ${(dev * 100).toFixed(1)}% off, past half its ${(band * 100).toFixed(0)}% band; re-snapshot soon: node scripts/resnapshot-fallback.mjs`);
  if (dev > band) bad.push(`${cur}: fallback ${val} vs live ${ref} = ${(dev * 100).toFixed(1)}% off (band ${(band * 100).toFixed(0)}%)`);
}
if (bad.length) fail(`fallback snapshot deviates from the live table:\n  - ${bad.join("\n  - ")}\nRun: node scripts/resnapshot-fallback.mjs (rewrites FALLBACK rates + FALLBACK_AS_OF from the live table), review the diff, and commit it.`);
console.log(`check-fallback: OK — ${codes.length} fallback rates within band of the live table; snapshot ${ageDays}d old (limit ${MAX_AGE_DAYS}d, as of ${asOf}).`);
