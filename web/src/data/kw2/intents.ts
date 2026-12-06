// Layer C intent families (Phase-1 plan section 1.2, F1-F10) as composable
// token sequences over the existing dict kw.* vocabulary. Tokens are resolved
// by composePhrases() in src/data/kw2.ts: "price"/"asset" form the head (in
// the language's own word order, read off its ui.title template like
// scripts/expand-keywords-v3.mjs does); every other token appends a dict word,
// the country name, the currency code, a unit label or a catalog dimension.
// No per-language strings live here — a language composes only from words its
// own dictionary already carries.
export type Intent = { id: string; tokens: string[] };

const F1: Intent = { id: "F1", tokens: ["price", "asset", "today"] };
const F1C: Intent = { id: "F1", tokens: ["price", "asset", "today", "country"] };
const F2: Intent = { id: "F2", tokens: ["price", "asset", "live"] };
const F3G: Intent = { id: "F3", tokens: ["price", "asset", "per_gram"] };
const F3O: Intent = { id: "F3", tokens: ["price", "asset", "ounce"] };
const F3U: Intent = { id: "F3", tokens: ["price", "asset", "unit"] };
const F7C: Intent = { id: "F7", tokens: ["asset", "price", "chart"] };
const F7F: Intent = { id: "F7", tokens: ["asset", "price", "forecast"] };
const F7H: Intent = { id: "F7", tokens: ["asset", "price", "history"] };
const F7N: Intent = { id: "F7", tokens: ["asset", "price", "news"] };
const F7U: Intent = { id: "F7", tokens: ["asset", "price", "futures"] };
const F8: Intent = { id: "F8", tokens: ["price", "asset", "cur"] };
const F10: Intent = { id: "F10", tokens: ["price", "asset"] };

export const INTENTS_BY_KIND: Record<string, Intent[]> = {
  precious: [F1, F1C, F2, F3G, F3O,
    { id: "F5", tokens: ["price", "asset", "bar"] },
    { id: "F6", tokens: ["price", "asset", "used", "today"] },
    { id: "F6", tokens: ["price", "asset", "scrap"] },
    { id: "F6", tokens: ["price", "asset", "jewelry"] },
    F7C],
  industrial: [F1, F1C, F2, F3U,
    { id: "F6", tokens: ["price", "asset", "scrap"] },
    F7C, F7U],
  energy: [F1, F1C, F2, F3U, F7U, F7F, F7N],
  agri: [F1, F1C, F2, F3U, F7U, F7C],
  crypto: [F1, F1C, F2, F8, F7F, F7C, F10],
  forex: [
    { id: "F1", tokens: ["asset", "rate", "today"] },
    { id: "F8", tokens: ["asset", "rate", "country"] },
    { id: "F7", tokens: ["asset", "rate", "chart"] },
    { id: "F8", tokens: ["asset", "convert"] },
    F7F],
  stock: [F1, F1C, F2, F7C, F7N],
  index: [F1, F1C, F2, F7C, F7N],
};
export const GENERAL_INTENTS: Intent[] = [F10, F1];
