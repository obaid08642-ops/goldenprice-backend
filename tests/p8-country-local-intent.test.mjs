import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const corpus = JSON.parse(fs.readFileSync(root + "web/src/data/local-intent-corpus.json", "utf8"));
const ts = fs.readFileSync(root + "web/src/data/country-local-intent.ts", "utf8");
const page = fs.readFileSync(root + "web/src/components/AssetPage.astro", "utf8");

test("corpus layer is source-tagged harvested phrases with coverage", () => {
  assert.match(corpus._source, /corpus:google-autocomplete/);
  assert.ok(corpus._phrases >= 40, `phrases ${corpus._phrases}`); // Phase 10 decontaminated: 257 rows were 50 unique smeared across countries
  assert.ok(corpus._countries >= 15, `countries ${corpus._countries}`);
  // Egypt gold harvested phrases carry karat intent
  assert.ok(corpus.phrases.EG.gold.some((p) => p.includes("عيار 21")));
});

test("structured local vocab covers coin/bar/used/city intent per region", () => {
  for (const term of ["الجنيه الذهب", "الليرة الذهب", "مثقال الذهب", "اللويز", "سبيكة ذهب", "الكسر (المستعمل)", "القاهرة", "بغداد", "الدار البيضاء", "دبي"])
    assert.ok(ts.includes(term), term);
  for (const w of ["1 جرام", "5 جرام", "10 جرام", "100 جرام", "كيلو"]) assert.ok(ts.includes(w), w);
  assert.match(ts, /structured:local-vocab/);
  assert.match(ts, /corpus:google-autocomplete/);
});

test("18 Arab countries structured, wiring inside 12 cap, ar only", () => {
  const cities = ts.match(/CITIES[\s\S]*?\n};/)[0];
  assert.equal((cities.match(/\b[A-Z]{2}: \[/g) || []).length, 18);
  assert.match(page, /localIntentFor\(country\.code, a\.slug, 6\)/);
  assert.match(page, /lang === "ar"/);
  assert.match(page, /\[\.\.\.localIntent,[\s\S]*?\.slice\(0, PLANT_CAPS\.popularLinks\)/);
});
