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
// Decontamination (Phase 10): the generic harvest duplicated the same
// phrases into nearly every ar-<cc> file (257 rows / 50 unique, e.g.
// "سعر جرام البلاديوم في مصر اليوم" filed under 28 countries). A phrase
// is country-local evidence only when (a) it does not name a DIFFERENT
// country, and (b) it is not smeared across many country files — a
// phrase in >3 files is generic harvest filler, not local intent, and
// attributing it to each country was false provenance. Country names
// below are the Arabic forms that actually occur in the corpus.
const COUNTRY_AR = { EG: ["مصر"], SA: ["السعودية"], AE: ["الإمارات", "الامارات"], KW: ["الكويت"], QA: ["قطر"], BH: ["البحرين"], OM: ["عمان"], IQ: ["العراق"], JO: ["الأردن", "الاردن"], LB: ["لبنان"], SY: ["سوريا"], PS: ["فلسطين"], YE: ["اليمن"], MA: ["المغرب"], DZ: ["الجزائر"], TN: ["تونس"], LY: ["ليبيا"], SD: ["السودان"], MR: ["موريتانيا"], KM: ["جزر القمر"], DJ: ["جيبوتي"], SO: ["الصومال"], BE: ["بلجيكا"], NL: ["هولندا"], ES: ["إسبانيا", "اسبانيا"], FR: ["فرنسا"], AU: ["استراليا", "أستراليا"] };
const files = fs.readdirSync(dir).filter((x) => /^ar-[a-z]{2}\.json$/.test(x)).sort();
const raw = new Map(); // phrase -> Set(cc)
const perFile = [];
for (const f of files) {
  const cc = f.slice(3, 5).toUpperCase();
  const data = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
  const entries = [];
  for (const [slug, phrases] of Object.entries(data)) {
    if (slug.endsWith("__structured") || !Array.isArray(phrases)) continue;
    const hits = [...new Set(phrases.filter((p) => MARKERS.some((m) => p.includes(m))))];
    for (const h of hits) { if (!raw.has(h)) raw.set(h, new Set()); raw.get(h).add(cc); }
    if (hits.length) entries.push([slug, hits]);
  }
  perFile.push([cc, entries]);
}
let droppedSmeared = 0, droppedForeign = 0;
for (const [cc, entries] of perFile) {
  for (const [slug, hits] of entries) {
    const kept = hits.filter((p) => {
      if (raw.get(p).size > 3) { droppedSmeared++; return false; }
      const foreign = Object.entries(COUNTRY_AR).some(([c, names]) => c !== cc && names.some((n) => p.includes(n)));
      if (foreign) { droppedForeign++; return false; }
      return true;
    });
    if (kept.length) { (out[cc] ??= {})[slug] = kept; total += kept.length; }
  }
}
console.log(`decontamination: dropped ${droppedSmeared} smeared (>3 country files), ${droppedForeign} naming another country`);
const doc = {
  _source: "corpus:google-autocomplete (harvest-keywords.mjs), mined by mine-local-intent.mjs",
  _phrases: total,
  _countries: Object.keys(out).length,
  phrases: out,
};
fs.writeFileSync(root + "src/data/local-intent-corpus.json", JSON.stringify(doc, null, 1) + "\n");
console.log(`local-intent corpus: ${total} phrases, ${Object.keys(out).length} countries`);
for (const [cc, bySlug] of Object.entries(out)) console.log(cc, Object.entries(bySlug).map(([s, p]) => `${s}:${p.length}`).join(" "));
