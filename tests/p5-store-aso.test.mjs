import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bumpSemver, versionCode, patchGradle, patchPbxproj } from "../app/scripts/bump-version.mjs";

const listings = JSON.parse(readFileSync(new URL("../docs/store/listings.json", import.meta.url), "utf8"));
const LIMITS = { playTitle: 30, playShort: 80, appleName: 30, appleSubtitle: 30, appleKeywords: 100, applePromo: 170, full: 4000 };
const chars = (s) => [...s].length;

test("store listings: 24 locales within store character limits", () => {
  const locales = Object.keys(listings).filter((k) => !k.startsWith("_"));
  assert.deepEqual(locales.sort(), ["ar", "bn", "de", "en", "es", "fa", "fr", "hi", "id", "it", "ja", "ko", "ms", "nl", "pl", "pt", "ru", "sw", "th", "tr", "uk", "ur", "vi", "zh"]);
  for (const loc of locales) {
    for (const [field, limit] of Object.entries(LIMITS)) {
      assert.ok(listings[loc][field], `${loc}.${field} missing`);
      assert.ok(chars(listings[loc][field]) <= limit, `${loc}.${field} ${chars(listings[loc][field])} > ${limit}`);
    }
    assert.ok(!/#1|best app|الأفضل/.test(listings[loc].full), `${loc} superlative claim`);
  }
  assert.match(listings.ar.appleKeywords, /كسر/);
  assert.match(listings.ar.full, /الكسر \(المستعمل\)/);
});

test("version bump: semver, monotonic versionCode, native patches", () => {
  assert.equal(bumpSemver("1.1.0", "minor"), "1.2.0");
  assert.equal(bumpSemver("1.2.3", "patch"), "1.2.4");
  assert.equal(bumpSemver("1.2.3", "major"), "2.0.0");
  assert.ok(versionCode("1.2.0") > versionCode("1.1.0"));
  assert.throws(() => bumpSemver("1.1", "minor"));
  assert.match(patchGradle('versionCode 5\nversionName "1.0.0"', "1.2.0"), /versionCode 10200/);
  assert.match(patchPbxproj("MARKETING_VERSION = 1.0;\nCURRENT_PROJECT_VERSION = 1;", "1.2.0"), /CURRENT_PROJECT_VERSION = 10200;/);
});
