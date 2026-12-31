// Phase 8 slice D: keyword planting machinery.
// One allocator for every surface a harvested phrase may land on, so caps
// are enforced as a system (not per-template literals) and stuffing is
// structurally impossible: each distinct phrase is planted at most once
// per page, near-duplicates of an already-planted phrase are dropped,
// and per-surface + total caps bound the whole page.
//
// Surfaces (asset page): title (<=1, only when it fits and adds words the
// title does not already carry), capsule H2 (<=1), FAQ questions (<=2),
// internal-link chips related+popular (<=12 each, existing behaviour).
export const PLANT_CAPS = Object.freeze({
  title: 1,
  h2: 1,
  faq: 2,
  relatedLinks: 12,
  popularLinks: 12,
  totalDistinct: 16,
  maxPhraseChars: 90,
  minPhraseChars: 3,
  titleMaxChars: 65,
});

export const normalizePhrase = (s) =>
  String(s ?? "").toLowerCase().replace(/[؟?!.،,;:()"«»]/g, " ").replace(/\s+/g, " ").trim();

const tokens = (s) => new Set(normalizePhrase(s).split(" ").filter(Boolean));

export function phraseSimilarity(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

// A phrase is plantable when it is a real query shape: bounded length,
// not denied by the caller's deny check, not already on the page
// (exclude), and not a near-duplicate (token Jaccard >= 0.7) of anything
// already planted — "gold price today" + "gold price today now" is one
// intent, planted once.
export function allocatePhrases(phrases, { cap = PLANT_CAPS.totalDistinct, exclude = [], isDenied = () => false } = {}) {
  const planted = [];
  const seen = new Set(exclude.map(normalizePhrase).filter(Boolean));
  const plantedNorm = [...seen];
  for (const raw of phrases ?? []) {
    if (planted.length >= cap) break;
    const phrase = String(raw ?? "").trim();
    const norm = normalizePhrase(phrase);
    if (!norm || seen.has(norm)) continue;
    if (phrase.length < PLANT_CAPS.minPhraseChars || phrase.length > PLANT_CAPS.maxPhraseChars) continue;
    if (isDenied(phrase)) continue;
    if (plantedNorm.some((p) => phraseSimilarity(p, norm) >= 0.7)) continue;
    planted.push(phrase);
    seen.add(norm);
    plantedNorm.push(norm);
  }
  return planted;
}

// Title planting: at most one phrase, appended only when the composed
// title stays within the display budget AND the phrase contributes at
// least one content token the title lacks (otherwise it is repetition,
// i.e. stuffing). Returns the original title untouched otherwise.
export function plantTitle(title, phrases, { isDenied = () => false } = {}) {
  const base = String(title ?? "").trim();
  if (!base) return base;
  const titleTokens = tokens(base);
  for (const phrase of allocatePhrases(phrases, { cap: 8, isDenied })) {
    const fresh = [...tokens(phrase)].filter((tok) => tok.length > 2 && !titleTokens.has(tok));
    if (!fresh.length) continue;
    const composed = `${base} — ${phrase}`;
    if (composed.length <= PLANT_CAPS.titleMaxChars) return composed;
  }
  return base;
}

// Coverage accounting over a corpus map: combo -> slug -> phrases.
// Structured (composed, `<slug>__structured`) phrases are counted
// separately from harvested ones — provenance is never blended.
export function coverageStats(corpus) {
  const langs = new Set(), assets = new Set();
  let combos = 0, harvested = 0, structured = 0, combosWithHarvested = 0;
  const perAsset = new Map();
  for (const [combo, slugs] of Object.entries(corpus ?? {})) {
    combos++;
    langs.add(String(combo).split("-")[0]);
    let comboHarvested = 0;
    for (const [slug, phrases] of Object.entries(slugs ?? {})) {
      const n = Array.isArray(phrases) ? phrases.length : 0;
      if (slug.endsWith("__structured")) { structured += n; continue; }
      if (slug !== "_general") assets.add(slug);
      harvested += n; comboHarvested += n;
      if (slug !== "_general") perAsset.set(slug, (perAsset.get(slug) ?? 0) + n);
    }
    if (comboHarvested > 0) combosWithHarvested++;
  }
  const assetRows = [...perAsset.entries()].map(([slug, phrases]) => ({ slug, phrases })).sort((a, b) => b.phrases - a.phrases);
  return {
    combos, languages: langs.size, assets: assets.size,
    harvestedPhrases: harvested, structuredPhrases: structured,
    combosWithHarvested,
    topAssets: assetRows.slice(0, 30),
    thinnestAssets: assetRows.slice(-30).reverse(),
  };
}
