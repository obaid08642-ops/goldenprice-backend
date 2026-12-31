import assert from "node:assert";
import fs from "node:fs";
import { TOP_LANGS, normPhrase, seedFor, filterNew, CAP_PER_SLUG } from "../web/scripts/harvest-keywords-toplangs.mjs";

// seed word order follows the language title template
assert.equal(seedFor("الذهب", "سعر", "سعر {a} في {country} اليوم"), "سعر الذهب");
assert.equal(seedFor("Gold", "price", "{a} price in {country} today"), "Gold price");
// dedupe: existing corpus, within-harvest, seed itself, denylist, cap
const fresh = filterNew(
  [{ p: "gold price today", s: "google" }, { p: "Gold Price Today!", s: "youtube" },
   { p: "gold price", s: "google" }, { p: "gold price forecast tomorrow", s: "google" },
   { p: "gold price per gram", s: "youtube" }],
  { seed: "Gold price", existing: new Set([normPhrase("gold price per gram")]), deny: ["forecast"], nameTokens: ["Gold"] });
// relevance: drifted autocomplete without the instrument name is dropped
assert.deepEqual(filterNew([{ p: "سعر المنصات", s: "youtube" }],
  { seed: "سعر USD/EGP", existing: new Set(), deny: [], nameTokens: ["USD/EGP", "usd", "egp"] }), []);
assert.deepEqual(fresh, [{ p: "gold price today", s: "google", m: undefined }]);

// harvested data: every top language present, source-tagged, deduped, capped,
// slugs are real instruments, no phrase already in existing corpus for slug
const cov = JSON.parse(fs.readFileSync("web/src/data/kw2/toplangs/coverage.json", "utf8"));
assert.ok(cov.instruments >= 315, `instruments ${cov.instruments}`);
let totalNew = 0;
for (const lang of TOP_LANGS) {
  const data = JSON.parse(fs.readFileSync(`web/src/data/kw2/toplangs/${lang}.json`, "utf8"));
  const slugs = Object.keys(data);
  assert.ok(slugs.length >= 60, `${lang} covered instruments ${slugs.length}`);
  assert.equal(cov.langs[lang].newInstruments, slugs.length, `${lang} coverage count`);
  let n = 0;
  for (const [slug, rows] of Object.entries(data)) {
    assert.ok(fs.existsSync(`web/src/data/kw2/records/${slug}.json`), `${lang}/${slug} real instrument`);
    assert.ok(rows.length >= 1 && rows.length <= CAP_PER_SLUG, `${lang}/${slug} cap`);
    const seen = new Set();
    for (const r of rows) {
      assert.ok(["google", "youtube", "duckduckgo"].includes(r.s), `${lang}/${slug} source tag`);
      assert.ok(/^[a-z]{2}$/.test(r.m), `${lang}/${slug} market label`);
      const k = normPhrase(r.p);
      assert.ok(!seen.has(k), `${lang}/${slug} dupe ${r.p}`); seen.add(k); n++;
    }
  }
  assert.equal(cov.langs[lang].newPhrases, n, `${lang} coverage phrases`);
  totalNew += n;
}
assert.ok(totalNew >= 6000, `total new phrases ${totalNew}`);
console.log(`p8-toplangs OK (${TOP_LANGS.length} langs, ${totalNew} new phrases)`);
