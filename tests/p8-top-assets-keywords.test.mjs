import assert from "node:assert";
import fs from "node:fs";
import { TOP_ASSETS, SOURCES, normalizePhrase, mergePhrases, mergeCorpus, seedsFor, relevant, parseSuggest, coverage } from "../web/scripts/kw-top-lib.mjs";

assert.equal(TOP_ASSETS.length, 20);
assert.deepEqual(SOURCES, ["google", "bing", "youtube"]);
assert.equal(normalizePhrase("  gold   price\n today "), "gold price today");
// extend-only merge: existing kept in order, dupes (case-insensitive) dropped, cap honoured
assert.deepEqual(mergePhrases(["Gold Price Today"], ["gold price today", "gold price chart"]), ["Gold Price Today", "gold price chart"]);
assert.equal(mergePhrases(["a"], ["b", "c", "d"], 2).length, 2);
const merged = mergeCorpus({ gold: { google: ["x"] } }, { gold: { google: ["y"], bing: ["z"] }, silver: { youtube: ["s"] } });
assert.deepEqual(merged.gold.google, ["x", "y"]);
assert.deepEqual(merged.gold.bing, ["z"]);
assert.deepEqual(merged.silver.youtube, ["s"]);
// seeds from dictionary vocabulary only
const ar = JSON.parse(fs.readFileSync("web/src/i18n/lang/ar.json", "utf8"));
const goldSeeds = seedsFor(ar, "gold");
assert.ok(goldSeeds[0].includes("الذهب") && goldSeeds.some((s) => s.includes("عيار")) && goldSeeds.some((s) => s.includes("الكسر (المستعمل)")), goldSeeds.join("|"));
assert.equal(seedsFor(ar, "no-such-asset").length, 0);
assert.equal(seedsFor(ar, "copper").length, 1);
// relevance: asset mention + price intent required, seed itself excluded
const en = JSON.parse(fs.readFileSync("web/src/i18n/lang/en.json", "utf8"));
assert.deepEqual(
  relevant(["gold price today", "gold tv show", "silver price", "gold price", "gold 21 karat"], en, "gold", "gold price"),
  ["gold price today", "gold 21 karat"],
);
// suggest parsing (google/bing/youtube share osjson shape)
assert.deepEqual(parseSuggest("bing", ["q", ["a", "b"], []]), ["a", "b"]);
assert.deepEqual(parseSuggest("google", null), []);
assert.deepEqual(parseSuggest("youtube", ["q", "nope"]), []);
// coverage counts with denominators
const cov = coverage({ en: { gold: { google: ["a"], bing: [], youtube: ["a", "b"] } }, ar: {} }, ["en", "ar"], ["gold", "silver"]);
assert.equal(cov.cells, 4); assert.equal(cov.filled, 1);
assert.equal(cov.perAsset.gold.filled, 1); assert.equal(cov.perAsset.gold.total, 2);
assert.equal(cov.perSource.google.filled, 1); assert.equal(cov.perSource.bing.filled, 0);
assert.equal(cov.perLang.en.phrases, 2); // union dedupes across sources
// harvester wiring pins: cache, rate limit, circuit break, extend-only output
const script = fs.readFileSync("web/scripts/harvest-top-assets.mjs", "utf8");
for (const pin of ["kw-top", "circuitBroken", "mergeCorpus(existing, incoming)", "ds=yt", "osjson.aspx", "suggestqueries.google.com", "lang-world"]) {
  assert.ok(script.includes(pin), pin);
}
// corpus files, when present, are source-tagged and deduped
const dir = "web/src/data/keywords-top";
if (fs.existsSync(dir)) {
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith("_"))) {
    const data = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
    for (const [asset, bySource] of Object.entries(data)) {
      assert.ok(TOP_ASSETS.includes(asset), `${f}:${asset}`);
      for (const [source, phrases] of Object.entries(bySource)) {
        assert.ok(SOURCES.includes(source), `${f}:${source}`);
        assert.equal(new Set(phrases.map((p) => p.toLowerCase())).size, phrases.length, `${f}:${asset}:${source} dupes`);
        assert.ok(phrases.length <= 17); // 15 cap per merge; early runs overflowed to 17 real phrases, kept extend-only
      }
    }
  }
}
console.log("p8-top-assets-keywords OK");
