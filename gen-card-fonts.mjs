// gen-card-fonts.mjs — build the per-script subset fonts for the localized
// share cards (card.js v2) and emit one base64 .b64 file per family+weight (like the
// existing card-fonts.js, so the repo stays text-only for uploads).
//
// Usage:  node gen-card-fonts.mjs <webRoot> <outDir>
//   <webRoot>  a web/ tree containing src/i18n/lang/*.json (+ lang-world/)
//   <outDir>   where the subset .ttf files and card-fonts-i18n.js are written
//
// Charset per script family = every character the cards can actually print:
//   * all strings in the ui + assets sections of that family's dictionaries
//   * every country name (Intl.DisplayNames) in the family's languages
//   * month / weekday names (Intl.DateTimeFormat) in those languages
//   * a fixed punctuation / digit / currency block (Latin digits everywhere —
//     the site's fmt() forces -u-nu-latn, and the cards mirror it)
// Subsetting: fontTools (python3 -m fontTools.subset), layout features kept
// (Arabic joining / Indic shaping live in GSUB/GPOS).
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const args = process.argv.slice(2);
let stageDir = null;
function fail(msg) {
  if (stageDir) { try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { /* best effort */ } }
  console.error(`gen-card-fonts: FAIL ${msg}`);
  process.exit(1);
}
if (args.length !== 2) fail("usage: node gen-card-fonts.mjs <webRoot> <outDir>");
const [webRoot, outDir] = args;
// Validate both roots before creating or writing anything: a mistyped
// webRoot used to subset fonts from COMMON alone and overwrite good .b64
// files with glyph-poor ones, exit 0.
for (const [label, dir] of [["webRoot", webRoot], ["outDir", outDir]]) {
  let st = null;
  try { st = fs.lstatSync(dir); } catch { /* outDir may not exist yet */ }
  if (label === "webRoot" && !st) fail(`webRoot ${dir} does not exist`);
  if (st && (st.isSymbolicLink() || !st.isDirectory())) fail(`${label} ${dir} is not a real directory`);
}
try { fs.mkdirSync(outDir, { recursive: true }); } catch (e) { fail(`cannot create outDir ${outDir}: ${e.code || e.message}`); }

const NOTO = "/usr/share/fonts/truetype/noto";
const CJK = "/usr/share/fonts/opentype/noto";

// lang code -> { bcp, family }. Mirror of web/src/data/languages.ts (bcp/dir)
// plus the script family whose subset font covers the language.
export const LANG_FONT = {
  en: ["en", "base"], ar: ["ar", "arabic"], es: ["es", "base"], fr: ["fr", "base"], de: ["de", "base"], pt: ["pt", "base"],
  ru: ["ru", "base"], tr: ["tr", "base"], id: ["id", "base"], hi: ["hi", "devanagari"], zh: ["zh-CN", "cjk-sc"],
  "zh-tw": ["zh-TW", "cjk-tc"], ja: ["ja", "cjk-jp"], ko: ["ko", "cjk-kr"], vi: ["vi", "base"], th: ["th", "thai"],
  it: ["it", "base"], nl: ["nl", "base"], pl: ["pl", "base"], ro: ["ro", "base"], el: ["el", "base"], cs: ["cs", "base"],
  hu: ["hu", "base"], sv: ["sv", "base"], uk: ["uk", "base"], bn: ["bn", "bengali"], ur: ["ur", "arabic"], fa: ["fa", "arabic"],
  ms: ["ms", "base"], sw: ["sw", "base"], he: ["he", "hebrew"], sr: ["sr-Latn", "base"], bg: ["bg", "base"], hr: ["hr", "base"],
  sk: ["sk", "base"], da: ["da", "base"], no: ["nb", "base"], fi: ["fi", "base"], az: ["az", "base"], hy: ["hy", "armenian"],
  uz: ["uz", "base"], ne: ["ne", "devanagari"], si: ["si", "sinhala"], fil: ["fil", "base"], ps: ["ps", "arabic"],
  am: ["am", "ethiopic"], my: ["my", "myanmar"], ml: ["ml", "malayalam"], km: ["km", "khmer"], ta: ["ta", "tamil"],
  ka: ["ka", "georgian"], as: ["as", "bengali"], gn: ["gn", "base"], gu: ["gu", "gujarati"], ha: ["ha", "base"],
  ht: ["ht", "base"], ig: ["ig", "base"], jv: ["jv", "base"], kk: ["kk", "base"], kn: ["kn", "kannada"], ky: ["ky", "base"],
  lo: ["lo", "lao"], mg: ["mg", "base"], mn: ["mn", "base"], mr: ["mr", "devanagari"], or: ["or", "oriya"], pa: ["pa", "gurmukhi"],
  qu: ["qu", "base"], rw: ["rw", "base"], sd: ["sd", "arabic"], so: ["so", "base"], sq: ["sq", "base"], te: ["te", "telugu"],
  tg: ["tg", "base"], ti: ["ti", "ethiopic"], tk: ["tk", "base"], yo: ["yo", "base"], om: ["om", "base"], ca: ["ca", "base"],
  sl: ["sl", "base"], lt: ["lt", "base"], lv: ["lv", "base"], et: ["et", "base"], ku: ["ku", "base"], ckb: ["ckb", "arabic"],
  zu: ["zu", "base"], ny: ["ny", "base"], sn: ["sn", "base"], xh: ["xh", "base"],
};

// family -> [regular source, bold source] (TTC faces for CJK: [path, faceIdx])
const FAMILY_SRC = {
  base: [`${NOTO}/NotoSans-Regular.ttf`, `${NOTO}/NotoSans-Bold.ttf`],
  arabic: [`${NOTO}/NotoSansArabic-Regular.ttf`, `${NOTO}/NotoSansArabic-Bold.ttf`],
  devanagari: [`${NOTO}/NotoSansDevanagari-Regular.ttf`, `${NOTO}/NotoSansDevanagari-Bold.ttf`],
  bengali: [`${NOTO}/NotoSansBengali-Regular.ttf`, `${NOTO}/NotoSansBengali-Bold.ttf`],
  tamil: [`${NOTO}/NotoSansTamil-Regular.ttf`, `${NOTO}/NotoSansTamil-Bold.ttf`],
  telugu: [`${NOTO}/NotoSansTelugu-Regular.ttf`, `${NOTO}/NotoSansTelugu-Bold.ttf`],
  malayalam: [`${NOTO}/NotoSansMalayalam-Regular.ttf`, `${NOTO}/NotoSansMalayalam-Bold.ttf`],
  kannada: [`${NOTO}/NotoSansKannada-Regular.ttf`, `${NOTO}/NotoSansKannada-Bold.ttf`],
  gujarati: [`${NOTO}/NotoSansGujarati-Regular.ttf`, `${NOTO}/NotoSansGujarati-Bold.ttf`],
  gurmukhi: [`${NOTO}/NotoSansGurmukhi-Regular.ttf`, `${NOTO}/NotoSansGurmukhi-Bold.ttf`],
  oriya: [`${NOTO}/NotoSansOriya-Regular.ttf`, `${NOTO}/NotoSansOriya-Bold.ttf`],
  khmer: [`${NOTO}/NotoSansKhmer-Regular.ttf`, `${NOTO}/NotoSansKhmer-Bold.ttf`],
  thai: [`${NOTO}/NotoSansThai-Regular.ttf`, `${NOTO}/NotoSansThai-Bold.ttf`],
  lao: [`${NOTO}/NotoSansLao-Regular.ttf`, `${NOTO}/NotoSansLao-Bold.ttf`],
  myanmar: [`${NOTO}/NotoSansMyanmar-Regular.ttf`, `${NOTO}/NotoSansMyanmar-Bold.ttf`],
  sinhala: [`${NOTO}/NotoSansSinhala-Regular.ttf`, `${NOTO}/NotoSansSinhala-Bold.ttf`],
  ethiopic: [`${NOTO}/NotoSansEthiopic-Regular.ttf`, `${NOTO}/NotoSansEthiopic-Bold.ttf`],
  armenian: [`${NOTO}/NotoSansArmenian-Regular.ttf`, `${NOTO}/NotoSansArmenian-Bold.ttf`],
  georgian: [`${NOTO}/NotoSansGeorgian-Regular.ttf`, `${NOTO}/NotoSansGeorgian-Bold.ttf`],
  hebrew: [`${NOTO}/NotoSansHebrew-Regular.ttf`, `${NOTO}/NotoSansHebrew-Bold.ttf`],
  "cjk-sc": [[`${CJK}/NotoSansCJK-Regular.ttc`, 2], [`${CJK}/NotoSansCJK-Bold.ttc`, 2]],
  "cjk-tc": [[`${CJK}/NotoSansCJK-Regular.ttc`, 3], [`${CJK}/NotoSansCJK-Bold.ttc`, 3]],
  "cjk-jp": [[`${CJK}/NotoSansCJK-Regular.ttc`, 0], [`${CJK}/NotoSansCJK-Bold.ttc`, 0]],
  "cjk-kr": [[`${CJK}/NotoSansCJK-Regular.ttc`, 1], [`${CJK}/NotoSansCJK-Bold.ttc`, 1]],
};

// Country codes the cards serve (mirror of card.js CC_CUR keys).
const CC = ["EG","SA","AE","KW","QA","BH","OM","JO","LB","IQ","LY","TN","DZ","MA","SD","YE","TR","IR","IN","PK","BD","LK","NP","ID","MY","SG","TH","VN","PH","CN","HK","TW","JP","KR","KZ","GB","IE","DE","AT","CH","FR","BE","ES","IT","PT","NL","PL","RO","GR","UA","RU","SE","CZ","HU","US","CA","MX","BR","AR","CO","CL","PE","NG","ZA","KE","GH","ET","AU","NZ","IL","SK","BG","RS","HR","DK","NO","FI","LT","LV","EE","SI","LU","CY","MT","IS","BY","UZ","AZ","GE","AM","KG","MN","AF","MM","KH","LA","BN","MV","UG","TZ","ZM","ZW","RW","SN","CI","CM","AO","MZ","NA","BW","MU","SO","SY","PS","VE","EC","BO","PY","UY","CR","PA","GT","DO","HN","NI","JM","TT","MG","CD","ML","BF","GN","TG","BJ","SL","LR","MW","PG","FJ","BS","AD","AG","AL","BA","BB","BT","BZ","BI","CV","CF","TD","KM","CG","CU","DJ","DM","GQ","ER","SZ","GA","GM","GD","GW","GY","HT","KI","XK","LS","LI","MH","FM","MD","MC","ME","MK","NR","NE","PW","KN","LC","VC","WS","SM","ST","SC","SB","SS","SR","TJ","TL","TO","TM","TV","VU","VA","MR","PR","MO","GL","BM","KY","RE","NC","PF","GP","MQ","GF","AW","CW","GI","JE","IM","GU","VG","FO"];

// Only the strings the cards can actually print: every asset name, plus the
// handful of ui keys the renderers read (per / col_24h / col_gram / col_ounce
// / nw_brief_h / brief_movers / today / share_btn, all u_* unit labels, and
// any future card_* keys). Anything more just bloats the subsets — the CJK
// families most of all.
const CARD_UI_KEYS = /^(per|col_24h|col_gram|col_ounce|nw_brief_h|brief_movers|today|share_btn|u_.+|card_.+)$/;
function dictStrings(dict, acc) {
  for (const v of Object.values(dict.assets || {})) for (const ch of v) acc.add(ch);
  for (const [k, v] of Object.entries(dict.ui || {})) if (CARD_UI_KEYS.test(k)) for (const ch of v) acc.add(ch);
  return acc;
}
// A missing or unparsable dictionary used to be skipped silently, so the
// family's subset shipped without that language's glyphs (tofu on cards)
// and the run still exited 0. Every LANG_FONT language must load, with the
// assets/ui shape the charset builder reads, or nothing is written.
function loadDict(code) {
  for (const dir of ["lang", "lang-world"]) {
    const p = path.join(webRoot, "src/i18n", dir, `${code}.json`);
    let st = null;
    try { st = fs.lstatSync(p); } catch { continue; }
    if (st.isSymbolicLink() || !st.isFile()) fail(`dictionary ${p} is not a regular file`);
    if (st.size > 8 * 1024 * 1024) fail(`dictionary ${p} is ${st.size} bytes (cap 8MiB)`);
    let dict;
    try { dict = JSON.parse(fs.readFileSync(p, "utf8")); } catch { fail(`dictionary ${p} is not valid JSON`); }
    if (!dict || typeof dict !== "object" || Array.isArray(dict)) fail(`dictionary ${p} is not an object`);
    for (const sec of ["assets", "ui"]) {
      const v = dict[sec];
      if (v === undefined) continue;
      if (!v || typeof v !== "object" || Array.isArray(v)) fail(`dictionary ${p}: ${sec} is not an object`);
      for (const [k, val] of Object.entries(v)) if (typeof val !== "string") fail(`dictionary ${p}: ${sec}.${k} is not a string`);
    }
    return dict;
  }
  fail(`no dictionary for language ${code} under ${webRoot}/src/i18n/{lang,lang-world}`);
}

const COMMON = new Set();
for (let cp = 0x20; cp <= 0x7e; cp++) COMMON.add(String.fromCodePoint(cp));
for (let cp = 0xa0; cp <= 0xbf; cp++) COMMON.add(String.fromCodePoint(cp));
for (let cp = 0x2000; cp <= 0x206f; cp++) COMMON.add(String.fromCodePoint(cp));
for (let cp = 0x20a0; cp <= 0x20c0; cp++) COMMON.add(String.fromCodePoint(cp));
for (const ch of "·−▲▼●★✓←→↑↓") COMMON.add(ch);
for (let cp = 0x660; cp <= 0x669; cp++) COMMON.add(String.fromCodePoint(cp)); // Arabic-Indic digits
for (let cp = 0x6f0; cp <= 0x6f9; cp++) COMMON.add(String.fromCodePoint(cp)); // Extended Arabic-Indic (fa/ur)

const famLangs = {};
for (const [code, [bcp, fam]] of Object.entries(LANG_FONT)) (famLangs[fam] ||= []).push([code, bcp]);

// Preflight every source font before generating anything: a missing Noto
// file used to abort mid-loop after earlier families were already
// overwritten, leaving a mixed-generation .b64 set.
for (const [fam, srcs] of Object.entries(FAMILY_SRC)) {
  for (const src of srcs) {
    const srcPath = Array.isArray(src) ? src[0] : src;
    let st = null;
    try { st = fs.lstatSync(srcPath); } catch { /* reported below */ }
    if (!st || st.isSymbolicLink() || !st.isFile()) fail(`source font for ${fam} missing or not a regular file: ${srcPath}`);
  }
}

// Generate the whole set into a staging dir inside outDir and publish by
// rename only when every family succeeded: any failure leaves the previous
// .ttf/.b64 set byte-identical and no .charset-*.txt behind.
stageDir = fs.mkdtempSync(path.join(outDir, ".gen-card-fonts-"));
const out = {};
const report = [];
try {
for (const [fam, langs] of Object.entries(famLangs)) {
  const chars = new Set(COMMON);
  for (const [code, bcp] of langs) {
    dictStrings(loadDict(code), chars);
    try {
      const dn = new Intl.DisplayNames([bcp], { type: "region" });
      for (const cc of CC) { const n = dn.of(cc); if (n) for (const ch of n) chars.add(ch); }
    } catch { /* locale missing from ICU: dict strings still cover the labels */ }
    for (const style of [{ weekday: "long", day: "numeric", month: "long", year: "numeric" }, { day: "numeric", month: "short", year: "numeric" }]) {
      try {
        const df = new Intl.DateTimeFormat(bcp, style);
        for (let m = 0; m < 12; m++) for (let dd = 1; dd <= 7; dd++) { const s = df.format(new Date(2026, m, dd)); for (const ch of s) chars.add(ch); }
      } catch { /* as above */ }
    }
    if (fam.startsWith("cjk")) for (let cp = 0x3000; cp <= 0x303f; cp++) chars.add(String.fromCodePoint(cp));
    if (fam.startsWith("cjk")) for (let cp = 0xff01; cp <= 0xff5e; cp++) chars.add(String.fromCodePoint(cp));
  }
  if (chars.size > 200000) fail(`charset for ${fam} is ${chars.size} chars (cap 200000)`);
  const textFile = path.join(stageDir, `.charset-${fam}.txt`);
  fs.writeFileSync(textFile, [...chars].join(""));
  out[fam] = {};
  for (const [wi, w] of [400, 700].entries()) {
    const src = FAMILY_SRC[fam][wi];
    const [srcPath, face] = Array.isArray(src) ? src : [src, null];
    const outFile = path.join(stageDir, `${fam}-${w}.ttf`);
    const subArgs = ["-m", "fontTools.subset", srcPath, `--text-file=${textFile}`, `--output-file=${outFile}`, "--layout-features=*", "--no-hinting", "--desubroutinize"];
    if (face != null) subArgs.push(`--font-number=${face}`);
    try {
      execFileSync("python3", subArgs, { stdio: "pipe", timeout: 10 * 60 * 1000, maxBuffer: 4 * 1024 * 1024 });
    } catch (e) {
      const detail = String(e.stderr || e.message || "").trim().split("\n").slice(-3).join(" | ");
      fail(`fontTools subset failed for ${fam}-${w}: ${detail}`);
    }
    const buf = fs.readFileSync(outFile);
    // A subset that is empty, oversized or not a TrueType/OpenType font must
    // never replace the shipped .b64 (cards would fail to load the face).
    const magic = buf.subarray(0, 4).toString("latin1");
    if (buf.length < 1024 || buf.length > 16 * 1024 * 1024 || !["\x00\x01\x00\x00", "OTTO", "true", "ttcf"].includes(magic)) {
      fail(`subset output for ${fam}-${w} is not a plausible font (${buf.length} bytes)`);
    }
    out[fam][w] = buf.toString("base64");
    // One .b64 file per family+weight (kept next to card.js in the repo's
    // card-fonts/ dir and read lazily at runtime): each file stays small
    // enough for batched text uploads, unlike a single multi-MB module.
    fs.writeFileSync(path.join(stageDir, `${fam}-${w}.b64`), out[fam][w]);
    report.push(`${fam}-${w}: ${buf.length} bytes, charset ${chars.size}`);
  }
  fs.unlinkSync(textFile);
}
} catch (e) {
  fs.rmSync(stageDir, { recursive: true, force: true });
  throw e;
}
// Publish: refuse symlinked targets (rename would replace the link itself,
// but a planted link signals a tampered outDir), then rename each file.
for (const name of fs.readdirSync(stageDir)) {
  const target = path.join(outDir, name);
  let st = null;
  try { st = fs.lstatSync(target); } catch { /* new file */ }
  if (st && (st.isSymbolicLink() || !st.isFile())) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    fail(`output target ${target} is not a regular file`);
  }
}
for (const name of fs.readdirSync(stageDir)) fs.renameSync(path.join(stageDir, name), path.join(outDir, name));
fs.rmdirSync(stageDir);

console.log(report.join("\n"));
const total = Object.values(out).flatMap((o) => Object.values(o)).reduce((n, s) => n + s.length, 0);
console.log("total base64 bytes across .b64 files:", total);
