// oEmbed discovery gate: Base.astro advertises the provider only on
// pages the /oembed endpoint can embed (asset + gold country home).
// Run: node tests/oembed-discovery.test.mjs [path-to-Base.astro]
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const file = process.argv[2] ?? new URL("../web/src/layouts/Base.astro", import.meta.url).pathname;
const src = readFileSync(file, "utf8");

assert.match(src, /application\/json\+oembed/, "discovery link type present");
assert.match(src, /\{oembedHref && <link rel="alternate" type="application\/json\+oembed" href=\{oembedHref\}/, "link emitted only when eligible");

const block = src.match(/const oembedSeg[\s\S]*?: null;/);
assert.ok(block, "eligibility block present");
const run = new Function(
  "path", "slug", "tail", "country", "orgSite", "canonical", "ASSETS",
  `${block[0]}\nreturn oembedHref;`,
);
const ASSETS = [{ slug: "gold" }, { slug: "bitcoin" }, { slug: "pepe" }];
const go = (path, slug = "", tail = false, cc = "US") =>
  run(path, slug, tail, { code: cc }, "https://radarprice.org", `https://radarprice.org${path}`, ASSETS);

assert.equal(go("/en/us/gold/", "gold"),
  "https://radarprice.org/oembed?url=https%3A%2F%2Fradarprice.org%2Fen%2Fus%2Fgold%2F&format=json");
assert.ok(go("/ka/ge/bitcoin/", "bitcoin"), "world asset page eligible");
assert.ok(go("/en/p/pepe/", "", true), "tail asset page eligible");
assert.ok(go("/en/us/", ""), "gold country home eligible");
assert.equal(go("/en/us/compare/", "compare"), null, "compare not advertised");
assert.equal(go("/en/us/rates/", "rates"), null, "rates not advertised");
assert.equal(go("/en/currencies/", "currencies"), null, "currencies hub not advertised");
assert.equal(go("/en/crypto/", ""), null, "crypto hub not advertised");
assert.equal(go("/en/us/cities/", "cities"), null, "cities not advertised");
assert.equal(go("/en/eg/", "", true), null, "tail flag blocks gold-home shape");
assert.equal(go("/en/eg/", "", false, "US"), null, "country mismatch blocks gold-home shape");
assert.equal(go("/en/us/unknownslug/", "unknownslug"), null, "unknown slug not advertised");

console.log("oembed-discovery: all checks passed");
