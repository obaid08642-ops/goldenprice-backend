// Mines country-local intent phrases from the HARVESTED keyword corpus
// (Google autocomplete, scripts/harvest-keywords.mjs) — real phrases people
// typed, filtered to local-vocabulary markers (coin/bar/karat/used/fuel/
// currency-subunit/city words). Output is source-tagged and committed as
// src/data/local-intent-corpus.json; re-run after any re-harvest.
// Usage (from web/): node scripts/mine-local-intent.mjs
import fs from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const MARKERS = ["جنيه ذهب", "ليرة ذهب", "مثقال", "لويز", "سبيكة", "أونصة", "اونصة", "عيار", "كسر", "مستعمل", "مصنعية", "جرام", "سولار", "مازوت", "غازوال", "نافطة", "جازولين", "دمغة", "هللة"];
const dir = root + "src/data/keywords";
const out = {};
let total = 0;
for (const f of fs.readdirSync(dir).filter((x) => /^ar-[a-z]{2}\.json$/.test(x)).sort()) {
  const cc = f.slice(3, 5).toUpperCase();
  const data = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
  for (const [slug, phrases] of Object.entries(data)) {
    if (slug.endsWith("__structured") || !Array.isArray(phrases)) continue;
    const hits = [...new Set(phrases.filter((p) => MARKERS.some((m) => p.includes(m))))];
    if (hits.length) { (out[cc] ??= {})[slug] = hits; total += hits.length; }
  }
}
const doc = {
  _source: "corpus:google-autocomplete (harvest-keywords.mjs), mined by mine-local-intent.mjs",
  _phrases: total,
  _countries: Object.keys(out).length,
  phrases: out,
};
fs.writeFileSync(root + "src/data/local-intent-corpus.json", JSON.stringify(doc, null, 1) + "\n");
console.log(`local-intent corpus: ${total} phrases, ${Object.keys(out).length} countries`);
for (const [cc, bySlug] of Object.entries(out)) console.log(cc, Object.entries(bySlug).map(([s, p]) => `${s}:${p.length}`).join(" "));
