// Phase 9 keyword expansion round 2: REAL harvested phrases, more markets
// per language, alphabet-soup + today/chart question seeds, extra languages.
// Every row is a verbatim Google/Bing/YouTube/DuckDuckGo autocomplete return
// labelled {p, s: source, m: market, ev: distinct source+market evidences}.
// Regenerate: node scripts/harvest-round2.mjs (from web/).
export type Round2Phrase = { p: string; s: "google" | "bing" | "youtube" | "duckduckgo"; m: string; ev: number };
const raw = import.meta.glob("./round2/*.json", { eager: true, import: "default" }) as Record<string, Record<string, Round2Phrase[]>>;
const byLang: Record<string, Record<string, Round2Phrase[]>> = {};
for (const [path, data] of Object.entries(raw)) {
  const lang = path.replace(/^.*\/round2\//, "").replace(/\.json$/, "");
  if (lang !== "coverage") byLang[lang] = data;
}
export const round2PhrasesFor = (lang: string, slug: string): Round2Phrase[] =>
  byLang[lang]?.[slug] ?? [];
