// sr/no region-locale truth (gap scan 2026-12-24).
// languages.ts declares bcp sr-Latn (Latin-script Serbian) and nb
// (Bokmål), and og:locale already derives sr_*/nb_* from bcpOf — but
// regionLocale() emitted plain `${l}-${cc}`, so country pages carried
// <html lang>/hreflang/sitemap/inLanguage sr-RS (implies the Cyrillic
// default) and no-NO (macrolanguage), disagreeing with og:locale on
// the same page. regionLocale, Base.astro's alternate normalisation
// and check-a11y's mirror must all emit sr-Latn-<CC> / nb-<CC>.
// Run: node web/scripts/region-locale-sr-no.test.mjs [repo-root]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const langs = read("web/src/data/languages.ts");
const base = read("web/src/layouts/Base.astro");
const a11y = read("web/scripts/check-a11y.mjs");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("bcp declarations unchanged (sr-Latn / nb)",
  langs.includes('bcp: "sr-Latn"') && langs.includes('bcp: "nb"'));
check("regionLocale emits sr-Latn-<CC>", langs.includes('l === "sr" ? `sr-Latn-${cc}`'));
check("regionLocale emits nb-<CC>", langs.includes('l === "no" ? `nb-${cc}`'));
check("regionLocale keeps zh-Hant-<CC>", langs.includes('l === "zh-tw" ? `zh-Hant-${cc}`'));
check("Base normalises sr-<CC> alternates", base.includes('.replace(/^sr-([A-Z]{2})$/, "sr-Latn-$1")'));
check("Base normalises no-<CC> alternates", base.includes('.replace(/^no-([A-Z]{2})$/, "nb-$1")'));
check("check-a11y mirror emits sr-Latn-<CC>", a11y.includes('lang === "sr" ? `sr-Latn-${cc.toUpperCase()}`'));
check("check-a11y mirror emits nb-<CC>", a11y.includes('lang === "no" ? `nb-${cc.toUpperCase()}`'));
for (const tag of ["sr-Latn-RS", "nb-NO", "zh-Hant-TW", "ar-EG"]) {
  let ok = true;
  try { Intl.getCanonicalLocales(tag); } catch { ok = false; }
  check(`emitted locale ${tag} is valid BCP 47`, ok);
}

if (fails) { console.log(`region-locale-sr-no: ${fails} FAIL`); process.exit(1); }
console.log("region-locale-sr-no: OK");
