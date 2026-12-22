import type { Lang } from "../data/languages";
export interface Dict { ui: Record<string, string>; assets: Record<string, string>; kw: Record<string, string>; legal: Record<string, string[]>; content?: Record<string, { about: string; drivers: string[]; uses?: string[] }> }
// 129: the registry and every section were plain objects read by bare
// key, so a prototype key (constructor/toString/__proto__) resolved to
// an inherited Object member instead of a missing key: hasDict lied,
// t()/legalOf() threw inside fill/map and took the page render down,
// assetLabel/kwOf returned a function/undefined as display text, and
// registering "__proto__" replaced the registry's prototype. A poisoned
// dict value (number/array/null from a malformed dict file) threw the
// same way. Own-property reads only, shape-valid values only, and
// anything else degrades to the existing en/key fallback — real dicts
// and keys are byte-identical.
const dicts: Record<string, Dict> = Object.create(null);
const own = (o: unknown, k: string): unknown =>
  o != null && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k)
    ? (o as Record<string, unknown>)[k]
    : undefined;
const dictOf = (lang: string): Dict | undefined => {
  const d = own(dicts, lang);
  return d != null && typeof d === "object" ? (d as Dict) : undefined;
};
const pick = <T>(lang: Lang, section: "ui" | "assets" | "kw" | "legal" | "content", k: string, valid: (v: unknown) => v is T): T | undefined => {
  const v = own(own(dictOf(lang), section), k);
  if (valid(v)) return v;
  const en = own(own(dictOf("en"), section), k);
  return valid(en) ? en : undefined;
};
const isStr = (v: unknown): v is string => typeof v === "string";
export const registerDict = (lang: string, d: Dict) => { if (d != null && typeof d === "object") dicts[lang] = d; };
export const hasDict = (lang: string) => dictOf(lang) !== undefined;
const fill = (s: string, v: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, n) => {
    const x = own(v, n);
    return typeof x === "string" ? x : typeof x === "number" && Number.isFinite(x) ? String(x) : "";
  });
export const t = (lang: Lang, k: string, v: Record<string, string | number> = {}) => fill(pick(lang, "ui", k, isStr) ?? k, v);
export const assetLabel = (lang: Lang, slug: string, fallback = slug) => pick(lang, "assets", slug, isStr) ?? fallback;
export const contentOf = (lang: Lang, slug: string) =>
  pick(lang, "content", slug, (c): c is { about: string; drivers: string[]; uses?: string[] } =>
    c != null && typeof c === "object" && typeof (c as { about?: unknown }).about === "string" && Array.isArray((c as { drivers?: unknown }).drivers));
export const kwOf = (lang: Lang, k: string) => pick(lang, "kw", k, isStr) ?? k;
export const legalOf = (lang: Lang, page: string, site: string) =>
  (pick(lang, "legal", page, Array.isArray) ?? []).filter((p): p is string => typeof p === "string").map((p) => fill(p, { site }));
