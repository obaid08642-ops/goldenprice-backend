import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateFxTable } from "../fx-table.js";

const table = (over = {}) => {
  const t = { USD: 1, EUR: 0.92, EGP: 53.45, SAR: 3.75, AED: 3.6725, KWD: 0.3094, IRR: 2041445.72 };
  for (let i = 0; i < 160; i++) t["X" + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))] = 2 + i;
  return { ...t, ...over };
};

test("IRR above 1e6 no longer rejects the whole table (live 2026-12-31)", () => {
  const v = validateFxTable(table(), null);
  assert.equal(v.ok, true);
  assert.equal(v.rates.IRR, 2041445.72);
  assert.deepEqual(v.dropped, []);
});

test("one bad non-critical currency is dropped, table still accepted", () => {
  const v = validateFxTable(table({ JPY: "150", CHF: -0.9, SEK: 1e12 }), null);
  assert.equal(v.ok, true);
  assert.equal(v.rates.JPY, undefined);
  assert.deepEqual(v.dropped.sort(), ["bad-rate:CHF", "bad-rate:JPY", "out-of-band:SEK"]);
});

test("bad critical currency still holds the table", () => {
  for (const over of [{ EGP: "53" }, { EUR: -1 }, { EGP: 1e12 }]) {
    const v = validateFxTable(table(over), null);
    assert.equal(v.ok, false, JSON.stringify(over));
    assert.equal(v.rates, null);
  }
});

test("mass corruption still holds (>10% dropped)", () => {
  const t = table();
  Object.keys(t).slice(10, 40).forEach((k) => { t[k] = "x"; });
  assert.equal(validateFxTable(t, null).ok, false);
});

test("durable KV persistence, fallback source, backoff retry, health age wired", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.match(src, /FX_KV_KEY = "fx_rates_table"/);
  assert.match(src, /kvSet\(FX_KV_KEY, JSON\.stringify\(cache\.fxRates\)\)/);
  assert.match(src, /loadFxFromKv\(\)\.then\(\(\) => updateRates\(\)\)/);
  assert.match(src, /currency-api-cdn/);
  assert.match(src, /scheduleFxRetry\(\)/);
  assert.match(src, /const rates = \{ ready: !!RATES\.updated/);
  // honest timestamp: restored table keeps its source updated stamp
  assert.match(src, /updated: saved\.updated/);
});
