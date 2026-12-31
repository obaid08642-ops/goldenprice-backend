import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLANT_CAPS, allocatePhrases, plantTitle, coverageStats, phraseSimilarity } from "../web/src/lib/keyword-planting.js";

test("allocator caps, dedupes, drops near-duplicates and denied", () => {
  const out = allocatePhrases(
    ["gold price today", "Gold Price Today?", "gold price today now", "سعر الذهب اليوم", "casino gold", "x", "silver price"],
    { cap: 3, isDenied: (s) => s.includes("casino") },
  );
  assert.deepEqual(out, ["gold price today", "سعر الذهب اليوم", "silver price"]);
  assert.equal(allocatePhrases(Array.from({ length: 50 }, (_, i) => `phrase number ${i} unique${i}`)).length, PLANT_CAPS.totalDistinct);
  assert.ok(phraseSimilarity("gold price today", "gold price today now") >= 0.7);
});

test("title planting: fits + adds token, else untouched", () => {
  assert.equal(plantTitle("Gold price in Egypt today per gram EGP karat 21", ["gold price egypt"]), "Gold price in Egypt today per gram EGP karat 21");
  const planted = plantTitle("Gold — Egypt", ["سعر جنيه ذهب اليوم"]);
  assert.ok(planted.includes("جنيه ذهب") && planted.length <= PLANT_CAPS.titleMaxChars);
  const long = "A".repeat(60);
  assert.equal(plantTitle(long, ["some fresh phrase here"]), long);
});

test("coverage stats keep harvested vs structured separate", () => {
  const s = coverageStats({
    "ar-eg": { gold: ["a", "b"], gold__structured: ["c"], _general: ["d"] },
    "en-us": { gold: ["e"], silver: [] },
  });
  assert.equal(s.combos, 2); assert.equal(s.languages, 2); assert.equal(s.assets, 2);
  assert.equal(s.harvestedPhrases, 4); assert.equal(s.structuredPhrases, 1);
  assert.equal(s.topAssets[0].slug, "gold");
});

test("wiring pins: AssetPage uses allocator + caps, report script exists", () => {
  const astro = readFileSync(new URL("../web/src/components/AssetPage.astro", import.meta.url), "utf8");
  assert.match(astro, /allocatePhrases\(.*cap: PLANT_CAPS\.h2/s);
  assert.match(astro, /PLANT_CAPS\.relatedLinks/);
  assert.match(astro, /PLANT_CAPS\.popularLinks/);
  assert.match(astro, /plantTitle\(title/);
  const script = readFileSync(new URL("../web/scripts/keyword-coverage-report.mjs", import.meta.url), "utf8");
  assert.match(script, /keywords-extended/);
  assert.equal(PLANT_CAPS.h2, 1); assert.equal(PLANT_CAPS.faq, 2);
});

// Integration: new harvested layers wired into allocator surfaces, harvested
// before structured/composed, caps unchanged.
import { readFileSync as _rfs } from "node:fs";
const _ap = _rfs(new URL("../web/src/components/AssetPage.astro", import.meta.url), "utf8");
const _hv = _rfs(new URL("../web/src/data/harvested.ts", import.meta.url), "utf8");
assert.ok(_hv.includes("keywords-top") && _hv.includes("topLangPhrasesFor"), "harvested loader unifies slice A+B");
assert.ok((_ap.match(/harvestedPhrasesFor\(lang, a\.slug\)/g) ?? []).length >= 4, "harvested wired title/H2/popular/rotation");
assert.ok(_ap.indexOf("popularHarvested") < _ap.indexOf("popularComposed"), "harvested before composed fill");
console.log("p8 integration wiring OK");
