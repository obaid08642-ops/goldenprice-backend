// FX pair display precision on web pages (audit 2026-12-25): digitsFor
// cut to 2 decimals exactly at v >= 1, so USD/CHF 0.8641 kept 4dp while
// EUR/USD 1.06781 printed "1.07" and GBP/USD "1.28" — the pip digits an
// FX quote is read by were hidden on every page using fmt() without an
// explicit digits argument. [1, 10) is now 4dp, continuous with just
// below parity; >= 10 (USD/EGP, local gold) and >= 100000 are unchanged.
// The currencies board mirrors digitsFor inline for its 60s poll; that
// copy must move in lockstep or the poll would re-round the SSR cells.
// Run: node tests/fx-web-precision.test.mjs [path-to-format.ts] [path-to-currencies.astro]
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const formatPath = process.argv[2] ?? new URL("../web/src/lib/format.ts", import.meta.url).pathname;
const currenciesPath = process.argv[3] ?? new URL("../web/src/pages/[lang]/currencies.astro", import.meta.url).pathname;

// Same harness as combined123: format.ts imports "../data/languages"
// extensionless (Astro-resolved), so rewrite that one import to a stub.
const src = readFileSync(formatPath, "utf8")
  .replace(/^import .*$/m, "const bcpOf = (l) => l; type Lang = string;");
const dir = mkdtempSync(join(tmpdir(), "fxprec-"));
const file = join(dir, "format.mts");
writeFileSync(file, src);
const { fmt, pct, digitsFor } = await import(file);

// The live defect, fixed: pairs at/above parity keep 4dp.
assert.equal(fmt("en", 1.06781), "1.0678");   // EUR/USD (was "1.07")
assert.equal(fmt("en", 1.28456), "1.2846");   // GBP/USD (was "1.28")
assert.equal(fmt("en", 1), "1.0000");         // parity itself
assert.equal(fmt("en", 9.87654), "9.8765");   // top of the pair band
assert.equal(fmt("en", 3.25123), "3.2512");   // KWD/USD-class quote
// Just below parity: unchanged, now continuous with above.
assert.equal(fmt("en", 0.86412), "0.8641");   // USD/CHF
assert.equal(fmt("en", 0.9596), "0.9596");    // 52-week low quoted live
assert.equal(fmt("en", 0.0000238), "0.00002380"); // tiny rate, adaptive
// >= 10 untouched: large local-currency / gold figures keep 2dp, huge 0dp.
assert.equal(fmt("en", 10.123), "10.12");
assert.equal(fmt("en", 47.123), "47.12");     // USD/EGP-class rate
assert.equal(fmt("en", 6500.123), "6,500.12"); // local gold gram
assert.equal(fmt("en", 3636.89), "3,636.89");  // gold ounce USD
assert.equal(fmt("en", 123456.7), "123,457");
// Explicit digits and pct are caller decisions, never overridden.
assert.equal(fmt("en", 1.06781, 2), "1.07");
assert.equal(fmt("en", 1.06781, 0), "1");
assert.equal(fmt("en", 85.4, 0), "85");
assert.equal(pct("en", 1.234), "+1.23%");
assert.equal(fmt("en", null), "—");
// Band boundaries.
assert.equal(digitsFor(0.9999), 4);
assert.equal(digitsFor(1), 4);
assert.equal(digitsFor(9.999), 4);
assert.equal(digitsFor(10), 2);
assert.equal(digitsFor(99999), 2);
assert.equal(digitsFor(100000), 0);

// Currencies-board poll mirror must carry the same bands (no v >= 1 cut),
// and the converter amount echo must not gain pair precision ("1.0000").
const board = readFileSync(currenciesPath, "utf8");
assert.ok(!board.includes("v >= 1 ? 2"), "currencies mirror: old 2dp-at-parity cut gone");
assert.match(board, /v >= 100000 \? 0 : v >= 10 \? 2 : v >= 0\.0001/,
  "currencies mirror: same bands as format.ts digitsFor");
assert.match(board, /replace\("\{amount\}", fmt\(amt, Number\.isInteger\(amt\) \? 0 : 2\)\)/,
  "converter amount echo keeps input precision, not pair precision");

console.log("fx-web-precision: all checks passed");
