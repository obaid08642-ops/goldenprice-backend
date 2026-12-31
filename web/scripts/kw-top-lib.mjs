// Phase 8 slice A — top assets x all languages keyword corpus library.
// Real harvested phrases only (Google/Bing/YouTube autocomplete). This lib is
// pure (no network) so tests can pin normalize/dedupe/merge/coverage rules.
export const TOP_ASSETS = [
  "gold", "silver", "platinum", "palladium", "copper",
  "wti-oil", "brent-oil", "natural-gas", "gasoline",
  "wheat", "corn", "coffee",
  "bitcoin", "ethereum", "bnb", "xrp", "solana", "dogecoin",
  "sp500", "nasdaq",
];
export const SOURCES = ["google", "bing", "youtube"];

export function normalizePhrase(s) {
  return String(s ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
}
export function dedupeKey(s) {
  return normalizePhrase(s).toLowerCase();
}
// Union merge: existing phrases are NEVER removed or reordered (extend-only
// corpus law); new phrases append in harvest order, deduped case-insensitively.
export function mergePhrases(existing = [], incoming = [], cap = 15) {
  const seen = new Set(existing.map(dedupeKey));
  const out = [...existing];
  for (const raw of incoming) {
    if (out.length >= cap) break;
    const p = normalizePhrase(raw);
    if (!p || seen.has(dedupeKey(p))) continue;
    seen.add(dedupeKey(p));
    out.push(p);
    if (out.length >= cap) break;
  }
  return out;
}
export function mergeCorpus(existing = {}, incoming = {}) {
  const out = JSON.parse(JSON.stringify(existing || {}));
  for (const [asset, bySource] of Object.entries(incoming || {})) {
    out[asset] = out[asset] || {};
    for (const [source, phrases] of Object.entries(bySource || {})) {
      out[asset][source] = mergePhrases(out[asset][source] || [], phrases || []);
    }
  }
  return out;
}
// Seeds from the language's own dictionary vocabulary — never invented
// translations. Price seed word order follows the translated page title.
export function seedsFor(dict, slug) {
  const name = dict?.assets?.[slug];
  if (!name) return [];
  const kw = dict.kw || {};
  const seeds = [];
  if (kw.price) {
    const ti = dict.ui?.title || "";
    const pi = ti.toLowerCase().indexOf(kw.price.toLowerCase());
    const ai = ti.indexOf("{a}");
    seeds.push(pi >= 0 && ai >= 0 && pi < ai ? `${kw.price} ${name}` : `${name} ${kw.price}`);
  } else seeds.push(name);
  if (slug === "gold") {
    if (kw.karat) seeds.push(`${name} ${kw.karat}`);
    if (kw.scrap) seeds.push(kw.scrap.includes(name) ? kw.scrap : `${kw.scrap} ${name}`);
    else if (kw.used) seeds.push(`${name} ${kw.used}`);
    if (kw.bar) seeds.push(`${kw.bar} ${name}`);
    if (kw.per_gram) seeds.push(`${name} ${kw.per_gram}`);
  }
  if (slug === "silver" && kw.per_gram) seeds.push(`${name} ${kw.per_gram}`);
  if (slug === "bitcoin" && kw.today) seeds.push(`${name} ${kw.today}`);
  return [...new Set(seeds.map(normalizePhrase).filter(Boolean))];
}
// Keep only phrases that mention the asset AND carry price intent (a word
// from the language's own kw vocabulary, or a digit — karat/weight/year).
// Autocomplete drifts into entertainment ("zinariya tv"); those are real
// phrases but not price-search demand, so they never enter the corpus.
export function relevant(phrases, dict, slug, seed) {
  const name = normalizePhrase(dict?.assets?.[slug] || "").toLowerCase();
  const firstToken = name.split(" ")[0];
  const intent = Object.values(dict?.kw || {}).map((w) => normalizePhrase(w).toLowerCase()).filter((w) => w.length >= 3);
  return (phrases || []).map(normalizePhrase).filter((p) => {
    if (!p || dedupeKey(p) === dedupeKey(seed)) return false;
    const low = p.toLowerCase();
    const mentions = (name && low.includes(name)) || (firstToken.length >= 3 && low.includes(firstToken));
    if (!mentions) return false;
    return /\d/.test(low) || intent.some((w) => low.includes(w));
  });
}
export function parseSuggest(source, json) {
  if (!Array.isArray(json)) return [];
  const list = json[1];
  return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
}
export function coverage(corpusByLang, langs = Object.keys(corpusByLang), assets = TOP_ASSETS) {
  const perAsset = {}, perLang = {}, perSource = {};
  let filled = 0;
  for (const a of assets) perAsset[a] = { filled: 0, total: langs.length, phrases: 0 };
  for (const s of SOURCES) perSource[s] = { filled: 0, total: langs.length * assets.length, phrases: 0 };
  for (const lang of langs) {
    perLang[lang] = { filled: 0, total: assets.length, phrases: 0 };
    for (const a of assets) {
      const bySource = corpusByLang[lang]?.[a] || {};
      const union = new Set();
      for (const s of SOURCES) {
        const arr = bySource[s] || [];
        if (arr.length) perSource[s].filled++;
        perSource[s].phrases += arr.length;
        arr.forEach((p) => union.add(dedupeKey(p)));
      }
      if (union.size) { filled++; perAsset[a].filled++; perLang[lang].filled++; }
      perAsset[a].phrases += union.size;
      perLang[lang].phrases += union.size;
    }
  }
  return { langs: langs.length, assets: assets.length, cells: langs.length * assets.length, filled, perAsset, perLang, perSource };
}
