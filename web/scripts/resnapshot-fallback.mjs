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
//
// 149 hardening: this tool rewrites source code, so every anchor is
// strict — exactly one exported stamp and one FALLBACK declaration, both
// anchored at line start (a comment/string/decoy earlier in the file can
// no longer be rewritten instead of the real table), every existing rates
// entry must parse as CODE: number (spread/lowercase/quoted/computed/
// garbage entries abort instead of being silently dropped from the new
// table), the live body is streamed under a 1MiB cap (r.json() buffered
// unbounded), live values must format to a non-zero literal (toFixed(4)
// turned a 0.00004 rate into 0), and the write is atomic tmp+rename so a
// failed write never leaves a half-rewritten api.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const fail = (msg) => { console.error(`resnapshot-fallback: ${msg}`); process.exit(1); };

const args = process.argv.slice(2);
if (args.some((a) => a !== "--dry-run") || args.length > 1) {
  fail(`unknown argument(s): ${args.join(" ")} — usage: node scripts/resnapshot-fallback.mjs [--dry-run]`);
}
const dryRun = args.includes("--dry-run");

const apiPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "lib", "api.ts");
let src;
try {
  const st = fs.lstatSync(apiPath);
  if (!st.isFile()) fail("api.ts is not a regular file — nothing written");
  src = fs.readFileSync(apiPath, "utf-8");
} catch (e) {
  if (e && e.code) fail(`api.ts unreadable (${e.code}) — nothing written`);
  throw e;
}

// Exactly one anchored stamp and one anchored FALLBACK declaration.
const stampRe = /^export const FALLBACK_AS_OF = "(\d{4}-\d{2}-\d{2})";$/gm;
const stamps = [...src.matchAll(stampRe)];
if (stamps.length !== 1) fail(`expected exactly one exported FALLBACK_AS_OF stamp, found ${stamps.length} — nothing written`);
const fbRe = /^const FALLBACK(?:: [^=]+)? = \{$/gm;
const fbs = [...src.matchAll(fbRe)];
if (fbs.length !== 1) fail(`expected exactly one const FALLBACK declaration, found ${fbs.length} — nothing written`);
const fbIdx = fbs[0].index;

// The rates table is the first anchored rates line inside FALLBACK, and
// every entry in it must parse — an unparseable entry would otherwise be
// silently dropped from the rewritten table.
const ratesRe = /^(\s*)rates: \{([^}]*)\},?$/m;
const ratesMatch = ratesRe.exec(src.slice(fbIdx));
if (!ratesMatch) fail("FALLBACK.rates object not found in api.ts — nothing written");
const codes = [];
const seen = new Set();
for (const rawEntry of ratesMatch[2].split(",")) {
  const entry = rawEntry.trim();
  if (!entry) continue;
  const m = /^([A-Z]{3}): (\d+(?:\.\d+)?)$/.exec(entry);
  if (!m) fail(`unparseable FALLBACK.rates entry ${JSON.stringify(entry)} — refusing to drop it silently, nothing written`);
  if (seen.has(m[1])) fail(`duplicate FALLBACK.rates code ${m[1]} — nothing written`);
  seen.add(m[1]);
  codes.push(m[1]);
}
if (codes.length < 20) fail(`only ${codes.length} fallback rates parsed — table looks truncated, refusing`);

const apiBase = process.env.PUBLIC_API_URL || "https://goldenprice-backend.onrender.com";
const liveUrl = process.env.FALLBACK_RATES_URL || `${apiBase}/api/rates`;
let parsedUrl;
try { parsedUrl = new URL(liveUrl); } catch { fail(`live rate table URL is not a valid URL — nothing written`); }
const loopback = ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname);
if (parsedUrl.username || parsedUrl.password) fail("live rate table URL must not carry credentials — nothing written");
if (parsedUrl.protocol !== "https:" && !(loopback && parsedUrl.protocol === "http:")) {
  fail("live rate table URL must be https (http only for loopback tests) — nothing written");
}

const MAX_BODY = 1024 * 1024;
let live = null;
try {
  const r = await fetch(liveUrl, { signal: AbortSignal.timeout(20000), redirect: "error" });
  if (r.ok && r.body) {
    const reader = r.body.getReader();
    const chunks = [];
    let total = 0, over = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) { over = true; await reader.cancel().catch(() => {}); break; }
      chunks.push(value);
    }
    if (!over) {
      const j = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
      if (j && typeof j === "object" && !Array.isArray(j) &&
          j.rates && typeof j.rates === "object" && !Array.isArray(j.rates) &&
          typeof j.rates.EUR === "number" && Number.isFinite(j.rates.EUR) && j.rates.EUR > 0) {
        live = j.rates;
      }
    }
  }
} catch {}
if (!live) fail(`live rate table unreachable or invalid at ${liveUrl} — nothing written`);

const missing = codes.filter((c) => !(Object.hasOwn(live, c) && typeof live[c] === "number" && Number.isFinite(live[c]) && live[c] > 0 && live[c] <= 1e7));
if (missing.length) fail(`live table missing/invalid for ${missing.join(", ")} — nothing written`);

// Match the existing table's precision style: up to 4 decimals, trailing
// zeros trimmed (the guard only needs the value inside its band). Small
// rates keep enough decimals to stay non-zero instead of rounding to 0.
const fmt = (v) => {
  const s = v >= 0.0001 ? String(Number(v.toFixed(4))) : v.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  return s;
};
for (const c of codes) {
  if (!(Number(fmt(live[c])) > 0)) fail(`live rate for ${c} formats to zero — nothing written`);
}
const ratesLine = `${ratesMatch[1]}rates: { ${codes.map((c) => `${c}: ${fmt(live[c])}`).join(", ")} },`;
const today = new Date().toISOString().slice(0, 10);

// Splice only the two anchored spans; everything else byte-identical.
const ratesStart = fbIdx + ratesMatch.index;
const ratesEnd = ratesStart + ratesMatch[0].length;
let out = src.slice(0, ratesStart) + ratesLine + src.slice(ratesEnd);
const stamp = [...out.matchAll(stampRe)];
if (stamp.length !== 1) fail("FALLBACK_AS_OF stamp lost during rewrite — nothing written");
out = out.slice(0, stamp[0].index) + `export const FALLBACK_AS_OF = "${today}";` +
      out.slice(stamp[0].index + stamp[0][0].length);

if (dryRun) { console.log(`resnapshot-fallback: dry run — would write ${codes.length} rates from ${liveUrl}, FALLBACK_AS_OF = ${today}\n${ratesLine.trim()}`); process.exit(0); }
const tmpPath = `${apiPath}.tmp-${process.pid}`;
try {
  fs.writeFileSync(tmpPath, out);
  fs.renameSync(tmpPath, apiPath);
} catch (e) {
  try { fs.unlinkSync(tmpPath); } catch {}
  fail(`write failed (${(e && e.code) || "error"}) — api.ts unchanged`);
}
console.log(`resnapshot-fallback: wrote ${codes.length} rates from ${liveUrl}; FALLBACK_AS_OF = ${today}. Review the diff, then run: node scripts/check-fallback.mjs`);
