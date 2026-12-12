// Usage: node scripts/check-i18n.mjs <code> [<code> ...] [--dir=<dict dir>]   (run from web/)
// --dir points the check at another dictionary directory (e.g. src/i18n/lang-world
// for the world build set); the English reference always comes from src/i18n/lang.
import fs from "node:fs";
const en = JSON.parse(fs.readFileSync("src/i18n/lang/en.json", "utf8"));
const dirArg = process.argv.find((a) => a.startsWith("--dir="));
const DIR = dirArg ? dirArg.slice(6) : "src/i18n/lang";
const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
// Script-leak guard (2026-12-12 audit): a dictionary must not contain letters
// from a script its language does not use (e.g. Arabic words inside Hindi or
// Tigrinya strings, Greek/Cyrillic/Hebrew look-alike letters inside Ethiopic).
const SCRIPTS = [
  ["arabic", /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/, new Set(["ar", "fa", "ur", "ps", "ckb", "bal", "sd"])],
  ["hebrew", /[\u0590-\u05FF]/, new Set(["he"])],
  ["greek", /[\u0370-\u03FF]/, new Set(["el"])],
  ["cyrillic", /[\u0400-\u04FF]/, new Set(["bg", "kk", "ky", "mn", "ru", "sr", "tg", "tt", "uk"])],
];
// English-sentence guard: a value identical to English with 3+ words is an
// untranslated string baked into the dictionary, except these reviewed keys:
// conv_result is a pure placeholder formula, tasi is an index proper name,
// dv_crypto keeps the loanword "Crypto" + tickers, and "per gram" is already
// correct wording in the languages that share it (ca/id/jv/mad/min/nl/no/su/sv).
const SAME_OK = new Set(["ui.conv_result", "assets.tasi", "ui.dv_crypto", "ui.lg_making_g"]);

// Legal numeric/link parity guard (2026-12-12 translation audit): numbers,
// emails and domains in legal.* must match en (digit scripts and thousands/
// decimal separators normalised). This is the check that would have caught
// the en/ar legal update never reaching the other 95 languages. Known
// pre-existing staleness is BASELINED below, not hidden: baselined
// mismatches print as warnings with counts, and any NEW mismatch (a key or
// language not in the baseline, or ar/en regressing) fails the check.
// Remove baseline entries as the 95-language legal retranslation lands.
const LEGAL_STALE_ALL = new Set(["legal.about[3]", "legal.privacy[1]", "legal.terms[0]", "legal.cookies[1]"]);
const LEGAL_BASELINE = {
  // extra "10/day" API limit not in en (audit dict §4)
  "legal.developers[2]": new Set(["am","km","ml","my","ps","ta","as","gn","gu","ha","ht","ig","jv","kk","kn","ky","lo","mg","mn","mr","or","pa","qu","rw","sd","so","sq","te","tg","ti","tk","yo"]),
  "legal.methodology[4]": new Set(["fi"]), // fi adds the 215-country figure
  // xh/zu attach the ku- locative prefix to domains/emails (ku-radarprice.org)
  "legal.about[0]": new Set(["xh","zu"]),
  "legal.methodology[6]": new Set(["xh","zu"]),
  "legal.contact[0]": new Set(["zu"]),
};
const DIGIT_MAP = {};
"٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯".split("").forEach((c, i) => { DIGIT_MAP[c] = String(i % 10); });
const legalNums = (s) => {
  const t = String(s).split("").map((c) => DIGIT_MAP[c] ?? c).join("")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|org|net|info|io)/gi, " ")
    .replace(/(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)+(?:com|org|net|info|io)/gi, " ");
  return (t.match(/\d+(?:[.,\u00a0 ]\d+)?/g) || []).map((tok) =>
    /^\d{1,3}[.,\u00a0 ]\d{3}$/.test(tok) ? tok.replace(/[.,\u00a0 ]/g, "")
    : /^\d+[.,]\d+$/.test(tok) ? tok.replace(",", ".") : tok).sort().join(",");
};
const legalLinks = (s) =>
  (String(s).match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|org|net|info|io)|(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)+(?:com|org|net|info|io)/gi) || [])
    .map((x) => x.toLowerCase()).sort().join(",");
const legalWarn = {};
function checkLegalParity(code, d, errs) {
  if (code === "en" || !d.legal) return;
  // Contact email is a hard requirement in every language (fixed 2026-12-12).
  if (!String(d.legal.contact?.[0] ?? "").includes("support@radarprice.org"))
    errs.push("legal.contact[0]: missing support@radarprice.org");
  for (const [sec, arr] of Object.entries(en.legal)) {
    arr.forEach((v, i) => {
      const dv = d.legal[sec]?.[i];
      if (typeof dv !== "string") return; // walk() already reports it
      if (legalNums(v) === legalNums(dv) && legalLinks(v) === legalLinks(dv)) return;
      const key = `legal.${sec}[${i}]`;
      const baselined = (LEGAL_STALE_ALL.has(key) && code !== "ar") || LEGAL_BASELINE[key]?.has(code);
      if (baselined) legalWarn[key] = (legalWarn[key] ?? 0) + 1;
      else errs.push(`${key}: numbers/links differ from en (en nums [${legalNums(v)}] links [${legalLinks(v)}]; ${code} nums [${legalNums(dv)}] links [${legalLinks(dv)}])`);
    });
  }
}

let bad = 0;
function walk(a, b, path, errs, stat, code) {
  if (typeof a === "string") {
    if (typeof b !== "string" || !b.trim()) { errs.push(`${path}: missing/empty`); return; }
    if (ph(a) !== ph(b)) errs.push(`${path}: placeholders ${ph(a)} vs ${ph(b)}`);
    for (const [name, rx, ok] of SCRIPTS)
      if (!ok.has(code) && rx.test(b)) errs.push(`${path}: ${name}-script leak`);
    if (code !== "en" && a === b && !SAME_OK.has(path) && (b.match(/[A-Za-z]{3,}/g) || []).length >= 3)
      errs.push(`${path}: identical to English sentence (untranslated)`);
    stat.total++; if (a === b) stat.same++; return;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) { errs.push(`${path}: array length`); return; }
    a.forEach((x, i) => walk(x, b[i], `${path}[${i}]`, errs, stat, code)); return;
  }
  if (b === undefined || typeof b !== "object") { errs.push(`${path}: missing`); return; }
  for (const k of Object.keys(a)) walk(a[k], b[k], path ? `${path}.${k}` : k, errs, stat, code);
  for (const k of Object.keys(b)) if (!(k in a)) errs.push(`extra key ${path}.${k}`);
}
for (const code of process.argv.slice(2).filter((a) => !a.startsWith("--dir="))) {
  const errs = [], stat = { total: 0, same: 0 };
  let d;
  try { d = JSON.parse(fs.readFileSync(`${DIR}/${code}.json`, "utf8")); } catch (e) { console.log(`${code}: INVALID JSON (${e.message})`); bad++; continue; }
  walk(en, d, "", errs, stat, code);
  checkLegalParity(code, d, errs);
  if (code !== "en" && stat.total && stat.same / stat.total > 0.35) errs.push(`${Math.round((stat.same / stat.total) * 100)}% of strings identical to English (untranslated?)`);
  console.log(errs.length ? `${code}: FAIL (${errs.length})\n  ` + errs.slice(0, 12).join("\n  ") : `${code}: OK`);
  if (errs.length) bad++;
}
const warnKeys = Object.keys(legalWarn);
if (warnKeys.length)
  console.log(`legal parity: ${warnKeys.map((k) => `${k} stale in ${legalWarn[k]} lang(s)`).join("; ")} (baselined pre-existing staleness, see LEGAL_BASELINE)`);
process.exit(bad ? 1 : 0);
