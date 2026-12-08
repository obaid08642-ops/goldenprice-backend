// Real search phrases per language+country, harvested from Google autocomplete (scripts/harvest-keywords.mjs).
// Layer B (scripts/expand-keywords-v3.mjs) adds composed "structured" phrases
// under `<slug>__structured` keys — same file, clearly marked provenance, never
// mixed into the autocomplete arrays. AssetPage's related row only reads
// `kw[slug]` (and ASSETS.find skips the __structured keys), so layer B is
// inert on pages until a follow-up wires it into the related row.
export type KwFile = Record<string, string[]>; // asset slug (or "_general") -> phrases, most popular first
const rawFiles = import.meta.glob("./keywords/*.json", { eager: true, import: "default" }) as Record<string, KwFile>;
// Each combo's data is split into size-capped chunk files (<combo>.json,
// <combo>.x1.json, ...) so every file stays uploadable; merge them back here.
const files: Record<string, KwFile> = {};
for (const [path, data] of Object.entries(rawFiles)) {
  const combo = path.replace(/^\.\/keywords\//, "").replace(/(?:\.x\d+)?\.json$/, "");
  const key = `./keywords/${combo}.json`;
  files[key] = files[key] ? Object.assign(files[key], data) : { ...data };
}
// Formerly skipped inflected languages (ru, uk, pl, cs, el) were opened by
// owner decision 2026-12-08. The SKIP set is empty and must stay identical
// to KW2_SKIP in src/data/kw2.ts (check-kw2 asserts parity).
const SKIP = new Set<string>([]);
export const keywordsFor = (lang: string, cc: string): KwFile | null => (SKIP.has(lang) ? null : files[`./keywords/${lang}-${cc.toLowerCase()}.json`] ?? null);
