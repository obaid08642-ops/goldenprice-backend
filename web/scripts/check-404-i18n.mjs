// check-404-i18n.mjs — audit 2026-12-24: the 404 shell copy existed only
// in ar/en, so the other 95 languages rendered an English page under
// their own URL (and he, an RTL language, got no dir=rtl at all).
// Pins: copy is build-time extracted from EXISTING dictionary keys for
// every language in ALL_LANGS, ar/en keep their exact previous strings,
// dir/bcp come from ALL_LANGS (not a hand-list), and the sampled
// dictionaries really carry the mapped keys with localized values.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "src/pages/404.astro"), "utf8");
const langs = readFileSync(join(root, "src/data/languages.ts"), "utf8");

// Build-time extraction from the dictionaries, all languages.
assert.match(src, /import "\.\.\/i18n\/load";/);
assert.match(src, /import \{ t, assetLabel \} from "\.\.\/i18n\/ui";/);
assert.match(src, /i18n: Object\.fromEntries\(ALL_LANGS\.map/);
for (const key of ["nav_main", "dv_notfound", "card_browse", "card_visit", "nav_rates", "cat_crypto", "nw_title", "nav_all"])
  assert.ok(src.includes(`t(l.code, "${key}")`), `404 must read ui.${key}`);
assert.ok(src.includes('assetLabel(l.code, "gold")'), "404 must read assets.gold");
// No ar/en-only client ternary, no English lang-tagging fallback.
assert.ok(!src.includes('const T404 = lang === "ar"'), "ar/en-only T404 must be gone");
assert.ok(!src.includes('el.lang = "en"'), "English fallback tagging must be gone");
assert.match(src, /const T404 = \(own\(R\.i18n, lang\) && R\.i18n\[lang\]\) \|\| R\.i18n\.en;/);
// ar/en exact previous copy preserved.
for (const s of ["الصفحة غير موجودة", "تخطَّ إلى المحتوى", "Page not found", "Skip to content", "الذهاب إلى أقرب صفحة منشورة"])
  assert.ok(src.includes(s), `exact ar/en copy missing: ${s}`);
// dir/bcp from ALL_LANGS; he is rtl there (the old hand-list missed it).
assert.match(src, /dirs: Object\.fromEntries\(ALL_LANGS\.map\(\(l\) => \[l\.code, l\.dir\]\)\)/);
assert.match(src, /document\.documentElement\.dir = R\.dirs\[lang\] \|\| "ltr";/);
assert.match(langs, /\{ code: "he",[^}]*dir: "rtl"/);
assert.ok(!src.includes('"bal", "ckb", "fa", "ps", "sd", "ur"'), "hand RTL list must be gone");
// Skip link: Base.astro precedent for languages with no skip key.
assert.match(src, /skip\.setAttribute\("aria-label", T404\.h\)/);
// Title + meta description localize too.
assert.match(src, /document\.title = "404 – " \+ T404\.brand;/);
assert.match(src, /id="desc404"/);

// Sampled dictionaries carry every mapped key, localized (not English),
// and the heading split yields a clean first sentence.
const first = (s) => s.split(/(?<=[.!?؟。])\s+/)[0];
const samples = {
  ar: "src/i18n/lang/ar.json", he: "src/i18n/lang/he.json",
  ka: "src/i18n/lang-world/ka.json",
};
const en = JSON.parse(readFileSync(join(root, "src/i18n/lang/en.json"), "utf8"));
for (const [code, rel] of Object.entries(samples)) {
  const d = JSON.parse(readFileSync(join(root, rel), "utf8"));
  for (const key of ["nav_main", "dv_notfound", "card_browse", "card_visit", "nav_rates", "cat_crypto", "nw_title", "nav_all"]) {
    assert.equal(typeof d.ui[key], "string", `${code} ui.${key} missing`);
    assert.notEqual(d.ui[key], en.ui[key], `${code} ui.${key} must not be the English string`);
  }
  assert.equal(typeof d.assets.gold, "string", `${code} assets.gold missing`);
  assert.notEqual(d.assets.gold, en.assets.gold, `${code} assets.gold must be localized`);
  const h = first(d.ui.dv_notfound);
  assert.ok(h.length >= 3 && !h.includes("ID"), `${code} heading split failed: ${h}`);
}
console.log("404-i18n: all pins pass (ar/he/ka sampled, 97-language extraction)");
