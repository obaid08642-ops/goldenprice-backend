import { test } from "node:test";
import assert from "node:assert/strict";
import { karatConvert, savingsPlan, finenessOfKarat } from "../src/lib/tools-math.js";
import { toolsStrings } from "../src/data/tools.ts";

test("karat converter: 10g 21K pure/alloy/equivalents", () => {
  const r = karatConvert({ grams: 10, fromKarat: 21 });
  assert.equal(r.pureGrams, 8.75);
  assert.equal(r.alloyGrams, 1.25);
  assert.equal(r.finenessPermille, 875);
  const e18 = r.equivalents.find((e) => e.karat === 18);
  assert.ok(Math.abs(e18.grams - 11.6667) < 0.001);
  assert.equal(r.equivalents.length, 6);
});

test("karat converter: fineness stamp wins, invalid rejected", () => {
  const r = karatConvert({ grams: 10, fromKarat: 24, fromFinenessPermille: 750 });
  assert.equal(r.karat, 18);
  assert.equal(karatConvert({ grams: 0, fromKarat: 21 }), null);
  assert.equal(karatConvert({ grams: 10, fromKarat: 25 }), null);
  assert.equal(karatConvert({ grams: 10, fromFinenessPermille: 1001 }), null);
  assert.equal(karatConvert({ grams: "x", fromKarat: 21 }), null);
  assert.equal(finenessOfKarat(24), 1);
});

test("savings planner: FAQ example and scenarios", () => {
  const r = savingsPlan({ targetGrams: 50, currentGrams: 0, pricePerGram: 100, monthlyAmount: 250 });
  assert.equal(r.remainingCost, 5000);
  assert.equal(r.months, 20);
  assert.equal(r.gramsPerMonth, 2.5);
  assert.deepEqual(r.scenarios.map((x) => x.pct), [-20, -10, 0, 10, 20]);
  assert.equal(r.scenarios[4].remainingCost, 6000);
  assert.equal(r.scenarios[4].months, 24);
});

test("savings planner: deadline, already-held, invalid", () => {
  const r = savingsPlan({ targetGrams: 50, currentGrams: 10, pricePerGram: 100, monthsWanted: 16 });
  assert.equal(r.remainingGrams, 40);
  assert.equal(r.requiredMonthly, 250);
  assert.equal(r.months, null);
  assert.equal(savingsPlan({ targetGrams: 10, currentGrams: 12, pricePerGram: 100, monthlyAmount: 50 }).months, 0);
  assert.equal(savingsPlan({ targetGrams: 50, pricePerGram: 0 }), null);
  assert.equal(savingsPlan({ targetGrams: 50, pricePerGram: 100, monthsWanted: 1.5 }), null);
  assert.equal(savingsPlan({ targetGrams: 50, pricePerGram: 100, monthlyAmount: -5 }), null);
});

test("tools strings: ar present, unknown lang falls back to en", () => {
  assert.match(toolsStrings("ar").karat.title, /محول/);
  assert.match(toolsStrings("ar").savings.title, /الادخار/);
  assert.equal(toolsStrings("fr").karat.title, toolsStrings("en").karat.title);
  assert.equal(toolsStrings("en").karat.faq.length, 3);
  assert.equal(toolsStrings("ar").savings.faq.length, 3);
});
