import assert from "node:assert";
import fs from "node:fs";
import { normPhrase, acceptPhrase, mentions, CAP_PER_SLUG, TOP_MARKETS, EXTRA_MARKETS } from "../web/scripts/harvest-round2.mjs";

// short instrument names match whole-word only (fr gold = "Or")
assert.equal(mentions(normPhrase("prix or aujourd'hui"), ["or"]), true);
assert.equal(mentions(normPhrase("ordinateur portable prix"), ["or"]), false);
// accept: seed itself / existing / denied / drift dropped, real phrase kept
const base = { seed: "سعر الذهب", existing: new Set([normPhrase("سعر الذهب اليوم")]), deny: [], tokens: ["الذهب"] };
assert.equal(acceptPhrase("سعر الذهب", base), null);
assert.equal(acceptPhrase("سعر الذهب اليوم", base), null);
assert.equal(acceptPhrase("سعر المنصات", base), null);
assert.ok(acceptPhrase("سعر الذهب عيار ٢١ اليوم", base));

// data: source+market tagged, deduped per slug, capped, real slugs,
// coverage counts match files, round2 is a real expansion over phase 8
const cov = JSON.parse(fs.readFileSync("web/src/data/kw2/round2/coverage.json", "utf8"));
assert.ok(cov.instruments >= 315);
const recSlugs = new Set(fs.readdirSync("web/src/data/kw2/records").map((f) => f.replace(/\.json$/, "")));
let total = 0, langs = 0;
for (const [lang, meta] of Object.entries(cov.langs)) {
  const data = JSON.parse(fs.readFileSync(`web/src/data/kw2/round2/${lang}.json`, "utf8"));
  assert.equal(Object.keys(data).length, meta.instrumentsCovered, `${lang} coverage instruments`);
  let n = 0;
  for (const [slug, rows] of Object.entries(data)) {
    assert.ok(recSlugs.has(slug), `${lang}/${slug} real instrument`);
    assert.ok(rows.length <= CAP_PER_SLUG, `${lang}/${slug} cap`);
    const seen = new Set();
    for (const r of rows) {
      assert.ok(["google", "bing", "youtube", "duckduckgo"].includes(r.s), `${lang} source ${r.s}`);
      assert.ok(/^[a-z]{2}$/.test(r.m), `${lang} market ${r.m}`);
      assert.ok(r.ev >= 1);
      const k = normPhrase(r.p);
      assert.ok(!seen.has(k), `${lang}/${slug} dupe ${r.p}`);
      seen.add(k); n++;
    }
  }
  assert.equal(n, meta.newPhrases, `${lang} coverage phrases`);
  total += n; langs++;
}
assert.ok(langs >= 40, `languages ${langs}`);
assert.ok(total >= 15000, `round2 new harvested phrases ${total} (phase8 layers were 11,858 + 6,473)`);
// top languages: multiple markets actually harvested
for (const lang of Object.keys(TOP_MARKETS)) {
  const markets = Object.keys(cov.langs[lang].byMarket || {});
  assert.ok(markets.length >= Math.min(2, TOP_MARKETS[lang].length), `${lang} markets ${markets}`);
}
assert.ok(Object.keys(EXTRA_MARKETS).length >= 30);
// wiring: harvested loader consumes round2 within existing caps
const harvested = fs.readFileSync("web/src/data/harvested.ts", "utf8");
assert.ok(harvested.includes("round2PhrasesFor"), "harvested loader wired to round2");
console.log(`p9-kw-round2 OK: ${total} new harvested phrases, ${langs} languages`);
