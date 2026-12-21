import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeIndustrial } from "../sources.js";

test("tonne metal quoted per lb is converted, uranium per tonne is converted", () => {
  const out = mergeIndustrial(
    { NICKEL: { price: 8, cur: "USD", unit: "Lbs" }, URANIUM: { price: 176368, cur: "USD", unit: "T" } },
    {}, {},
  );
  assert.ok(Math.abs(out.NICKEL.price - 8 * 2204.6226218) < 1e-6);
  assert.ok(Math.abs(out.URANIUM.price - 176368 / 2204.6226218) < 1e-9);
});

test("canonical units pass through unchanged", () => {
  const out = mergeIndustrial(
    { ZINC: { price: 3000, cur: "USD", unit: "T" }, URANIUM: { price: 80, cur: "USD", unit: "Lbs" } },
    {}, {},
  );
  assert.equal(out.ZINC.price, 3000);
  assert.equal(out.URANIUM.price, 80);
});

test("zero/non-finite/string prices and poisoned CNY rate are dropped, LME fallback kept", () => {
  const out = mergeIndustrial(
    {
      NICKEL: { price: 0, cur: "USD", unit: "T" },
      ZINC: { price: Infinity, cur: "USD", unit: "T" },
      LEAD: { price: "2000", cur: "USD", unit: "T" },
      TIN: { price: 200000, cur: "CNY", unit: "T" },
      COBALT: { price: 30000, cur: "EUR", unit: "T" },
      LITHIUM: { price: 10000, cur: "USD", unit: "kg" },
    },
    { NICKEL: 17000, ZINC: 0, LEAD: NaN },
    { CNY: 0 },
  );
  assert.deepEqual(out, { NICKEL: { price: 17000, src: "lme:westmetall" } });
});

test("valid CNY conversion and >12% cross-check still apply", () => {
  const ok = mergeIndustrial({ STEEL: { price: 7200, cur: "CNY", unit: "T" } }, {}, { CNY: 7.2 });
  assert.equal(ok.STEEL.price, 1000);
  const bad = mergeIndustrial({ NICKEL: { price: 100, cur: "USD", unit: "T" } }, { NICKEL: 17000 }, {});
  assert.deepEqual(bad, {});
});
