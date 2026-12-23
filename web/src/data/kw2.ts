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

// Same SKIP set as src/data/keywords.ts (check-kw2 asserts the two sets stay
// identical). The last five harvest-only languages (ru, uk, pl, cs, el) were
// opened to composition by owner decision 2026-12-08: the set is empty and
// all 97 languages now compose under the same satisfiability + denylist
// standards that govern the rest of the corpus.
export const KW2_SKIP = new Set<string>([]);
export const kw2Enabled = (lang: string) => !KW2_SKIP.has(lang);

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
type Rec = Record<string, any>;
const forms = localForms as unknown as Rec;
const cities = citiesTable as unknown as Rec;
const deny = denylist as unknown as Record<string, string[]>;
const stems = questions as unknown as Record<string, string[]>;

// Asset-scoped denylist exception (Phase 2, 2026-12-06): the forecast /
// prediction / price-target class (indexed per language in denylist.json
// "_f7f") is denied for every asset EXCEPT gold — the one asset with a real
// forecast surface (/{lang}/forecast/gold/, bank-target table). The exception
// applies only when the caller scopes the check to gold; unscoped calls and
// every other asset keep the universal denial, byte-for-byte. Guarded by
// check-kw2 section 10 against the gold record's F7f phrases.
const f7f = (denylist as unknown as Rec)["_f7f"] as Record<string, string[]> | undefined;
const F7F_OK_ASSETS = new Set(["gold"]);
// Literal-context exceptions (2026-12-21 big4 review): overbroad patterns
// that matched innocent phrases (hi वाले in the FAQ template, वाला inside
// अवालांच/Avalanche, सब inside सबसे/सब्जी, zh 价格表 inside 价格表现,
// zh a今 from ADA+今日, "apple pay" as a verb, "binance" inside Binance
// Coin) keep denying everywhere EXCEPT inside the listed contexts in
// denylist.json "_exceptions". The context is removed before the pattern
// check, so a second real occurrence in the same phrase still denies.
// check-kw2 section 17 mirrors this exactly and negative-tests it.
const exceptions = (denylist as unknown as Rec)["_exceptions"] as
  Record<string, Record<string, string[]>> | undefined;
export const isDenied = (lang: string, phrase: string, slug?: string): boolean => {
  const p = norm(phrase);
  const skip = slug && F7F_OK_ASSETS.has(slug)
    ? new Set([...(f7f?.["*"] ?? []), ...(f7f?.[lang] ?? [])].map(norm))
    : null;
  for (const key of ["*", lang]) {
    for (const pat of deny[key] ?? []) {
      if (!pat) continue;
      const np = norm(pat);
      if (skip?.has(np)) continue;
      let rest = p;
      for (const ctx of exceptions?.[key]?.[np] ?? []) rest = rest.split(norm(ctx)).join(" ");
      if (rest.includes(np)) return true;
    }
  }
  return false;
};
export const localFormsFor = (lang: string, cc: string, slug: string): string[] =>
  kw2Enabled(lang) ? ((forms[`${lang}-${cc.toLowerCase()}`]?.[slug] as string[] | undefined) ?? []) : [];
/** Phase 3 intent phrases (2026-12-18): evidenced search phrases for the
 * top-20 assets, keyed by LANGUAGE only (local-forms.json "_phase3":
 * {lang: {slug: [[phrase, intent, anchor], ...]}}) — never copied per
 * country as a market claim; place/currency-specific candidates were
 * excluded at install. Each phrase links to the on-page block that answers
 * its intent (hero/chartbox/weights/side/gold-calc, or the rates converter
 * for the two FX pairs). Citations live in kw2/records/<slug>.json
 * ("phase3"); check-kw2 section 12 guards caps, denylist, blocked
 * languages (ru/uk/pl/cs/el), anchors and citations. */
export interface Phase3Phrase { text: string; intent: string; anchor: string }
export const phase3For = (lang: string, slug: string): Phase3Phrase[] => {
  if (!kw2Enabled(lang)) return [];
  const rows = (forms["_phase3"]?.[lang]?.[slug] as [string, string, string][] | undefined) ?? [];
  return rows
    .filter((r) => Array.isArray(r) && r[0] && !isDenied(lang, r[0], slug))
    .map((r) => ({ text: r[0], intent: r[1], anchor: r[2] }));
};
/** Big4 review install (2026-12-21): clean ar/en/zh/hi phrases from the
 * big4+big4b expanded layer (plus zh/hi extra) that survived the audit —
 * non-snippet or verified_literal only, answerable intents, combined
 * phase3+phase3b+cond43+cond48 cap 3 per asset/language, max 1 per intent
 * per cell. Keyed like _phase3 in local-forms.json "_phase3b"; citations
 * in records/<slug>.json "phase3b"; check-kw2 section 17 guards caps,
 * denylist (incl. the new competitor brands and context exceptions),
 * blocked languages, anchors, evidence and citations. Unopened snippet
 * phrases (~3,045) stay weak in the ledger and are NOT installed here. */
export const phase3bFor = (lang: string, slug: string): Phase3Phrase[] => {
  if (!kw2Enabled(lang)) return [];
  const rows = (forms["_phase3b"]?.[lang]?.[slug] as [string, string, string][] | undefined) ?? [];
  return rows
    .filter((r) => Array.isArray(r) && r[0] && !isDenied(lang, r[0], slug))
    .map((r) => ({ text: r[0], intent: r[1], anchor: r[2] }));
};
/** Conditional-43 install (2026-12-19, owner-approved): evidenced phrases
 * whose intents are now answered by existing-data blocks on the page
 * (bars buy/sell table, specs identity, household-gas average, zakat and
 * scrap calculators, rates converter). Keyed like _phase3 in
 * local-forms.json "_cond43" (43 installed, 40 after the 2026-12-20
 * linguistic audit removed 3 broken-symbol phrases); combined
 * phase3+cond43 cap is 3 per
 * asset/language with zero displacement. The Russian 44th phrase stays
 * out (ru blocked until native review). Citations in records/<slug>.json
 * "cond43"; check-kw2 section 13 guards caps, blocked languages,
 * denylist, anchors and citations. */
export const cond43For = (lang: string, slug: string): Phase3Phrase[] => {
  if (!kw2Enabled(lang)) return [];
  const rows = (forms["_cond43"]?.[lang]?.[slug] as [string, string, string][] | undefined) ?? [];
  return rows
    .filter((r) => Array.isArray(r) && r[0] && !isDenied(lang, r[0], slug))
    .map((r) => ({ text: r[0], intent: r[1], anchor: r[2] }));
};
/** Keyword decisions 2026-12-20 (Nayf: Muse takes the best decision):
 * (1) the nasdaq page displays Nasdaq Composite (^IXIC) per catalog.js, so
 * only the 10 Composite phrases of the 48 conditional identity candidates
 * are installed ("_cond48"); the 37 Nasdaq-100 + 1 both phrases stay out
 * (higher demand, wrong index — a separate nasdaq-100 slug is a future
 * proposal). (2) Parallel/black/free-market phrases are never promoted:
 * the 15 conditional candidates stay out and the 44 already-installed
 * local forms found by the 2026-12-20 linguistic audit were removed, so
 * none are installed; patterns are denylisted in every language they
 * were found in (check-kw2 section 15). (3) ru/uk/pl/cs/el stay blocked until
 * native review; the one Russian conditional phrase stays out. Citations
 * in records/nasdaq.json "cond48"; check-kw2 section 14 guards all three
 * decisions with negative tests. */
export const cond48For = (lang: string, slug: string): Phase3Phrase[] => {
  if (!kw2Enabled(lang)) return [];
  const rows = (forms["_cond48"]?.[lang]?.[slug] as [string, string, string][] | undefined) ?? [];
  return rows
    .filter((r) => Array.isArray(r) && r[0] && !isDenied(lang, r[0], slug))
    .map((r) => ({ text: r[0], intent: r[1], anchor: r[2] }));
};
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

/** Per-asset intent exclusions from composition, keyed "intentId:token,token".
 * Each entry must trace to the asset's mastery record disposition
 * (kw2/records/<slug>.json) — check-kw2 section 10 guards the uranium entry. */
export const ASSET_INTENT_EXCLUDE: Record<string, string[]> = {
  uranium: ["F6:price,asset,scrap"],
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
    if (!v || seen.has(n) || isDenied(lang, v, asset.slug)) return;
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
  for (const intent of INTENTS_BY_KIND[asset.kind] ?? INTENTS_BY_KIND.stock) {
    // Per-asset intent exclusions: uranium has no legal retail scrap market
    // (its mastery record dispositions F6 scrap as never-render), so the
    // industrial kind's scrap intent must not compose for it.
    if ((ASSET_INTENT_EXCLUDE[asset.slug] ?? []).includes(`${intent.id}:${intent.tokens.join(",")}`)) continue;
    push(build(intent.tokens)); if (out.length >= limit) return out;
  }
  // F4 grade variants from the catalog dimensions (gold karats / silver fineness).
  // The karat WORD rides along (visibility fix 2026-12-23): tok("karat")
  // returns "" by design, so the old form appended a bare number —
  // "ოქრო ფასი დღეს 24" — a broken keyword-stuffing fragment in every
  // language. kwOf(lang, "karat") is the dictionary word (عيار/karat/კარატი).
  if (asset.slug === "gold" && asset.karats) for (const k of asset.karats.slice(0, 4)) { push(build(["price", "asset", "today"]) + " " + kwOf(lang, "karat") + " " + k); if (out.length >= limit) return out; }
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
      if (v && !seen.has(n) && !isDenied(lang, v, asset.slug)) { seen.add(n); out.push({ text: v, slug: asset.slug }); break; }
    }
    if (out.length >= 10) break;
  }
  return out;
}
