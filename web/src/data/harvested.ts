// Phase 8 integration: unified access to the NEW harvested keyword layers.
// Provenance is never blended: every phrase here is a verbatim autocomplete
// return (Google/Bing/YouTube), source-tagged in its data file. Structured /
// composed phrases live elsewhere (__structured, kw2 compose, local vocab)
// and are only ever used as fill AFTER harvested phrases, within PLANT_CAPS.
import { topLangPhrasesFor } from "./kw2/toplangs";
import { round2PhrasesFor } from "./kw2/round2";

// Slice A: top-20 assets x 97 languages (keywords-top/<lang>.json:
// slug -> { google: [], bing: [], youtube: [] }).
type TopFile = Record<string, Record<string, string[]>>;
const rawTop = import.meta.glob("./keywords-top/*.json", { eager: true, import: "default" }) as Record<string, TopFile>;
const topByLang: Record<string, TopFile> = {};
for (const [path, data] of Object.entries(rawTop)) {
  const lang = path.replace(/^.*\/keywords-top\//, "").replace(/\.json$/, "");
  if (lang !== "_coverage") topByLang[lang] = data;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

// Harvested phrases for one asset page, most-evidenced first: slice A
// (all-language top assets, cross-source agreement first) then slice B
// (top languages x all instruments). Deduped, order preserved.
export function harvestedPhrasesFor(lang: string, slug: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (p: string) => {
    const t = String(p ?? "").trim();
    const n = norm(t);
    if (t && !seen.has(n)) { seen.add(n); out.push(t); }
  };
  const bySource = topByLang[lang]?.[slug] ?? {};
  const counts = new Map<string, { text: string; n: number; first: number }>();
  let i = 0;
  for (const phrases of Object.values(bySource))
    for (const p of phrases ?? []) {
      const n = norm(p);
      const row = counts.get(n) ?? { text: p.trim(), n: 0, first: i++ };
      row.n++;
      counts.set(n, row);
    }
  [...counts.values()].sort((a, b) => b.n - a.n || a.first - b.first).forEach((r) => push(r.text));
  for (const row of topLangPhrasesFor(lang, slug)) push(row.p);
  // Round 2 (phase 9): most-evidenced first; allocator caps still bound
  // how many reach any surface (PLANT_CAPS), so depth here is safe.
  for (const row of [...round2PhrasesFor(lang, slug)].sort((a, b) => (b.ev ?? 1) - (a.ev ?? 1))) push(row.p);
  return out;
}
