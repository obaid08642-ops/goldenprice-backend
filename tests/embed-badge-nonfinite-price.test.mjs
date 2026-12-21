// Regression: gold-gram (converted / factor-estimate) and fuel
// (benchmark) fallbacks in buildBadgePayload returned a success
// payload with value NaN / Infinity / <= 0 when the spot price was
// non-finite, non-positive or non-numeric — rendering "NaN EGP",
// "∞ EGP" or a negative price on the public badge. The spot variant
// and the board/local-fuel paths in the same function already guard
// with Number.isFinite(value) && value > 0 and answer 503; these two
// fallbacks must do the same.
import test from "node:test";
import assert from "node:assert/strict";
import { buildBadgePayload } from "../embed-badge.js";

const GOLD = { sym: "GOLD", slug: "gold", kind: "precious", name: "Gold", pricing: "market", units: [{ key: "gram", f: 1 / 31.1035 }] };
const GAS = { sym: "GASOLINE", slug: "gasoline", kind: "energy", name: "Gasoline", pricing: "administered", units: [{ key: "gallon", f: 1 }] };
const rates = { USD: 1, EGP: 50, SAR: 3.75 };
const deps = (over = {}) => ({
  asset: GOLD, item: { price: 3110.35 }, rates,
  site: "https://radarprice.org", costsFuel: {}, goldPremium: {}, localFactors: {}, ...over,
});

test("gold-gram converted fallback rejects non-finite/non-positive spot prices", () => {
  for (const price of [NaN, Infinity, -Infinity, 0, -5, "abc"]) {
    const p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en" }, deps({ item: { price } }));
    assert.equal(p.status, 503, `price=${String(price)} must be 503, got value=${p.value} (${p.valueText})`);
  }
});

test("gold-gram factor-estimate path rejects a non-finite spot price", () => {
  const p = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en" }, deps({
    item: { price: NaN },
    localFactors: { EG: { goldGram: { factor: 1.035, date: "2026-12-10" } } },
  }));
  assert.equal(p.status, 503, `factor path must be 503, got value=${p.value} (${p.valueText})`);
});

test("fuel benchmark fallback rejects non-finite/non-positive spot prices", () => {
  for (const price of [NaN, Infinity, -Infinity, 0, -5, "abc"]) {
    const p = buildBadgePayload({ variant: "fuel", cc: "SA", lang: "en" }, deps({ asset: GAS, item: { price } }));
    assert.equal(p.status, 503, `price=${String(price)} must be 503, got value=${p.value} (${p.valueText})`);
  }
});

test("a negative FX rate cannot produce a negative badge value", () => {
  const g = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en" }, deps({ rates: { EGP: -50 } }));
  assert.equal(g.status, 503, `gold with negative rate must be 503, got ${g.valueText}`);
  const f = buildBadgePayload({ variant: "fuel", cc: "SA", lang: "en" }, deps({ asset: GAS, item: { price: 3 }, rates: { SAR: -3.75 } }));
  assert.equal(f.status, 503, `fuel with negative rate must be 503, got ${f.valueText}`);
});

test("valid prices still render on both fallbacks", () => {
  const g = buildBadgePayload({ variant: "gold-gram", cc: "EG", lang: "en", karat: 24 }, deps());
  assert.equal(g.basis, "converted");
  assert.equal(g.value, 100 * 50);
  const f = buildBadgePayload({ variant: "fuel", cc: "SA", lang: "en" }, deps({ asset: GAS, item: { price: 3.785411784 } }));
  assert.equal(f.basis, "benchmark");
  assert.equal(f.value, 3.75);
});
