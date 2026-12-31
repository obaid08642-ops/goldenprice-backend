// Phase 8 slice B: NEW harvested phrases for top languages x all
// instruments (Google/YouTube autocomplete, source-tagged, deduped
// against the existing keywords/ corpus at harvest time).
// Regenerate: node scripts/harvest-keywords-toplangs.mjs (from web/).
export type TopLangPhrase = { p: string; s: "google" | "youtube" | "duckduckgo"; m: string }; // m = market country the phrase was harvested in
const raw = import.meta.glob("./toplangs/*.json", { eager: true, import: "default" }) as Record<string, Record<string, TopLangPhrase[]>>;
const byLang: Record<string, Record<string, TopLangPhrase[]>> = {};
for (const [path, data] of Object.entries(raw)) {
  const lang = path.replace(/^.*\/toplangs\//, "").replace(/\.json$/, "");
  if (lang !== "coverage") byLang[lang] = data;
}
export const TOP_LANGS = ["ar", "en", "es", "fr", "de", "pt", "hi", "ur", "tr", "id"];
export const topLangPhrasesFor = (lang: string, slug: string): TopLangPhrase[] =>
  byLang[lang]?.[slug] ?? [];
