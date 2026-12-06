// Keyword Layer v2 — Layer C: build-time phrase composition (Phase-1 plan
// section 3.1). Composes intent-matched phrases from the compact tables in
// ./kw2/ over the existing dict kw.* vocabulary x catalog dimensions, at
// render time, inside the pages that already exist. Writes NO per-combo
// files and adds NO routes: dist file count is unchanged by design.
// Provenance: composed phrases are tagged "C" by construction (they are
// generated here, never mixed into the harvested Layer A arrays on disk).
import { kwOf, t, assetLabel } from "../i18n/ui";
import { countryName } from "../lib/format";
import type { Asset } from "./assets";
import type { Country } from "./countries";
import type { Lang } from "./languages";
import { INTENTS_BY_KIND, GENERAL_INTENTS } from "./kw2/intents";
import localForms from "./kw2/local-forms.json";
import citiesTable from "./kw2/cities.json";
import denylist from "./kw2/denylist.json";
import questions from "./kw2/questions.json";

// Same SKIP set as src/data/keywords.ts: inflected languages stay dark until
// native review (check-kw2 asserts the two sets stay identical).
export const KW2_SKIP = new Set(["ru", "uk", "pl", "cs", "el"]);
export const kw2Enabled = (lang: string) => !KW2_SKIP.has(lang);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
type Rec = Record<string, any>;
const forms = localForms as unknown as Rec;
const cities = citiesTable as unknown as Rec;
const deny = denylist as unknown as Record<string, string[]>;
const stems = questions as unknown as Record<string, string[]>;

export const isDenied = (lang: string, phrase: string): boolean => {
  const p = norm(phrase);
  for (const pat of [...(deny["*"] ?? []), ...(deny[lang] ?? [])]) if (pat && p.includes(norm(pat))) return true;
  return false;
};
export const localFormsFor = (lang: string, cc: string, slug: string): string[] =>
  kw2Enabled(lang) ? ((forms[`${lang}-${cc.toLowerCase()}`]?.[slug] as string[] | undefined) ?? []) : [];
export const citiesFor = (lang: string, cc: string): string[] => {
  if (!kw2Enabled(lang)) return [];
  const byLang = cities[cc]?.[lang] ?? (lang === "en" ? cities[cc]?.en : undefined);
  if (!byLang) return [];
  if (byLang.verified === false && lang !== "en") return [];
  return (byLang.names as string[]) ?? [];
};
export const questionStemsFor = (lang: string): string[] | null => (kw2Enabled(lang) ? stems[lang] ?? null : null);

// Price-first vs asset-first, read off the language's own ui.title template
// (the same trick scripts/expand-keywords-v3.mjs uses for Layer B).
const priceFirst = (lang: Lang): boolean => {
  const probe = t(lang, "title", { a: "\u0002A\u0002", country: "", u: "", cur: "" });
  const pi = probe.toLowerCase().indexOf(kwOf(lang, "price").toLowerCase());
  const ai = probe.indexOf("\u0002A\u0002");
  return pi >= 0 && ai >= 0 && pi < ai;
};

export interface ComposeOpts { limit?: number; exclude?: Set<string> }
/** Compose Layer-C phrases for one asset in one combo. Deduped against
 * `exclude` (normalised Layer A+B phrases) and denylist-filtered. */
export function composePhrases(lang: Lang, country: Country, asset: Asset, opts: ComposeOpts = {}): string[] {
  if (!kw2Enabled(lang)) return [];
  const limit = opts.limit ?? 12;
  const seen = new Set<string>(opts.exclude ?? []);
  const out: string[] = [];
  const push = (s: string) => {
    const v = s.replace(/\s+/g, " ").trim();
    const n = norm(v);
    if (!v || seen.has(n) || isDenied(lang, v)) return;
    seen.add(n); out.push(v);
  };
  // F5/F6 local forms first: verified product phrasing outranks generic composition.
  for (const f of localFormsFor(lang, country.code, asset.slug)) { push(f); if (out.length >= limit) return out; }
  const name = assetLabel(lang, asset.slug, asset.name);
  const cn = countryName(lang, country.code);
  const pf = priceFirst(lang);
  const tok = (tk: string): string => {
    switch (tk) {
      case "country": return cn;
      case "cur": return country.cur;
      case "unit": return t(lang, "u_" + (asset.units[0]?.key ?? "gram"));
      case "karat": case "fineness": return "";
      default: return kwOf(lang, tk);
    }
  };
  const build = (tokens: string[]): string => {
    const head = pf ? [kwOf(lang, "price"), name] : [name, kwOf(lang, "price")];
    const rest: string[] = [];
    let headUsed = false;
    for (const tk of tokens) {
      if (tk === "price" || tk === "asset") { if (!headUsed) { rest.push(...head); headUsed = true; } continue; }
      const v = tok(tk); if (v) rest.push(v);
    }
    return rest.join(" ");
  };
  for (const intent of INTENTS_BY_KIND[asset.kind] ?? INTENTS_BY_KIND.stock) { push(build(intent.tokens)); if (out.length >= limit) return out; }
  // F4 grade variants from the catalog dimensions (gold karats / silver fineness).
  if (asset.slug === "gold" && asset.karats) for (const k of asset.karats.slice(0, 4)) { push(build(["price", "asset", "today", "karat"]) + " " + k); if (out.length >= limit) return out; }
  if (asset.slug === "silver" && asset.purities) for (const p of asset.purities.filter((x) => x === 999 || x === 925)) { push(build(["price", "asset", "today"]) + " " + p); if (out.length >= limit) return out; }
  // F9 city phrase: first verified city, fuel + gold only (retail intents).
  const city = citiesFor(lang, country.code)[0];
  if (city && (asset.kind === "energy" || asset.slug === "gold")) { push(build(["price", "asset", "today"]) + " " + city); }
  return out.slice(0, limit);
}

/** Home _general block (plan 3.2 item 4): F10/F1 heads of the country's top
 * assets, each paired with the slug its phrase should link to. */
export function composeGeneral(lang: Lang, country: Country, assets: Asset[]): { text: string; slug: string }[] {
  if (!kw2Enabled(lang)) return [];
  const out: { text: string; slug: string }[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    const name = assetLabel(lang, asset.slug, asset.name);
    const pf = priceFirst(lang);
    for (const intent of GENERAL_INTENTS) {
      const parts = intent.tokens.map((tk) => (tk === "asset" ? name : tk === "price" ? kwOf(lang, "price") : tk === "today" ? kwOf(lang, "today") : ""));
      const v = (pf ? parts : [parts[1], parts[0], parts[2]]).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      const n = norm(v);
      if (v && !seen.has(n) && !isDenied(lang, v)) { seen.add(n); out.push({ text: v, slug: asset.slug }); break; }
    }
    if (out.length >= 10) break;
  }
  return out;
}
