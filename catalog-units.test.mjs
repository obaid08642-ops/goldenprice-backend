// Guard for the per-country default-unit maps (evidence batches in
// catalog.js). Run: node --test catalog-units.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BY_SLUG, COUNTRY_DEFAULT_UNIT, FUEL_UNIT_BY_COUNTRY,
  AGRI_TON_COUNTRIES, defaultUnitFor,
} from "./catalog.js";

test("evidence batch 4 (2026-12-12): precious gram promotions recorded", () => {
  for (const cc of ["SY", "PS", "IE", "SE", "NO", "FI", "BE", "GE"]) {
    assert.equal(COUNTRY_DEFAULT_UNIT[cc], "gram", cc);
    assert.equal(defaultUnitFor(cc, BY_SLUG.gold), "gram", cc);
  }
  // examined and deliberately NOT established (mithqal headline unit)
  assert.equal(COUNTRY_DEFAULT_UNIT.IQ, undefined);
});

test("evidence batch 4: fuel defaults (GU changes to gallon)", () => {
  assert.equal(FUEL_UNIT_BY_COUNTRY.GU, "gallon");
  assert.equal(defaultUnitFor("GU", BY_SLUG.gasoline), "gallon");
  for (const cc of ["PR", "JM", "TT"]) {
    assert.equal(FUEL_UNIT_BY_COUNTRY[cc], "litre", cc);
    assert.equal(defaultUnitFor(cc, BY_SLUG.gasoline), "litre", cc);
  }
});

test("evidence batch 4: GB agri opens per metric ton", () => {
  assert.ok(AGRI_TON_COUNTRIES.has("GB"));
  assert.equal(defaultUnitFor("GB", BY_SLUG.wheat), "ton");
});

test("every mapped default is an available unit for its asset class", () => {
  for (const [cc, unit] of Object.entries(COUNTRY_DEFAULT_UNIT))
    assert.ok(["gram", "ounce", "tola"].includes(unit), `${cc}:${unit}`);
  for (const [cc, unit] of Object.entries(FUEL_UNIT_BY_COUNTRY))
    assert.ok(["litre", "gallon", "igallon"].includes(unit), `${cc}:${unit}`);
});
