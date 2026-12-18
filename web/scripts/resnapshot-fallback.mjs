#!/usr/bin/env node
// Re-snapshot the FALLBACK rate table in web/src/lib/api.ts from the live
// /api/rates table and bump FALLBACK_AS_OF to today (UTC). This is the
// one-command fix check-fallback.mjs asks for when a rate drifts past its
// band or the snapshot ages out — drift is continuous (AUD crossed the 2%
// band and blocked the 2026-12-18 world publish), so the remedy must be
// mechanical, not a hand edit. Only the rates line and the stamp are
// rewritten; the items sample and all surrounding code are untouched.
// The existing currency set and order are preserved: a code missing from
// the live table aborts the rewrite instead of silently dropping it.
// Usage (from web/): node scripts/resnapshot-fallback.mjs [--dry-run]
// Env: FALLBACK_RATES_URL — override the live table URL (used by tests).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dryRun = process.argv.includes("--dry-run");
const apiPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "api.ts");
const src = fs.readFileSync(apiPath, "utf-8");

const fbIdx = src.indexOf("const FALLBACK");
if (fbIdx < 0) { console.error("resnapshot-fallback: const FALLBACK not found in api.ts"); process.exit(1); }
const ratesMatch = /rates:\s*\{([^}]*)\}/.exec(src.slice(fbIdx));
if (!ratesMatch) { console.error("resnapshot-fallback: FALLBACK.rates object not found in api.ts"); process.exit(1); }
const codes = [...ratesMatch[1].matchAll(/([A-Z]{3})\s*:/g)].map((m) => m[1]);
if (codes.length < 20) { console.error(`resnapshot-fallback: only ${codes.length} fallback rates parsed — table looks truncated, refusing`); process.exit(1); }

const apiBase = process.env.PUBLIC_API_URL || "https://goldenprice-backend.onrender.com";
const liveUrl = process.env.FALLBACK_RATES_URL || `${apiBase}/api/rates`;
let live = null;
try {
  const r = await fetch(liveUrl, { signal: AbortSignal.timeout(20000) });
  if (r.ok) { const j = await r.json(); if (j && j.rates && j.rates.EUR) live = j.rates; }
} catch {}
if (!live) { console.error(`resnapshot-fallback: live rate table unreachable at ${liveUrl} — nothing written`); process.exit(1); }

const missing = codes.filter((c) => !(typeof live[c] === "number" && Number.isFinite(live[c]) && live[c] > 0));
if (missing.length) { console.error(`resnapshot-fallback: live table missing/invalid for ${missing.join(", ")} — nothing written`); process.exit(1); }

// Match the existing table's precision style: up to 4 decimals, trailing
// zeros trimmed (the guard only needs the value inside its band).
const fmt = (v) => String(Number(v.toFixed(4)));
const ratesLine = `rates: { ${codes.map((c) => `${c}: ${fmt(live[c])}`).join(", ")} }`;
const today = new Date().toISOString().slice(0, 10);
let out = src.slice(0, fbIdx) + src.slice(fbIdx).replace(/rates:\s*\{[^}]*\}/, ratesLine);
if (!/FALLBACK_AS_OF\s*=\s*"\d{4}-\d{2}-\d{2}"/.test(out)) { console.error("resnapshot-fallback: FALLBACK_AS_OF stamp not found — nothing written"); process.exit(1); }
out = out.replace(/FALLBACK_AS_OF\s*=\s*"\d{4}-\d{2}-\d{2}"/, `FALLBACK_AS_OF = "${today}"`);
if (dryRun) { console.log(`resnapshot-fallback: dry run — would write ${codes.length} rates from ${liveUrl}, FALLBACK_AS_OF = ${today}\n${ratesLine}`); process.exit(0); }
fs.writeFileSync(apiPath, out);
console.log(`resnapshot-fallback: wrote ${codes.length} rates from ${liveUrl}; FALLBACK_AS_OF = ${today}. Review the diff, then run: node scripts/check-fallback.mjs`);
