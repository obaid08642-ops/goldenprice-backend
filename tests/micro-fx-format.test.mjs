// Embed-card price format gate (gap scans 2026-12-24): micro prices
// must not print $0.00 and FX pairs near 1 keep 4dp.
// Run: node tests/micro-fx-format.test.mjs [path-to-server.js]
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const file = process.argv[2] ?? new URL("../server.js", import.meta.url).pathname;
const src = readFileSync(file, "utf8");
assert.ok(!src.includes('Number(v.price).toLocaleString("en-US", { maximumFractionDigits: 2 })'),
  "flat 2dp embed format gone");
const block = src.match(/const fmtPrice = \(p\) => \{[\s\S]*?\n  \};/);
assert.ok(block, "fmtPrice present");
const fmtPrice = new Function(`${block[0]}\nreturn fmtPrice;`)();

assert.equal(fmtPrice(3636.89), "3,636.89");       // gold unchanged
assert.equal(fmtPrice(48360.12), "48,360.12");     // BTC unchanged
assert.equal(fmtPrice(1.06781), "1.0678");         // EUR/USD 4dp
assert.equal(fmtPrice(0.86412), "0.86412");        // USD/CHF
assert.equal(fmtPrice(0.004465), "0.004465");      // VET
assert.equal(fmtPrice(0.000004123456), "0.00000412346"); // PEPE 6 sig figs
assert.equal(fmtPrice(0.000003187654), "0.00000318765"); // SHIB
assert.notEqual(fmtPrice(0.00000391), "0.00");
assert.equal(fmtPrice(0), "0");
assert.equal(fmtPrice(Number.NaN), "—");
console.log("micro-fx-format: all checks passed");
