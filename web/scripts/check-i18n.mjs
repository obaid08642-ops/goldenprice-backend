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
const SAME_OK = new Set(["ui.conv_result", "assets.tasi", "ui.dv_crypto", "ui.lg_making_g",
  // Proper names / unit labels identical by design (2026-12-23 widening below):
  "ui.fuel_tier_super_premium", "assets.euro-stoxx-50", "ui.u_mbf", "ui.vat_rate", "ui.u_shortton", "ui.tax_vat"]);

// Legal numeric/link parity guard (2026-12-12 translation audit): numbers,
// emails and domains in legal.* must match en (digit scripts and thousands/
// decimal separators normalised). This is the check that would have caught
// the en/ar legal update never reaching the other 95 languages.
// Re-verified 2026-12-13 against main 61b27b7 (97 dicts x 1071 keys): the
// 95-language legal retranslation has landed (#580) — support email,
// aboutads.info, adssettings.google.com, 198 and 2026 are present in
// 97/97 dicts — so the blanket LEGAL_STALE_ALL baseline for
// about[3]/privacy[1]/terms[0]/cookies[1] in every non-ar language is
// removed. The only remaining parity warnings (24 cells) are verified
// false positives, baselined explicitly per language below, not hidden:
// baselined mismatches print as warnings with counts, and any NEW
// mismatch (a key or language not in the baseline) fails the check.
// Phase 6 legal rewrite landed en+ar only; Phase 10 retranslated the 3
// stale paragraphs (privacy[2]/privacy[4]/cookies[0]) into the other 95
// languages, machine-translated and flagged for native/legal review in
// docs/ops/legal-mt-review.md. No blanket stale baseline remains: any
// numbers/links mismatch in those paragraphs now fails the check.
const LEGAL_STALE_ALL = new Set();
// Phase 15 translation review (2026-12-31): the xh/zu ku-/no- and he
// prefix-attached emails/domains (ku-support@radarprice.org) were fixed
// to keep the address verbatim, and legalNums now compares dates by
// day+year (month component dropped in every form), so numeric-month dates
// (2026-12-31 in ja/ko/vi/zh/zh-tw and 24 further languages whose MT had
// left "December" untranslated) no longer need baselining. Remaining
// baseline: 3 cells, all verified false positives.
const LEGAL_BASELINE = {
  "legal.methodology[4]": new Set(["fi"]), // fi adds the 215-country figure
  // ko writes "third-party" as 제3자, adding a "3" en spells out
  "legal.privacy[1]": new Set(["ko"]),
  "legal.cookies[1]": new Set(["ko"]),
};
const DIGIT_MAP = {};
"٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯".split("").forEach((c, i) => { DIGIT_MAP[c] = String(i % 10); });
const legalNums = (s) => {
  // Dates compare by day+year: drop the month component in every form
  // (en "31 December 2026", ISO "2026-12-31", CJK "2026年12月31日",
  // vi "31 tháng 12 năm 2026"); spelled-out months in other languages
  // carry no digit, so they already reduce to day+year.
  const t = String(s).split("").map((c) => DIGIT_MAP[c] ?? c).join("")
    .replace(/\b(January|February|April|June|July|August|September|October|November|December)\b/gi, " ")
    .replace(/(\d{4})-\d{1,2}-(\d{1,2})\b/g, "$1 $2")
    .replace(/\d{1,2}\s*[月월]/g, " ")
    .replace(/tháng\s*\d{1,2}\b/gi, " ")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:com|org|net|info|io)/gi, " ")
    .replace(/(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)+(?:com|org|net|info|io)/gi, " ");
  // Space/NBSP only joins a thousands group (exactly 3 digits), so a
  // normalised "11 12 2026" stays three numbers, not "11 12" + 2026.
  return (t.match(/\d+(?:[.,]\d+|[ \u00a0]\d{3}\b)?/g) || []).map((tok) =>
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
      const baselined = LEGAL_BASELINE[key]?.has(code) || (code !== "ar" && LEGAL_STALE_ALL.has(key));
      if (baselined) legalWarn[key] = (legalWarn[key] ?? 0) + 1;
      else errs.push(`${key}: numbers/links differ from en (en nums [${legalNums(v)}] links [${legalLinks(v)}]; ${code} nums [${legalNums(dv)}] links [${legalLinks(dv)}])`);
    });
  }
}

// Identical-to-English ratchet (Phase 2 slice C, audit 14 finding 5):
// most identical strings are proper nouns/units by design, concentrated in
// small Latin-script languages (ceb/hil/ilo/fil). Ceilings are the measured
// 2026-12-31 counts (strings >3 chars identical to en, after cleanup
// ceb 83->81, hil 83->81, ilo 81->79); the count may only go DOWN — any
// new untranslated string that pushes a language over its ceiling fails.
const IDENTICAL_CEILING = {"as":12,"bal":32,"ca":47,"ceb":81,"ckb":22,"et":37,"gn":45,"gu":23,"ha":56,"hil":81,"ht":45,"hy":31,"ig":59,"ilo":79,"jv":59,"ka":31,"kk":31,"kn":23,"ku":41,"ky":23,"lo":23,"lt":35,"lv":34,"mad":57,"mg":40,"min":59,"mn":22,"mr":32,"ny":47,"om":40,"or":32,"pa":23,"qu":47,"rw":45,"sd":32,"sl":41,"sn":53,"so":42,"sq":42,"su":57,"te":12,"tg":22,"ti":32,"tk":46,"tt":31,"xh":47,"yo":37,"zu":38,"am":11,"ar":10,"az":41,"bg":29,"bn":11,"cs":38,"da":58,"de":51,"el":36,"es":44,"fa":10,"fi":42,"fil":77,"fr":67,"he":14,"hi":12,"hr":46,"hu":36,"id":57,"it":45,"ja":14,"km":31,"ko":12,"ml":11,"ms":56,"my":31,"ne":12,"nl":70,"no":58,"pl":45,"ps":11,"pt":44,"ro":51,"ru":28,"si":12,"sk":39,"sr":35,"sv":62,"sw":40,"ta":13,"th":34,"tr":41,"uk":28,"ur":10,"uz":45,"vi":47,"zh-tw":17,"zh":16};
let bad = 0;
function walk(a, b, path, errs, stat, code) {
  if (typeof a === "string") {
    if (typeof b !== "string" || !b.trim()) { errs.push(`${path}: missing/empty`); return; }
    if (ph(a) !== ph(b)) errs.push(`${path}: placeholders ${ph(a)} vs ${ph(b)}`);
    for (const [name, rx, ok] of SCRIPTS)
      if (!ok.has(code) && rx.test(b)) errs.push(`${path}: ${name}-script leak`);
    // 2026-12-23: also catch 3+-word phrases with only 2 long words
    // ("Year to date" in fil escaped the 3-long-word rule untranslated).
    if (code !== "en" && a === b && !SAME_OK.has(path) &&
        ((b.match(/[A-Za-z]{3,}/g) || []).length >= 3 ||
         (b.trim().split(/\s+/).length >= 3 && (b.match(/[A-Za-z]{3,}/g) || []).length >= 2)))
      errs.push(`${path}: identical to English sentence (untranslated)`);
    stat.total++; if (a === b) { stat.same++; if (b.length > 3) stat.sameLong = (stat.sameLong ?? 0) + 1; } return;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) { errs.push(`${path}: array length`); return; }
    a.forEach((x, i) => walk(x, b[i], `${path}[${i}]`, errs, stat, code)); return;
  }
  if (b === undefined || typeof b !== "object") { errs.push(`${path}: missing`); return; }
  for (const k of Object.keys(a)) walk(a[k], b[k], path ? `${path}.${k}` : k, errs, stat, code);
  for (const k of Object.keys(b)) if (!(k in a)) errs.push(`extra key ${path}.${k}`);
}
const codes = process.argv.slice(2).filter((a) => !a.startsWith("--dir="));
if (!codes.length) { console.log("FAIL: no language codes given (vacuous pass refused)"); process.exit(1); }
for (const code of codes) {
  const errs = [], stat = { total: 0, same: 0 };
  let d;
  try { d = JSON.parse(fs.readFileSync(`${DIR}/${code}.json`, "utf8")); } catch (e) { console.log(`${code}: INVALID JSON (${e.message})`); bad++; continue; }
  walk(en, d, "", errs, stat, code);
  checkLegalParity(code, d, errs);
  if (code !== "en" && IDENTICAL_CEILING[code] != null && (stat.sameLong ?? 0) > IDENTICAL_CEILING[code])
    errs.push(`${stat.sameLong} strings identical to English exceeds ceiling ${IDENTICAL_CEILING[code]} (ratchet: translate, do not raise)`);
  if (code !== "en" && stat.total && stat.same / stat.total > 0.35) errs.push(`${Math.round((stat.same / stat.total) * 100)}% of strings identical to English (untranslated?)`);
  console.log(errs.length ? `${code}: FAIL (${errs.length})\n  ` + errs.slice(0, 12).join("\n  ") : `${code}: OK`);
  if (errs.length) bad++;
}
const warnKeys = Object.keys(legalWarn);
if (warnKeys.length)
  console.log(`legal parity: ${warnKeys.map((k) => `${k} stale in ${legalWarn[k]} lang(s)`).join("; ")} (baselined pre-existing staleness, see LEGAL_BASELINE)`);
process.exit(bad ? 1 : 0);
