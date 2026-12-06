// card.js — dynamic share cards: GET /api/card/:cc/:slug.png renders a
// 1200x630 PNG (og:image / twitter:image) for one asset in one country, from
// the same live data the site serves: the overview snapshot for the price and
// 24h change, and the stored daily candles (price_daily via dailyHistory,
// cache history as fallback) for the 7-day sparkline. Missing price, missing
// FX rate or unknown country/asset -> 404; nothing is ever fabricated.
// Rendering: satori (element tree -> SVG) + @resvg/resvg-js (SVG -> PNG),
// with subset Noto Sans embedded in card-fonts.js so the render is
// identical on any host (no system-font dependency).
//
// v2 — language-aware cards + a human landing for card links:
// * ?lang=<code> renders the card in that language: labels and asset names
//   from the site's own dictionaries (web/src/i18n/lang/<code>.json, with
//   lang-world/ for the world set), country/date names from Intl, prices
//   with Latin digits (the site fmt() convention, <bcp>-u-nu-latn), RTL
//   layout for ar/fa/ur/ps/he/sd/ckb, per-script subset fonts from
//   card-fonts/ (generated .b64 subsets). No ?lang (or an unknown code) renders the English
//   card through the ORIGINAL tree and fonts, byte-identical to v1.
// * Content negotiation: a top-level browser navigation (Accept prefers
//   text/html) gets a small branded HTML landing — button to the live page
//   above the card image — while image fetchers and og scrapers (Accept
//   image/* or */*) get the PNG exactly as before. Both variants send
//   Vary: Accept.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { CATALOG } from "./catalog.js";
import { FONT_REGULAR_B64, FONT_BOLD_B64 } from "./card-fonts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BY_SLUG = Object.fromEntries(CATALOG.map((c) => [c.slug, c]));
const BY_SYM = Object.fromEntries(CATALOG.map((c) => [c.sym, c]));
const OZ_G = 31.1035; // grams per troy ounce (same constant as telegram.js)

// The site's QR (web/public/qr.svg, generated for the app hub), read once at
// boot and embedded in the brief card as a data-URI <img>. A backend-only
// checkout without the web tree simply renders the card without the QR.
let qrDataUri = null;
try {
  const qrSvg = fs.readFileSync(path.join(__dirname, "web", "public", "qr.svg"), "utf-8");
  qrDataUri = `data:image/svg+xml;base64,${Buffer.from(qrSvg).toString("base64")}`;
} catch { qrDataUri = null; }
const hasFx = (a) => a.kind !== "index" && a.kind !== "forex";

// Country code -> currency. Mirror of web/src/data/countries.ts (the site's
// source of truth); regenerate if that file's country set changes.
const CC_CUR = {"EG": "EGP", "SA": "SAR", "AE": "AED", "KW": "KWD", "QA": "QAR", "BH": "BHD", "OM": "OMR", "JO": "JOD", "LB": "LBP", "IQ": "IQD", "LY": "LYD", "TN": "TND", "DZ": "DZD", "MA": "MAD", "SD": "SDG", "YE": "YER", "TR": "TRY", "IR": "IRR", "IN": "INR", "PK": "PKR", "BD": "BDT", "LK": "LKR", "NP": "NPR", "ID": "IDR", "MY": "MYR", "SG": "SGD", "TH": "THB", "VN": "VND", "PH": "PHP", "CN": "CNY", "HK": "HKD", "TW": "TWD", "JP": "JPY", "KR": "KRW", "KZ": "KZT", "GB": "GBP", "IE": "EUR", "DE": "EUR", "AT": "EUR", "CH": "CHF", "FR": "EUR", "BE": "EUR", "ES": "EUR", "IT": "EUR", "PT": "EUR", "NL": "EUR", "PL": "PLN", "RO": "RON", "GR": "EUR", "UA": "UAH", "RU": "RUB", "SE": "SEK", "CZ": "CZK", "HU": "HUF", "US": "USD", "CA": "CAD", "MX": "MXN", "BR": "BRL", "AR": "ARS", "CO": "COP", "CL": "CLP", "PE": "PEN", "NG": "NGN", "ZA": "ZAR", "KE": "KES", "GH": "GHS", "ET": "ETB", "AU": "AUD", "NZ": "NZD", "IL": "ILS", "SK": "EUR", "BG": "BGN", "RS": "RSD", "HR": "EUR", "DK": "DKK", "NO": "NOK", "FI": "EUR", "LT": "EUR", "LV": "EUR", "EE": "EUR", "SI": "EUR", "LU": "EUR", "CY": "EUR", "MT": "EUR", "IS": "ISK", "BY": "BYN", "UZ": "UZS", "AZ": "AZN", "GE": "GEL", "AM": "AMD", "KG": "KGS", "MN": "MNT", "AF": "AFN", "MM": "MMK", "KH": "KHR", "LA": "LAK", "BN": "BND", "MV": "MVR", "UG": "UGX", "TZ": "TZS", "ZM": "ZMW", "ZW": "USD", "RW": "RWF", "SN": "XOF", "CI": "XOF", "CM": "XAF", "AO": "AOA", "MZ": "MZN", "NA": "NAD", "BW": "BWP", "MU": "MUR", "SO": "SOS", "SY": "SYP", "PS": "ILS", "VE": "VES", "EC": "USD", "BO": "BOB", "PY": "PYG", "UY": "UYU", "CR": "CRC", "PA": "USD", "GT": "GTQ", "DO": "DOP", "HN": "HNL", "NI": "NIO", "JM": "JMD", "TT": "TTD", "MG": "MGA", "CD": "CDF", "ML": "XOF", "BF": "XOF", "GN": "GNF", "TG": "XOF", "BJ": "XOF", "SL": "SLE", "LR": "LRD", "MW": "MWK", "PG": "PGK", "FJ": "FJD", "BS": "BSD", "AD": "EUR", "AG": "XCD", "AL": "ALL", "BA": "BAM", "BB": "BBD", "BT": "BTN", "BZ": "BZD", "BI": "BIF", "CV": "CVE", "CF": "XAF", "TD": "XAF", "KM": "KMF", "CG": "XAF", "CU": "CUP", "DJ": "DJF", "DM": "XCD", "GQ": "XAF", "ER": "ERN", "SZ": "SZL", "GA": "XAF", "GM": "GMD", "GD": "XCD", "GW": "XOF", "GY": "GYD", "HT": "HTG", "KI": "AUD", "XK": "EUR", "LS": "LSL", "LI": "CHF", "MH": "USD", "FM": "USD", "MD": "MDL", "MC": "EUR", "ME": "EUR", "MK": "MKD", "NR": "AUD", "NE": "XOF", "PW": "USD", "KN": "XCD", "LC": "XCD", "VC": "XCD", "WS": "WST", "SM": "EUR", "ST": "STN", "SC": "SCR", "SB": "SBD", "SS": "SSP", "SR": "SRD", "TJ": "TJS", "TL": "USD", "TO": "TOP", "TM": "TMT", "TV": "AUD", "VU": "VUV", "VA": "EUR", "MR": "MRU", "PR": "USD", "MO": "MOP", "GL": "DKK", "BM": "BMD", "KY": "KYD", "RE": "EUR", "NC": "XPF", "PF": "XPF", "GP": "EUR", "MQ": "EUR", "GF": "EUR", "AW": "AWG", "CW": "ANG", "GI": "GIP", "JE": "GBP", "IM": "GBP", "GU": "USD", "VG": "USD", "FO": "DKK"};

// English unit labels (mirror of the en dict's u_* keys) for the "per …" line.
const UNIT_EN = { gram: "gram", ounce: "ounce", kilo: "kilogram", tola: "tola", ton: "tonne", lb: "pound", share: "share", rate: "rate", mbf: "1,000 board feet", barrel: "barrel", mmbtu: "MMBtu", gallon: "gallon", bushel: "bushel", cwt: "hundredweight", coin: "coin", point: "points" };

const INK = "#141d33", PAPER = "#f3e9cf", MUT = "#c4b696", GOLD = "#e9c766", LIME = "#D0F010", UP = "#34c98a", DN = "#ff7a85";

// Same decimals rule as the site's fmt() (web/src/lib/format.ts digitsFor).
const digitsFor = (v) => (v >= 100000 ? 0 : v >= 1 ? 2 : 4);
const fmtNum = (v) => new Intl.NumberFormat("en-US", { minimumFractionDigits: digitsFor(Math.abs(v)), maximumFractionDigits: digitsFor(Math.abs(v)) }).format(v);

let fontData = null;
function loadFonts() {
  if (fontData) return fontData;
  fontData = [
    { name: "Noto Sans", data: Buffer.from(FONT_REGULAR_B64, "base64"), weight: 400, style: "normal" },
    { name: "Noto Sans", data: Buffer.from(FONT_BOLD_B64, "base64"), weight: 700, style: "normal" },
  ];
  return fontData;
}

const div = (style, children) => ({ type: "div", props: { style, children } });
const txt = (style, text) => ({ type: "div", props: { style, children: text } });

function sparkElements(values, color) {
  const w = 1088, h = 118, p = 8;
  const mn = Math.min(...values), mx = Math.max(...values);
  const pts = values.map((v, i) => [(p + ((w - 2 * p) * i) / (values.length - 1)).toFixed(1), (h - p - ((h - 2 * p) * (v - mn)) / (mx - mn || 1)).toFixed(1)]);
  const line = pts.map((q, i) => `${i ? "L" : "M"}${q[0]} ${q[1]}`).join(" ");
  return {
    type: "svg",
    props: {
      width: w, height: h, viewBox: `0 0 ${w} ${h}`,
      children: [
        { type: "path", props: { d: `${line} L${pts[pts.length - 1][0]} ${h} L${pts[0][0]} ${h} Z`, fill: color, fillOpacity: 0.16 } },
        { type: "path", props: { d: line, fill: "none", stroke: color, strokeWidth: 4, strokeLinejoin: "round", strokeLinecap: "round" } },
      ],
    },
  };
}

// ---------- localization plumbing ----------
// Language code -> { bcp, dir, font }: bcp/dir mirror web/src/data/
// languages.ts; font is the card-fonts/ (generated .b64 subsets) subset family for the script.
const LANG_META = {
  en: { bcp: "en", dir: "ltr", font: "base" }, ar: { bcp: "ar", dir: "rtl", font: "arabic" },
  es: { bcp: "es", dir: "ltr", font: "base" }, fr: { bcp: "fr", dir: "ltr", font: "base" },
  de: { bcp: "de", dir: "ltr", font: "base" }, pt: { bcp: "pt", dir: "ltr", font: "base" },
  ru: { bcp: "ru", dir: "ltr", font: "base" }, tr: { bcp: "tr", dir: "ltr", font: "base" },
  id: { bcp: "id", dir: "ltr", font: "base" }, hi: { bcp: "hi", dir: "ltr", font: "devanagari" },
  zh: { bcp: "zh-CN", dir: "ltr", font: "cjk-sc" }, "zh-tw": { bcp: "zh-TW", dir: "ltr", font: "cjk-tc" },
  ja: { bcp: "ja", dir: "ltr", font: "cjk-jp" }, ko: { bcp: "ko", dir: "ltr", font: "cjk-kr" },
  vi: { bcp: "vi", dir: "ltr", font: "base" }, th: { bcp: "th", dir: "ltr", font: "thai" },
  it: { bcp: "it", dir: "ltr", font: "base" }, nl: { bcp: "nl", dir: "ltr", font: "base" },
  pl: { bcp: "pl", dir: "ltr", font: "base" }, ro: { bcp: "ro", dir: "ltr", font: "base" },
  el: { bcp: "el", dir: "ltr", font: "base" }, cs: { bcp: "cs", dir: "ltr", font: "base" },
  hu: { bcp: "hu", dir: "ltr", font: "base" }, sv: { bcp: "sv", dir: "ltr", font: "base" },
  uk: { bcp: "uk", dir: "ltr", font: "base" }, bn: { bcp: "bn", dir: "ltr", font: "bengali" },
  ur: { bcp: "ur", dir: "rtl", font: "arabic" }, fa: { bcp: "fa", dir: "rtl", font: "arabic" },
  ms: { bcp: "ms", dir: "ltr", font: "base" }, sw: { bcp: "sw", dir: "ltr", font: "base" },
  he: { bcp: "he", dir: "rtl", font: "hebrew" }, sr: { bcp: "sr-Latn", dir: "ltr", font: "base" },
  bg: { bcp: "bg", dir: "ltr", font: "base" }, hr: { bcp: "hr", dir: "ltr", font: "base" },
  sk: { bcp: "sk", dir: "ltr", font: "base" }, da: { bcp: "da", dir: "ltr", font: "base" },
  no: { bcp: "nb", dir: "ltr", font: "base" }, fi: { bcp: "fi", dir: "ltr", font: "base" },
  az: { bcp: "az", dir: "ltr", font: "base" }, hy: { bcp: "hy", dir: "ltr", font: "armenian" },
  uz: { bcp: "uz", dir: "ltr", font: "base" }, ne: { bcp: "ne", dir: "ltr", font: "devanagari" },
  si: { bcp: "si", dir: "ltr", font: "sinhala" }, fil: { bcp: "fil", dir: "ltr", font: "base" },
  ps: { bcp: "ps", dir: "rtl", font: "arabic" }, am: { bcp: "am", dir: "ltr", font: "ethiopic" },
  my: { bcp: "my", dir: "ltr", font: "myanmar" }, ml: { bcp: "ml", dir: "ltr", font: "malayalam" },
  km: { bcp: "km", dir: "ltr", font: "khmer" }, ta: { bcp: "ta", dir: "ltr", font: "tamil" },
  ka: { bcp: "ka", dir: "ltr", font: "georgian" }, as: { bcp: "as", dir: "ltr", font: "bengali" },
  gn: { bcp: "gn", dir: "ltr", font: "base" }, gu: { bcp: "gu", dir: "ltr", font: "gujarati" },
  ha: { bcp: "ha", dir: "ltr", font: "base" }, ht: { bcp: "ht", dir: "ltr", font: "base" },
  ig: { bcp: "ig", dir: "ltr", font: "base" }, jv: { bcp: "jv", dir: "ltr", font: "base" },
  kk: { bcp: "kk", dir: "ltr", font: "base" }, kn: { bcp: "kn", dir: "ltr", font: "kannada" },
  ky: { bcp: "ky", dir: "ltr", font: "base" }, lo: { bcp: "lo", dir: "ltr", font: "lao" },
  mg: { bcp: "mg", dir: "ltr", font: "base" }, mn: { bcp: "mn", dir: "ltr", font: "base" },
  mr: { bcp: "mr", dir: "ltr", font: "devanagari" }, or: { bcp: "or", dir: "ltr", font: "oriya" },
  pa: { bcp: "pa", dir: "ltr", font: "gurmukhi" }, qu: { bcp: "qu", dir: "ltr", font: "base" },
  rw: { bcp: "rw", dir: "ltr", font: "base" }, sd: { bcp: "sd", dir: "rtl", font: "arabic" },
  so: { bcp: "so", dir: "ltr", font: "base" }, sq: { bcp: "sq", dir: "ltr", font: "base" },
  te: { bcp: "te", dir: "ltr", font: "telugu" }, tg: { bcp: "tg", dir: "ltr", font: "base" },
  ti: { bcp: "ti", dir: "ltr", font: "ethiopic" }, tk: { bcp: "tk", dir: "ltr", font: "base" },
  yo: { bcp: "yo", dir: "ltr", font: "base" }, om: { bcp: "om", dir: "ltr", font: "base" },
  ca: { bcp: "ca", dir: "ltr", font: "base" }, sl: { bcp: "sl", dir: "ltr", font: "base" },
  lt: { bcp: "lt", dir: "ltr", font: "base" }, lv: { bcp: "lv", dir: "ltr", font: "base" },
  et: { bcp: "et", dir: "ltr", font: "base" }, ku: { bcp: "ku", dir: "ltr", font: "base" },
  ckb: { bcp: "ckb", dir: "rtl", font: "arabic" }, zu: { bcp: "zu", dir: "ltr", font: "base" },
  ny: { bcp: "ny", dir: "ltr", font: "base" }, sn: { bcp: "sn", dir: "ltr", font: "base" },
  xh: { bcp: "xh", dir: "ltr", font: "base" },
};

// Canonical host per language — mirror of web/src/data/languages.ts
// (HOST_BASE / hostOf / absLangUrl): languages whose registry entry carries
// host "world" are served from world.radarprice.org, everything else from
// the apex. Landing-page targets must address a language at its OWN host
// directly: linking a world language at the apex costs an extra 301 hop to
// the world host (and a wrong-host first impression). Keep this set in sync
// with the registry's host:"world" entries in ALL_LANGS (47 codes).
const WORLD_LANGS = new Set([
  "ka", "as", "gn", "gu", "ha", "ht", "ig", "jv", "su", "ceb", "mad", "min",
  "ilo", "hil", "tt", "bal", "kk", "kn", "ky", "lo", "mg", "mn", "mr", "or",
  "pa", "qu", "rw", "sd", "so", "sq", "te", "tg", "ti", "tk", "yo", "om",
  "ca", "sl", "lt", "lv", "et", "ku", "ckb", "zu", "ny", "sn", "xh",
]);
const hostBase = (lang) => (WORLD_LANGS.has(lang.code) ? "https://world.radarprice.org" : "https://radarprice.org");

const DICT_DIRS = [path.join(__dirname, "web", "src", "i18n", "lang"), path.join(__dirname, "web", "src", "i18n", "lang-world")];
const dictCache = new Map();
function loadDict(code) {
  if (dictCache.has(code)) return dictCache.get(code);
  let dict = null;
  for (const dir of DICT_DIRS) {
    try { dict = JSON.parse(fs.readFileSync(path.join(dir, `${code}.json`), "utf8")); break; } catch { /* try next dir */ }
  }
  dictCache.set(code, dict);
  return dict;
}
const EN_LANG = { code: "en", bcp: "en", dir: "ltr", font: "base", dict: loadDict("en") };
function resolveLang(raw) {
  const code = String(raw || "").toLowerCase();
  if (code === "en" || !LANG_META[code]) return EN_LANG;
  const dict = loadDict(code);
  if (!dict) return EN_LANG;
  return { code, ...LANG_META[code], dict };
}
const t = (lang, key) => lang.dict?.ui?.[key] ?? EN_LANG.dict?.ui?.[key] ?? null;
// English renders the catalog name exactly as v1 did; other languages use
// the dictionary's asset name, falling back to English, then the catalog.
const assetNameL = (lang, asset) => (lang.code === "en" ? asset.name : lang.dict?.assets?.[asset.slug] ?? EN_LANG.dict?.assets?.[asset.slug] ?? asset.name);
const unitLabel = (lang, unitKey) => t(lang, `u_${unitKey}`) ?? UNIT_EN[unitKey] ?? unitKey;
function perLine(lang, unitKey) {
  if (unitKey === "point" && lang.code === "en") return "index points";
  const tpl = t(lang, "per");
  const unit = unitLabel(lang, unitKey);
  return tpl ? tpl.replace("{u}", unit) : `per ${unit}`;
}
const fmtNumL = (lang, v) => (lang.code === "en" ? fmtNum(v) : new Intl.NumberFormat(`${lang.bcp}-u-nu-latn`, { minimumFractionDigits: digitsFor(Math.abs(v)), maximumFractionDigits: digitsFor(Math.abs(v)) }).format(v));
const dateTextL = (lang, opts, when) => new Intl.DateTimeFormat(lang.code === "en" ? "en-GB" : `${lang.bcp}-u-nu-latn`, opts).format(when);
const countryNameL = (lang, cc) => { try { return new Intl.DisplayNames([lang.bcp], { type: "region" }).of(cc) || cc; } catch { return cc; } };

// Per-script subset fonts live as base64 text files in ./card-fonts/
// (<family>-<weight>.b64, generated by gen-card-fonts.mjs) and are read
// lazily — one small file per family instead of a single multi-MB module.
// A missing family file degrades that script to the fallback stack.
const CARD_FONT_DIR = path.join(__dirname, "card-fonts");
const famCache = new Map();
function loadFam(fam) {
  if (famCache.has(fam)) return famCache.get(fam);
  const out = {};
  for (const w of [400, 700]) {
    try { out[w] = fs.readFileSync(path.join(CARD_FONT_DIR, `${fam}-${w}.b64`), "utf8").trim(); } catch { /* family not shipped */ }
  }
  const val = Object.keys(out).length ? out : null;
  famCache.set(fam, val);
  return val;
}
const ALL_FAMS = [...new Set(Object.values(LANG_META).map((m) => m.font))];

// Satori font stack for a language: its script family first (so its glyphs
// win), then the base family, then every other family as fallback, with the
// legacy Latin subset last. English keeps the original pair untouched.
const fontStackCache = new Map();
function fontStack(lang) {
  if (lang.code === "en") return { fonts: loadFonts(), family: "Noto Sans" };
  if (fontStackCache.has(lang.code)) return fontStackCache.get(lang.code);
  const order = [];
  const push = (fam) => { if (loadFam(fam) && !order.includes(fam)) order.push(fam); };
  push(lang.font); push("base");
  for (const fam of ALL_FAMS) push(fam);
  const fonts = [];
  for (const fam of order) for (const w of [400, 700]) {
    const f = loadFam(fam);
    const b64 = f[w] || f[400];
    if (b64) fonts.push({ name: `RP-${fam}`, data: Buffer.from(b64, "base64"), weight: w, style: "normal" });
  }
  fonts.push(...loadFonts());
  const stack = { fonts, family: [...order.map((f) => `RP-${f}`), "Noto Sans"].join(", ") };
  fontStackCache.set(lang.code, stack);
  return stack;
}

// ---------- content negotiation + landing page ----------
// HTML only when the request's preferred media type is text/html (a real
// top-level browser navigation). Image fetchers and og scrapers send
// image/* or */* and keep receiving the PNG. The landing page itself
// carries og: tags pointing back at the PNG URL, so a fetcher that does
// land here can still extract the card image.
function prefersHtml(req) {
  const a = req.headers?.accept;
  if (!a) return false;
  let html = null, img = null;
  a.split(",").forEach((part, i) => {
    const [type, ...params] = part.trim().split(";");
    let q = 1;
    for (const p of params) { const m = /q=([0-9.]+)/.exec(p.trim()); if (m) q = parseFloat(m[1]); }
    const ty = type.trim().toLowerCase();
    const better = (cur) => !cur || q > cur.q || (q === cur.q && i < cur.i);
    if (ty === "text/html") { if (better(html)) html = { q, i }; }
    else if (ty === "image/*" || ty === "image/png" || ty === "*/*") { if (better(img)) img = { q, i }; }
  });
  if (!html) return false;
  if (!img) return true;
  return html.q > img.q || (html.q === img.q && html.i < img.i);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Landing-page button strings: the dictionaries have no key for these yet
// (adding card_visit / card_browse x51 is the follow-up); the owner's
// Arabic wording is built in, everything else falls back to English, and a
// future dictionary key wins over both.
const VISIT_LABEL = { en: "Visit Radar Price", ar: "الدخول إلى الموقع" };
const BROWSE_LABEL = { en: "or browse all live prices on Radar Price", ar: "أو تصفح كل الأسعار المباشرة على رادار الأسعار" };
const visitLabel = (lang) => t(lang, "card_visit") ?? VISIT_LABEL[lang.code] ?? VISIT_LABEL.en;
const browseLabel = (lang) => t(lang, "card_browse") ?? BROWSE_LABEL[lang.code] ?? BROWSE_LABEL.en;

function landingHtml({ lang, title, contextLine, imgUrl, targetUrl, browseUrl, imgW = 1200, imgH = 630 }) {
  return `<!doctype html>
<html lang="${esc(lang.bcp)}" dir="${lang.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Radar Price</title>
<meta property="og:title" content="${esc(title)} — Radar Price">
<meta property="og:image" content="${esc(imgUrl)}">
<meta property="og:type" content="website">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${esc(imgUrl)}">
<style>
  body { margin:0; background:#141d33; color:#f3e9cf; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif; }
  .wrap { max-width: 880px; margin: 0 auto; padding: 28px 18px 44px; text-align: center; }
  .brand { display:flex; align-items:center; justify-content:center; gap:10px; font-weight:700; font-size:20px; }
  .dot { width:14px; height:14px; border-radius:4px; background:#D0F010; display:inline-block; }
  h1 { font-size: 30px; margin: 22px 0 4px; color:#fff; }
  .ctx { font-size: 20px; color:#e9c766; font-weight:700; margin: 0 0 24px; }
  .btn { display:block; background:#e9c766; color:#141d33; font-size:22px; font-weight:800; text-decoration:none; padding:16px 20px; border-radius:14px; }
  .btn:hover { background:#f3d67c; }
  .browse { display:inline-block; margin-top:12px; color:#c4b696; font-size:16px; }
  img.card { width:100%; height:auto; border-radius:14px; margin-top:26px; box-shadow: 0 10px 40px rgba(0,0,0,.45); }
  .foot { margin-top:18px; color:#c4b696; font-size:14px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="brand"><span class="dot"></span><span>Radar Price</span></div>
  <h1>${esc(title)}</h1>
  <p class="ctx">${esc(contextLine)}</p>
  <a class="btn" href="${esc(targetUrl)}">${esc(visitLabel(lang))}</a>
  <a class="browse" href="${esc(browseUrl)}">${esc(browseLabel(lang))}</a>
  <img class="card" src="${esc(imgUrl)}" alt="${esc(title)}" width="${imgW}" height="${imgH}">
  <div class="foot">radarprice.org</div>
</div>
</body>
</html>`;
}

export async function renderCardPng({ assetName, countryName, unitKey, value, curLabel, changePct, spark, dateText, lang = EN_LANG }) {
  const rtl = lang.dir === "rtl";
  const { fonts, family } = fontStack(lang);
  const mStart = rtl ? "marginRight" : "marginLeft"; // inline-start margin key
  const up = changePct != null && changePct >= 0;
  const chgColor = changePct == null ? LIME : up ? UP : DN;
  const badge = changePct == null ? null : div(
    { display: "flex", alignItems: "center", backgroundColor: up ? "#34c98a26" : "#ff7a8526", borderRadius: 999, padding: "10px 22px", [mStart]: 28 },
    [
      { type: "svg", props: { width: 20, height: 18, viewBox: "0 0 20 18", children: [{ type: "polygon", props: { points: up ? "10,1 19,17 1,17" : "10,17 19,1 1,1", fill: chgColor } }] } },
      txt({ fontSize: 30, fontWeight: 700, color: chgColor, [mStart]: 10 }, `${up ? "+" : "-"}${Math.abs(changePct).toFixed(2)}%`),
      txt({ fontSize: 22, color: MUT, [mStart]: 10 }, t(lang, "col_24h") ?? "24h"),
    ],
  );
  const tree = div(
    // NB: satori treats the root width/height as the CONTENT box and adds
    // padding on top — so the root is sized 1200x630 minus the padding.
    { width: 1088, height: 550, display: "flex", flexDirection: "column", backgroundColor: INK, padding: "44px 56px 36px", fontFamily: family, color: PAPER, ...(lang.code === "en" ? {} : { lineHeight: 1.15 }), ...(rtl ? { direction: "rtl" } : {}) },
    [
      div({ display: "flex", justifyContent: "space-between", alignItems: "center" }, [
        div({ display: "flex", alignItems: "center" }, [
          div({ width: 18, height: 18, borderRadius: 5, backgroundColor: LIME, [rtl ? "marginLeft" : "marginRight"]: 14 }, ""),
          txt({ fontSize: 34, fontWeight: 700, color: PAPER }, "Radar Price"),
        ]),
        txt({ fontSize: 27, color: MUT }, countryName),
      ]),
      div({ height: 6, backgroundColor: LIME, borderRadius: 3, marginTop: 22, opacity: 0.9 }, ""),
      txt({ fontSize: 46, fontWeight: 700, color: "#ffffff", marginTop: 30 }, assetName),
      txt({ fontSize: 26, color: MUT, marginTop: 4 }, unitKey === "point" && lang.code === "en" ? "index points" : `${perLine(lang, unitKey)}${curLabel ? ` · ${curLabel}` : ""}`),
      div({ display: "flex", alignItems: "center", marginTop: 12 }, [
        txt({ fontSize: 92, fontWeight: 700, color: "#ffffff" }, fmtNumL(lang, value)),
        curLabel ? txt({ fontSize: 40, fontWeight: 700, color: GOLD, [mStart]: 18 }, curLabel) : null,
        badge,
      ].filter(Boolean)),
      spark && spark.length >= 2
        ? div({ marginTop: 22, display: "flex" }, [sparkElements(spark, chgColor)])
        : div({ height: 140 }, ""),
      div({ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto" }, [
        txt({ fontSize: 26, fontWeight: 700, color: LIME }, "radarprice.org"),
        txt({ fontSize: 23, color: MUT }, dateText),
      ]),
    ],
  );
  const svg = await satori(tree, { width: 1200, height: 630, fonts });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 }, font: { loadSystemFonts: false } }).render().asPng();
}

export function mountCard({ app, limited, clientIp, getOverview, getRates, dailyHistory, getCacheHistory }) {
  const renders = new Map(); // "CC/slug/lang[#html]" -> { t, buf } — 5-minute render cache
  app.get("/api/card/:cc/:file", async (req, res) => {
    if (limited(clientIp(req), "card", 600, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    const cc = String(req.params.cc || "").toUpperCase();
    const file = String(req.params.file || "");
    const slug = file.endsWith(".png") ? file.slice(0, -4) : "";
    const asset = BY_SLUG[slug];
    const cur = CC_CUR[cc];
    if (!asset || !cur) return res.status(404).json({ error: "not found" });
    const lang = resolveLang(req.query.lang);
    const html = prefersHtml(req);
    const key = `${cc}/${slug}/${lang.code}${html ? "#html" : ""}`;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) {
      res.set(hit.html ? { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" } : { "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
      return res.send(hit.buf);
    }
    try {
      const overview = await getOverview();
      const item = overview?.items?.[asset.sym];
      if (!item || item.price == null) return res.status(404).json({ error: "no price" });
      const rates = getRates()?.rates || {};
      // The unit the site's hero headlines: ounce for precious metals, the
      // catalog default for everything else (web AssetPage + render.defaultUnit).
      const unitKey = asset.kind === "precious" ? "ounce" : asset.units[0].key;
      const factor = asset.units.find((u) => u.key === unitKey)?.f ?? 1;
      let value, curLabel;
      if (asset.kind === "index") { value = item.price; curLabel = ""; }
      else if (asset.kind === "forex") { value = item.price; curLabel = asset.code; }
      else if (asset.nativeCur) {
        if (!rates[asset.nativeCur] || !rates[cur]) return res.status(404).json({ error: "no fx rate" });
        value = (item.price / rates[asset.nativeCur]) * rates[cur];
        curLabel = cur;
      } else {
        if (!rates[cur]) return res.status(404).json({ error: "no fx rate" });
        value = item.price * factor * rates[cur];
        curLabel = cur;
      }
      const assetName = assetNameL(lang, asset);
      if (html) {
        // Human landing: no PNG render needed — the page's <img> re-requests
        // this same URL with an image Accept and gets the PNG variant.
        const imgUrl = `https://radarprice.org/api/card/${cc.toLowerCase()}/${slug}.png${lang.code === "en" ? "" : `?lang=${lang.code}`}`;
        const chg = item.changePct != null ? ` · ${item.changePct >= 0 ? "▲" : "▼"} ${Math.abs(item.changePct).toFixed(2)}%` : "";
        const page = landingHtml({
          lang,
          title: `${assetName} — ${countryNameL(lang, cc)}`,
          contextLine: `${fmtNumL(lang, value)}${curLabel ? ` ${curLabel}` : ""}${chg}`,
          imgUrl,
          targetUrl: `${hostBase(lang)}/${lang.code}/${cc.toLowerCase()}/${slug}/`,
          browseUrl: `${hostBase(lang)}/${lang.code}/${cc.toLowerCase()}/`,
        });
        renders.set(key, { t: Date.now(), buf: page, html: true });
        res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
        return res.send(page);
      }
      // Stored daily candles: DB first (same source as /api/history), the
      // in-memory cache history as fallback. Last 7 closes draw the sparkline.
      let rows = null;
      try { rows = await dailyHistory(asset.sym, 10); } catch { rows = null; }
      let closes = rows && rows.length ? rows.map((r) => ({ date: r.date, value: Number(r.value) })) : (getCacheHistory()?.[asset.sym] || []).map((h) => ({ date: h.date, value: Number(h.value) }));
      closes = closes.filter((r) => Number.isFinite(r.value));
      const spark = closes.slice(-7).map((r) => r.value);
      // 24h change: the overview's figure. Its gold/silver comparability rule
      // is mirrored for the fallback (spot price vs futures closes would
      // misstate the move), so those two show no badge until the overview
      // itself reports one.
      let changePct = item.changePct ?? null;
      if (changePct == null && asset.sym !== "GOLD" && asset.sym !== "SILVER") {
        const today = new Date().toISOString().slice(0, 10);
        const prev = [...closes].reverse().find((r) => r.date && r.date < today);
        if (prev && prev.value) changePct = Number((((item.price - prev.value) / prev.value) * 100).toFixed(2));
      }
      const countryName = countryNameL(lang, cc);
      const dateText = dateTextL(lang, { day: "numeric", month: "short", year: "numeric" }, new Date(item.t || Date.now()));
      const buf = await renderCardPng({ assetName, countryName, unitKey, value, curLabel, changePct, spark: spark.length >= 2 ? spark : null, dateText, lang });
      renders.set(key, { t: Date.now(), buf });
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
      res.send(buf);
    } catch (e) {
      console.error("card render failed", key, e.message || e);
      res.status(500).json({ error: "card failed" });
    }
  });
}

// ---------- daily brief card (square; the Telegram channel post image) ----------
// GET /api/card/brief/today.png renders a 1080x1080 PNG: gold + silver ounce
// prices with their 24h badges, EG + SA gram rows (24K/21K), the top-3 movers
// and the site QR. Same data discipline as the asset cards — overview + RATES
// only, 404 while gold is unpriced; nothing is ever fabricated. ?lang=
// localizes it like the asset cards (labels from the dictionaries); the
// default English render is unchanged from v1.
function chgBadge(changePct, big, rtl = false) {
  if (changePct == null) return null;
  const up = changePct >= 0;
  const color = up ? UP : DN;
  const mStart = rtl ? "marginRight" : "marginLeft";
  return div(
    { display: "flex", alignItems: "center", backgroundColor: up ? "#34c98a26" : "#ff7a8526", borderRadius: 999, padding: big ? "8px 18px" : "5px 12px", [mStart]: big ? 24 : 16 },
    [
      { type: "svg", props: { width: big ? 18 : 14, height: big ? 16 : 13, viewBox: "0 0 20 18", children: [{ type: "polygon", props: { points: up ? "10,1 19,17 1,17" : "10,17 19,1 1,1", fill: color } }] } },
      txt({ fontSize: big ? 28 : 22, fontWeight: 700, color, [mStart]: 8 }, `${up ? "+" : "-"}${Math.abs(changePct).toFixed(2)}%`),
    ],
  );
}

export async function renderBriefCardPng({ gold, silver, eg, sa, movers, dateText, lang = EN_LANG }) {
  const rtl = lang.dir === "rtl";
  const { fonts, family } = fontStack(lang);
  const gramRow = (label, row) => row ? div({ marginTop: 20 }, [
    txt({ fontSize: 25, color: MUT }, label),
    txt({ fontSize: 36, fontWeight: 700, color: "#ffffff", marginTop: 4 }, `24K ${fmtNumL(lang, row.v24)} · 21K ${fmtNumL(lang, row.v21)} ${row.cur}`),
  ]) : null;
  const heading = lang.code === "en" ? "Daily market brief" : t(lang, "nw_brief_h") ?? "Daily market brief";
  const perOunce = perLine(lang, "ounce");
  const goldLabel = `${assetNameL(lang, BY_SLUG.gold)} — ${perOunce} (USD)`;
  const silverLabel = `${assetNameL(lang, BY_SLUG.silver)} — ${perOunce} (USD)`;
  const moversLabel = lang.code === "en" ? "Top movers today" : t(lang, "brief_movers") ?? "Top movers today";
  const gramLabel = (ccName, cur) => `${ccName} — ${cur} / ${unitLabel(lang, "gram")}`;
  const tree = div(
    // Root width/height are the CONTENT box (see renderCardPng): 1080 minus padding.
    { width: 968, height: 992, display: "flex", flexDirection: "column", backgroundColor: INK, padding: "48px 56px 40px", fontFamily: family, color: PAPER, ...(lang.code === "en" ? {} : { lineHeight: 1.15 }), ...(rtl ? { direction: "rtl" } : {}) },
    [
      div({ display: "flex", justifyContent: "space-between", alignItems: "center" }, [
        div({ display: "flex", alignItems: "center" }, [
          div({ width: 18, height: 18, borderRadius: 5, backgroundColor: LIME, [rtl ? "marginLeft" : "marginRight"]: 14 }, ""),
          txt({ fontSize: 34, fontWeight: 700, color: PAPER }, "Radar Price"),
        ]),
        txt({ fontSize: 25, color: MUT }, dateText),
      ]),
      div({ height: 6, backgroundColor: LIME, borderRadius: 3, marginTop: 22, opacity: 0.9 }, ""),
      txt({ fontSize: 27, color: MUT, marginTop: 24 }, heading),
      txt({ fontSize: 30, fontWeight: 700, color: GOLD, marginTop: 20 }, goldLabel),
      div({ display: "flex", alignItems: "center", marginTop: 6 }, [
        txt({ fontSize: 80, fontWeight: 700, color: "#ffffff" }, fmtNumL(lang, gold.price)),
        chgBadge(gold.changePct, true, rtl),
      ].filter(Boolean)),
      silver ? div({ marginTop: 24 }, [
        txt({ fontSize: 26, fontWeight: 700, color: MUT }, silverLabel),
        div({ display: "flex", alignItems: "center", marginTop: 4 }, [
          txt({ fontSize: 52, fontWeight: 700, color: "#ffffff" }, fmtNumL(lang, silver.price)),
          chgBadge(silver.changePct, false, rtl),
        ].filter(Boolean)),
      ]) : null,
      div({ height: 2, backgroundColor: "#ffffff22", marginTop: 28 }, ""),
      gramRow(gramLabel(countryNameL(lang, "EG"), "EGP"), eg),
      gramRow(gramLabel(countryNameL(lang, "SA"), "SAR"), sa),
      movers && movers.length ? div({ marginTop: 28 }, [
        txt({ fontSize: 25, color: MUT }, moversLabel),
        ...movers.map((m) => div({ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }, [
          txt({ fontSize: 32, fontWeight: 700, color: PAPER }, m.name),
          chgBadge(m.changePct, false, rtl),
        ])),
      ]) : null,
      div({ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }, [
        div({}, [
          txt({ fontSize: 32, fontWeight: 700, color: LIME }, "radarprice.org"),
          txt({ fontSize: 23, color: MUT, marginTop: 6 }, "Live prices · 164 assets · 215 countries"),
        ]),
        qrDataUri ? div({ backgroundColor: "#ffffff", borderRadius: 14, padding: 10, display: "flex" }, [
          { type: "img", props: { src: qrDataUri, width: 108, height: 108 } },
        ]) : null,
      ].filter(Boolean)),
    ].filter(Boolean),
  );
  const svg = await satori(tree, { width: 1080, height: 1080, fonts });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1080 }, font: { loadSystemFonts: false } }).render().asPng();
}

// Registered from server.js BEFORE mountCard: this literal route must win
// over /api/card/:cc/:file (which would read "brief" as a country code).
export function mountBriefCard({ app, limited, clientIp, getOverview, getRates }) {
  const renders = new Map(); // lang[#html] -> { t, buf, html? } — 5-minute render cache
  app.get("/api/card/brief/today.png", async (req, res) => {
    if (limited(clientIp(req), "card", 600, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    const lang = resolveLang(req.query.lang);
    const html = prefersHtml(req);
    const key = `${lang.code}${html ? "#html" : ""}`;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) {
      res.set(hit.html ? { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" } : { "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
      return res.send(hit.buf);
    }
    try {
      const overview = await getOverview();
      const items = overview?.items || {};
      const g = items.GOLD, s = items.SILVER;
      if (!g || g.price == null) return res.status(404).json({ error: "no price" });
      const rates = getRates()?.rates || {};
      const gramRow = (cur) => {
        const r = Number(rates[cur]);
        if (!r || !Number.isFinite(r) || r <= 0) return null;
        const v24 = (Number(g.price) / OZ_G) * r;
        return { cur, v24, v21: v24 * (21 / 24) };
      };
      if (html) {
        const imgUrl = `https://radarprice.org/api/card/brief/today.png${lang.code === "en" ? "" : `?lang=${lang.code}`}`;
        // The brief is gold-led with EG/SA gram rows; EG publishes ar+en, so
        // those two land on the EG gold page in-language, and every other
        // language lands on the root OF ITS OWN HOST (world languages on
        // world.radarprice.org), whose redirect resolves the visitor's own
        // country/language home (never a 404).
        const targetUrl = lang.code === "ar" || lang.code === "en" ? `https://radarprice.org/${lang.code}/eg/gold/` : `${hostBase(lang)}/`;
        const page = landingHtml({
          lang,
          title: `${assetNameL(lang, BY_SLUG.gold)} — ${countryNameL(lang, "EG")}`,
          contextLine: `${fmtNumL(lang, g.price)} USD${g.changePct != null ? ` · ${g.changePct >= 0 ? "▲" : "▼"} ${Math.abs(g.changePct).toFixed(2)}%` : ""}`,
          imgUrl,
          targetUrl,
          browseUrl: `${hostBase(lang)}/`,
          imgW: 1080, imgH: 1080,
        });
        renders.set(key, { t: Date.now(), buf: page, html: true });
        res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
        return res.send(page);
      }
      const movers = Object.entries(items)
        .filter(([, v]) => v && v.price != null && v.changePct != null)
        .sort((a, b) => Math.abs(b[1].changePct) - Math.abs(a[1].changePct))
        .slice(0, 3)
        .map(([sym, v]) => ({ name: BY_SYM[sym] ? assetNameL(lang, BY_SYM[sym]) : sym, changePct: v.changePct }));
      const dateText = dateTextL(lang, { weekday: "long", day: "numeric", month: "long" }, new Date(g.t || Date.now()));
      const buf = await renderBriefCardPng({
        gold: { price: g.price, changePct: g.changePct ?? null },
        silver: s && s.price != null ? { price: s.price, changePct: s.changePct ?? null } : null,
        eg: gramRow("EGP"), sa: gramRow("SAR"), movers, dateText, lang,
      });
      renders.set(key, { t: Date.now(), buf });
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
      res.send(buf);
    } catch (e) {
      console.error("brief card render failed", e.message || e);
      res.status(500).json({ error: "card failed" });
    }
  });
}
