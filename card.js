// card.js — dynamic share cards: GET /api/card/:cc/:slug.png renders a
// 1200x630 PNG (og:image / twitter:image) for one asset in one country, from
// the same live data the site serves: the overview snapshot for the price and
// 24h change, and the stored daily candles (price_daily via dailyHistory,
// cache history as fallback) for the 30-day mini-candlestick chart. Missing price, missing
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
//
// v3 — share context + honest rate limiting (owner report 2026-12-08):
// * ?unit=<key> (validated against the asset's catalog units) and, for
//   gold, ?karat=<k> render the card in the unit the SHARER had selected
//   on the page — v2 always rendered the default unit. A karat quote is a
//   per-gram price scaled by karat/24 (the brief card's gram-row math),
//   so a valid karat pins the display unit to gram.
// * The bare /api/card/:cc/:slug route (no .png) is the share endpoint:
//   it always answers the OG landing document (the Pages Function only
//   forwards preview crawlers here; human taps are 302'd to the asset
//   page at the edge). The landing's title is the asset page's own title
//   template, so the preview names the selected unit.
// * The rate limiter runs AFTER the render cache and keys on the real
//   client IP (the Function forwards CF-Connecting-IP as
//   X-Forwarded-For): cached responses never consume budget, and a
//   limited HTML client still receives the landing instead of bare JSON.
//
// v4 — per-country default units (2026-12-08): ?unit= is validated against
// the units available in the REQUESTED COUNTRY (catalog.js availableUnits:
// the tola extra only in PK/NP/BD/IN, the 10-gram extra only in IN), and a
// card with no ?unit= renders the country's default unit (catalog.js
// defaultUnitFor — gram in Egypt, ounce in the US, tola in Pakistan,
// 10 grams for Indian gold, kilo for Indian silver) instead of always
// ounce for precious metals. The site resolves the same defaults, so a
// shared card matches the page it was shared from.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { CATALOG, availableUnits, defaultUnitFor } from "./catalog.js";
import { FONT_REGULAR_B64, FONT_BOLD_B64 } from "./card-fonts.js";
import { BoundedLruCache } from "./snapshot-cache.js";

// Render-cache bounds: the key space (country x asset x language x unit
// x html/png) is combinatorial and every entry is a full PNG, so a plain
// Map retained every combination ever requested for the life of the
// process — the 5-minute TTL only decided freshness, never eviction.
// Byte caps are the real bound; hot cards stay, cold ones re-render.
const renderBytes = (e) => (typeof e?.buf === "string" ? Buffer.byteLength(e.buf) : e?.buf?.length ?? 0);

// In-flight render coalescing: the render cache only helps AFTER a
// render lands, so a burst of identical requests arriving together (a
// share going viral, a crawler fleet) each ran the full satori+resvg
// render, overview/history fetch and limiter charge for a byte-identical
// PNG — measured 20 concurrent same-key requests = 20 renders. The
// first request for a key claims it; identical requests wait for that
// render and serve it from the render cache exactly like a cache hit
// (no limiter charge). If the leader produced nothing cacheable
// (404/500), one waiter claims the retry and the rest keep waiting, so
// failure semantics are unchanged. The in-flight map is capped: past
// CARD_INFLIGHT_MAX distinct keys a render proceeds uncoalesced (the
// old behaviour) rather than letting hung upstreams accumulate entries
// for the life of the process.
export const CARD_INFLIGHT_MAX = 64;
async function claimRender(inflight, renders, key, blocked) {
  for (;;) {
    const pending = inflight.get(key);
    if (!pending) {
      // No await between the pending check, the limiter and the claim,
      // so two same-key requests can never both become the leader.
      if (blocked()) return { blocked: true };
      let settle;
      const run = new Promise((resolve) => { settle = resolve; });
      if (inflight.size < CARD_INFLIGHT_MAX) inflight.set(key, run);
      return { end: () => { if (inflight.get(key) === run) inflight.delete(key); settle(); } };
    }
    await pending;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) return { hit };
  }
}
const sendRenderHit = (res, hit) => {
  res.set(hit.html ? { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" } : { "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
  return res.send(hit.buf);
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Null-prototype lookup maps: slug/cc/unit arrive from the request, and a
// plain-object map resolves "constructor"/"toString"/"__proto__" through
// Object.prototype — BY_SLUG["constructor"] used to yield the Object
// constructor as a truthy "asset", pass the 404 check, then throw in
// availableUnits (asset.units undefined) outside the handler's try, so a
// made-up card URL 500'd/hung instead of answering the documented 404.
const nullProto = (obj) => Object.assign(Object.create(null), obj);
const BY_SLUG = nullProto(Object.fromEntries(CATALOG.map((c) => [c.slug, c])));
const BY_SYM = nullProto(Object.fromEntries(CATALOG.map((c) => [c.sym, c])));
const OZ_G = 31.1035; // grams per troy ounce (same constant as telegram.js)

// The site's QR (web/public/qr.svg, generated for the app hub), read once at
// boot and embedded in the brief card as a data-URI <img>. A backend-only
// checkout without the web tree simply renders the card without the QR.
let qrDataUri = null;
try {
  const qrSvg = fs.readFileSync(path.join(__dirname, "web", "public", "qr.svg"), "utf-8");
  qrDataUri = `data:image/svg+xml;base64,${Buffer.from(qrSvg).toString("base64")}`;
} catch { qrDataUri = null; }

// Verified local fuel prices (the site's costs track), read once at boot
// from the same files web/src/data/costs.ts merges: the automated
// costs.json wins per country, else costs-manual.json with
// costs-extra/<CC>.json overriding it country by country. Used only for
// the administered-asset card honesty (Phase C-3): a gasoline card in a
// country with a verified local price leads with it, exactly like the
// site hero. A backend-only checkout without the web tree simply has no
// rows, and administered cards fall back to the labelled benchmark.
let costsFuel = Object.create(null);
try {
  const dataDir = path.join(__dirname, "web", "src", "data");
  const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
  const auto = readJson(path.join(dataDir, "costs.json"));
  const merged = { ...(readJson(path.join(dataDir, "costs-manual.json")) ?? {}) };
  try {
    for (const f of fs.readdirSync(path.join(dataDir, "costs-extra"))) {
      const m = f.match(/^([A-Z]{2})\.json$/);
      if (m) { const v = readJson(path.join(dataDir, "costs-extra", f)); if (v) merged[m[1]] = v; }
    }
  } catch { /* no costs-extra dir in this checkout */ }
  for (const cc of new Set([...Object.keys(auto?.fuel ?? {}), ...Object.keys(merged)])) {
    const row = auto?.fuel?.[cc] ?? merged[cc]?.fuel;
    if (row) costsFuel[cc] = row;
  }
} catch { costsFuel = Object.create(null); }

// Association/official/market board gold gram prices (the gold-premium
// track), read once at boot from web/src/data/gold-premium/<CC>.json — the
// same rows the gold country page renders. A gold card in a row country
// carries the board gram price as its sub-caption, so the shared image tells
// the same local-market truth as the page. No row, no change.
let goldPremium = Object.create(null);
try {
  const gpDir = path.join(__dirname, "web", "src", "data", "gold-premium");
  for (const f of fs.readdirSync(gpDir)) {
    const m = f.match(/^([A-Z]{2})\.json$/);
    if (m) { try { goldPremium[m[1]] = JSON.parse(fs.readFileSync(path.join(gpDir, f), "utf8")); } catch { /* skip unreadable row */ } }
  }
} catch { goldPremium = Object.create(null); }
const hasFx = (a) => a.kind !== "index" && a.kind !== "forex";

// Country code -> currency. Mirror of web/src/data/countries.ts (the site's
// source of truth); regenerate if that file's country set changes.
const CC_CUR = nullProto({"EG": "EGP", "SA": "SAR", "AE": "AED", "KW": "KWD", "QA": "QAR", "BH": "BHD", "OM": "OMR", "JO": "JOD", "LB": "LBP", "IQ": "IQD", "LY": "LYD", "TN": "TND", "DZ": "DZD", "MA": "MAD", "SD": "SDG", "YE": "YER", "TR": "TRY", "IR": "IRR", "IN": "INR", "PK": "PKR", "BD": "BDT", "LK": "LKR", "NP": "NPR", "ID": "IDR", "MY": "MYR", "SG": "SGD", "TH": "THB", "VN": "VND", "PH": "PHP", "CN": "CNY", "HK": "HKD", "TW": "TWD", "JP": "JPY", "KR": "KRW", "KZ": "KZT", "GB": "GBP", "IE": "EUR", "DE": "EUR", "AT": "EUR", "CH": "CHF", "FR": "EUR", "BE": "EUR", "ES": "EUR", "IT": "EUR", "PT": "EUR", "NL": "EUR", "PL": "PLN", "RO": "RON", "GR": "EUR", "UA": "UAH", "RU": "RUB", "SE": "SEK", "CZ": "CZK", "HU": "HUF", "US": "USD", "CA": "CAD", "MX": "MXN", "BR": "BRL", "AR": "ARS", "CO": "COP", "CL": "CLP", "PE": "PEN", "NG": "NGN", "ZA": "ZAR", "KE": "KES", "GH": "GHS", "ET": "ETB", "AU": "AUD", "NZ": "NZD", "IL": "ILS", "SK": "EUR", "BG": "BGN", "RS": "RSD", "HR": "EUR", "DK": "DKK", "NO": "NOK", "FI": "EUR", "LT": "EUR", "LV": "EUR", "EE": "EUR", "SI": "EUR", "LU": "EUR", "CY": "EUR", "MT": "EUR", "IS": "ISK", "BY": "BYN", "UZ": "UZS", "AZ": "AZN", "GE": "GEL", "AM": "AMD", "KG": "KGS", "MN": "MNT", "AF": "AFN", "MM": "MMK", "KH": "KHR", "LA": "LAK", "BN": "BND", "MV": "MVR", "UG": "UGX", "TZ": "TZS", "ZM": "ZMW", "ZW": "USD", "RW": "RWF", "SN": "XOF", "CI": "XOF", "CM": "XAF", "AO": "AOA", "MZ": "MZN", "NA": "NAD", "BW": "BWP", "MU": "MUR", "SO": "SOS", "SY": "SYP", "PS": "ILS", "VE": "VES", "EC": "USD", "BO": "BOB", "PY": "PYG", "UY": "UYU", "CR": "CRC", "PA": "USD", "GT": "GTQ", "DO": "DOP", "HN": "HNL", "NI": "NIO", "JM": "JMD", "TT": "TTD", "MG": "MGA", "CD": "CDF", "ML": "XOF", "BF": "XOF", "GN": "GNF", "TG": "XOF", "BJ": "XOF", "SL": "SLE", "LR": "LRD", "MW": "MWK", "PG": "PGK", "FJ": "FJD", "BS": "BSD", "AD": "EUR", "AG": "XCD", "AL": "ALL", "BA": "BAM", "BB": "BBD", "BT": "BTN", "BZ": "BZD", "BI": "BIF", "CV": "CVE", "CF": "XAF", "TD": "XAF", "KM": "KMF", "CG": "XAF", "CU": "CUP", "DJ": "DJF", "DM": "XCD", "GQ": "XAF", "ER": "ERN", "SZ": "SZL", "GA": "XAF", "GM": "GMD", "GD": "XCD", "GW": "XOF", "GY": "GYD", "HT": "HTG", "KI": "AUD", "XK": "EUR", "LS": "LSL", "LI": "CHF", "MH": "USD", "FM": "USD", "MD": "MDL", "MC": "EUR", "ME": "EUR", "MK": "MKD", "NR": "AUD", "NE": "XOF", "PW": "USD", "KN": "XCD", "LC": "XCD", "VC": "XCD", "WS": "WST", "SM": "EUR", "ST": "STN", "SC": "SCR", "SB": "SBD", "SS": "SSP", "SR": "SRD", "TJ": "TJS", "TL": "USD", "TO": "TOP", "TM": "TMT", "TV": "AUD", "VU": "VUV", "VA": "EUR", "MR": "MRU", "PR": "USD", "MO": "MOP", "GL": "DKK", "BM": "BMD", "KY": "KYD", "RE": "EUR", "NC": "XPF", "PF": "XPF", "GP": "EUR", "MQ": "EUR", "GF": "EUR", "AW": "AWG", "CW": "ANG", "GI": "GIP", "JE": "GBP", "IM": "GBP", "GU": "USD", "VG": "USD", "FO": "DKK"});

// English unit labels (mirror of the en dict's u_* keys) for the "per …" line.
const UNIT_EN = nullProto({ gram: "gram", ounce: "ounce", kilo: "kilogram", tola: "tola", g10: "10 grams", ton: "tonne", lb: "pound", share: "share", rate: "rate", mbf: "1,000 board feet", barrel: "barrel", mmbtu: "MMBtu", gallon: "gallon", igallon: "imperial gallon", litre: "litre", bushel: "bushel", cwt: "hundredweight", quintal: "quintal (100 kg)", ardeb: "ardeb (150 kg)", therm: "therm", mwh: "MWh", kwh: "kWh", saca: "saca (60 kg)", candy: "candy (355.56 kg)", kgu: "kgU (approx.)", bag50: "bag (50 kg)", bag64: "bag (64 kg)", shortton: "short ton (907 kg)", coin: "coin", point: "points" });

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

// ---------- the 30-day chart ----------
// Real daily candlesticks when the stored history carries OHLC —
// price_daily does, and dailyHistory returns open/high/low next to the
// close: one candle per day, green/red by the day's own move, wick and
// body, over two dashed gridlines. Close-only history (the in-memory
// cache fallback has no OHLC to draw) keeps the line+area plot. Either
// way the block carries its own axis furniture — the period high/low as
// value labels in a side column and the first/last dates under the
// plot — so the strip reads as a chart, not a decoration. All values
// arrive in the card's display units (mountCard scales the raw rows).
const CHART_W = 952, CHART_H = 118;
function chartGeom(values) {
  const p = 8;
  let mn = Math.min(...values), mx = Math.max(...values);
  if (!(mx > mn)) { const pad = Math.abs(mx) * 0.01 || 1; mx += pad; mn -= pad; }
  const y = (v) => Number((CHART_H - p - ((CHART_H - 2 * p) * (v - mn)) / (mx - mn)).toFixed(1));
  return { p, mn, mx, y };
}
const gridLines = (geom) => [0.25, 0.75].map((f) => {
  const gy = (geom.p + (CHART_H - 2 * geom.p) * f).toFixed(1);
  return { type: "line", props: { x1: 0, y1: gy, x2: CHART_W, y2: gy, stroke: "#ffffff", strokeOpacity: 0.13, strokeWidth: 1.5, strokeDasharray: "4 6" } };
});
function candleElements(candles) {
  const geom = chartGeom(candles.flatMap((cd) => [cd.h, cd.l]));
  const slot = (CHART_W - 2 * geom.p) / candles.length;
  const bodyW = Math.max(12, Math.min(34, slot * 0.52));
  const kids = [...gridLines(geom)];
  candles.forEach((cd, i) => {
    const cx = geom.p + slot * (i + 0.5);
    const col = cd.c >= cd.o ? UP : DN;
    kids.push({ type: "line", props: { x1: cx.toFixed(1), y1: geom.y(cd.h), x2: cx.toFixed(1), y2: geom.y(cd.l), stroke: col, strokeWidth: 3, strokeLinecap: "round" } });
    const yTop = Math.min(geom.y(cd.o), geom.y(cd.c));
    kids.push({ type: "rect", props: { x: (cx - bodyW / 2).toFixed(1), y: yTop.toFixed(1), width: bodyW.toFixed(1), height: Math.max(3, Math.abs(geom.y(cd.o) - geom.y(cd.c))).toFixed(1), rx: 2, fill: col } });
  });
  const lastCd = candles[candles.length - 1];
  const lastCol = lastCd.c >= lastCd.o ? UP : DN;
  const lastCx = geom.p + slot * (candles.length - 0.5);
  kids.push({ type: "circle", props: { cx: lastCx.toFixed(1), cy: geom.y(lastCd.c), r: 5.5, fill: lastCol, stroke: PAPER, strokeWidth: 2 } });
  return { svg: { type: "svg", props: { width: CHART_W, height: CHART_H, viewBox: `0 0 ${CHART_W} ${CHART_H}`, children: kids } }, hi: geom.mx, lo: geom.mn, last: lastCd.c, lastColor: lastCol };
}
function lineElements(values, color) {
  const geom = chartGeom(values);
  const pts = values.map((v, i) => [(geom.p + ((CHART_W - 2 * geom.p) * i) / (values.length - 1)).toFixed(1), geom.y(v)]);
  const line = pts.map((q, i) => `${i ? "L" : "M"}${q[0]} ${q[1]}`).join(" ");
  return {
    svg: {
      type: "svg",
      props: {
        width: CHART_W, height: CHART_H, viewBox: `0 0 ${CHART_W} ${CHART_H}`,
        children: [
          ...gridLines(geom),
          { type: "path", props: { d: `${line} L${pts[pts.length - 1][0]} ${CHART_H} L${pts[0][0]} ${CHART_H} Z`, fill: color, fillOpacity: 0.16 } },
          { type: "path", props: { d: line, fill: "none", stroke: color, strokeWidth: 4, strokeLinejoin: "round", strokeLinecap: "round" } },
          { type: "circle", props: { cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1], r: 5.5, fill: color, stroke: PAPER, strokeWidth: 2 } },
        ],
      },
    },
    hi: geom.mx, lo: geom.mn, last: values[values.length - 1], lastColor: color,
  };
}
function chartBlock(chart, firstDate, lastDate, lang, rtl) {
  const mGap = rtl ? "marginRight" : "marginLeft";
  // The candles are drawn in SVG coordinates — always LTR: first candle at
  // the left, last-close dot at the right. But a space-between flex row
  // under direction:rtl mirrors its children (verified with a satori ink
  // probe, 2026-12-08: unswapped, firstDate rendered at the RIGHT in RTL,
  // under the last candle). So in RTL the labels are fed in reverse —
  // firstDate ends up under the FIRST candle in both directions.
  return div({ display: "flex", flexDirection: "column", marginTop: 22 }, [
    div({ display: "flex" }, [
      chart.svg,
      div({ display: "flex", flexDirection: "column", justifyContent: "space-between", [mGap]: 18, paddingTop: 2, paddingBottom: 2 }, [
        txt({ fontSize: 20, fontWeight: 700, color: MUT }, fmtNumL(lang, chart.hi)),
        txt({ fontSize: 20, fontWeight: 700, color: chart.lastColor }, fmtNumL(lang, chart.last)),
        txt({ fontSize: 20, fontWeight: 700, color: MUT }, fmtNumL(lang, chart.lo)),
      ]),
    ]),
    firstDate || lastDate ? div({ display: "flex", justifyContent: "space-between", marginTop: 6, width: CHART_W, alignSelf: "flex-start" }, [
      txt({ fontSize: 19, color: MUT }, (rtl ? lastDate : firstDate) || ""),
      txt({ fontSize: 19, color: MUT }, (rtl ? firstDate : lastDate) || ""),
    ]) : null,
  ].filter(Boolean));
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
// One decoded Buffer per family/weight, shared by every language stack:
// fontStack used to base64-decode the full fallback set into fresh Buffers
// per language (~97 stacks x every family retained for the process life).
const fontBufCache = new Map();
function fontBuf(fam, w, b64) {
  const key = `${fam}-${w}`;
  if (!fontBufCache.has(key)) fontBufCache.set(key, Buffer.from(b64, "base64"));
  return fontBufCache.get(key);
}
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
    if (b64) fonts.push({ name: `RP-${fam}`, data: fontBuf(fam, f[w] ? w : 400, b64), weight: w, style: "normal" });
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

// The document title for card landings and the share endpoint: the same
// template the asset page itself uses (AssetPage.astro — title /
// title_idx / tail_title), so a shared link's preview names the asset,
// the country and the unit the sharer had selected (the karat appended
// for karat shares). Falls back to the v2 "Asset — Country" shape when a
// dictionary lacks the template.
function pageTitle(lang, asset, cc, unitKey, karat, curLabel) {
  const a = assetNameL(lang, asset);
  const country = countryNameL(lang, cc);
  const tpl = asset.tail ? t(lang, "tail_title") : asset.kind === "index" ? t(lang, "title_idx") : t(lang, "title");
  if (!tpl) return `${a} — ${country}`;
  const u = karat != null ? `${unitLabel(lang, "gram")} · ${karat}K` : unitLabel(lang, unitKey);
  return tpl.split("{a}").join(a).split("{country}").join(country).split("{u}").join(u).split("{cur}").join(curLabel || "");
}

function landingHtml({ lang, title, contextLine, imgUrl, targetUrl, browseUrl, ogUrl, imgW = 1200, imgH = 630 }) {
  return `<!doctype html>
<html lang="${esc(lang.bcp)}" dir="${lang.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Radar Price</title>
<meta property="og:title" content="${esc(title)} — Radar Price">
${ogUrl ? `<meta property="og:url" content="${esc(ogUrl)}">\n` : ""}<meta property="og:image" content="${esc(imgUrl)}">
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

export async function renderCardPng({ assetName, countryName, unitKey, value, curLabel, changePct, spark, sparkDates = null, candles = null, dateText, lang = EN_LANG, karat = null, caption = null, captionSub = null }) {
  const rtl = lang.dir === "rtl";
  // A karat card quotes per gram at the karat's purity: the "per …" line
  // names the gram and the karat (e.g. "per gram · 21K").
  const perText = karat != null ? `${perLine(lang, "gram")} · ${karat}K` : perLine(lang, unitKey);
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
      txt({ fontSize: 26, color: MUT, marginTop: 4 }, unitKey === "point" && lang.code === "en" ? "index points" : `${perText}${curLabel ? ` · ${curLabel}` : ""}`),
      div({ display: "flex", alignItems: "center", marginTop: 12 }, [
        txt({ fontSize: 92, fontWeight: 700, color: "#ffffff" }, fmtNumL(lang, value)),
        curLabel ? txt({ fontSize: 40, fontWeight: 700, color: GOLD, [mStart]: 18 }, curLabel) : null,
        badge,
      ].filter(Boolean)),
      ...(caption ? [txt({ fontSize: 23, fontWeight: 700, color: GOLD, marginTop: 10 }, caption)] : []),
      ...(captionSub ? [txt({ fontSize: 20, color: MUT, marginTop: 4 }, captionSub)] : []),
      candles && candles.length >= 2
        ? chartBlock(candleElements(candles), candles[0].d, candles[candles.length - 1].d, lang, rtl)
        : spark && spark.length >= 2
          ? chartBlock(lineElements(spark, chgColor), sparkDates?.[0], sparkDates?.[1], lang, rtl)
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
  const renders = new BoundedLruCache({ maxEntries: 512, maxBytes: 32 * 1024 * 1024, sizeOf: renderBytes }); // "CC/slug/lang/unit[#html]" -> { t, buf, html? } — 5-minute render cache, byte-bounded
  const inflight = new Map(); // key -> settle promise of the one in-flight render (claimRender)
  app.get("/api/card/:cc/:file", async (req, res) => {
    const cc = String(req.params.cc || "").toUpperCase();
    const file = String(req.params.file || "");
    // Two shapes share this route: "<slug>.png" (the card image and its
    // human landing) and the bare "<slug>" — the share endpoint the site's
    // Share button points at since 2026-12-08. The share endpoint always
    // answers the OG landing document: the Pages Function forwards only
    // preview crawlers here, and 302s human taps to the asset page at the
    // edge, so no human ever reads this document directly.
    const share = !file.endsWith(".png");
    const slug = share ? file : file.slice(0, -4);
    const asset = BY_SLUG[slug];
    const cur = CC_CUR[cc];
    if (!asset || !cur) return res.status(404).json({ error: "not found" });
    const lang = resolveLang(req.query.lang);
    const html = share || prefersHtml(req);
    // Share context: ?unit= is honoured only when it names one of the
    // units available in the requested country (catalog.js
    // availableUnits — anything else falls back to the country's default
    // unit, catalog.js defaultUnitFor: the unit the site's page for this
    // country opens on). ?karat= is honoured only for assets that carry
    // karats (gold): a karat quote is per-gram × karat/24, so a valid
    // karat pins the display unit to gram.
    const unitReq = String(req.query.unit || "").toLowerCase();
    const unitParam = availableUnits(cc, asset).includes(unitReq) ? unitReq : null;
    const karatRaw = Number(req.query.karat);
    const karat = asset.karats && asset.karats.includes(karatRaw) ? karatRaw : null;
    const unitKey = karat != null ? "gram" : unitParam ?? defaultUnitFor(cc, asset);
    // The cache key carries the REQUESTED context, not just the effective
    // unit: an explicit ?unit=ounce landing declares that unit in its
    // og:image URL, the default landing declares none — same card image,
    // different documents, so they must not share an entry.
    const key = `${cc}/${slug}/${lang.code}/${unitParam ?? "def"}${karat != null ? `k${karat}` : ""}${html ? "#html" : ""}`;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) return sendRenderHit(res, hit);
    // Rate limiting AFTER the render cache (owner report 2026-12-08: the
    // limiter ran first, so cached cards still burned budget — and every
    // proxied request shared the Cloudflare egress IPs' single bucket, so
    // recipients opened shares into a bare 429 JSON). Cached responses
    // never consume budget; the key is now the real client IP (the card
    // Function forwards CF-Connecting-IP as X-Forwarded-For and
    // clientIp() prefers it), so the budget is 2,000/hr per person, sized
    // for social-preview traffic. A limited HTML client falls through and
    // still gets the landing document below — it costs no PNG render;
    // only image/JSON clients see the 429.
    const claim = await claimRender(inflight, renders, key, () => limited(clientIp(req), "card", 2000, 3600 * 1000) && !html);
    if (claim.hit) return sendRenderHit(res, claim.hit);
    if (claim.blocked) return res.status(429).json({ error: "too many requests" });
    try {
      const overview = await getOverview();
      const item = overview?.items?.[asset.sym];
      if (!item || item.price == null) return res.status(404).json({ error: "no price" });
      const rates = getRates()?.rates || {};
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
        // Karat (gold only, validated above) scales the per-gram value by
        // karat/24 — the brief card's gram-row math. Gold has no
        // nativeCur, so this branch is the only one a karat can reach.
        value = item.price * factor * rates[cur] * (karat != null ? karat / 24 : 1);
        curLabel = cur;
      }
      // Phase C-3 (copy honesty): an administered asset's converted figure
      // is a wholesale benchmark, not the country's price — the card tells
      // the same truth as the Phase B hero. Where the costs track holds a
      // verified local fuel price for this country (gasoline only), the
      // card leads with it — costs petrol95 per litre -> card currency ->
      // the selected unit through the catalog's exact gallon factor — and
      // the benchmark's chart and 24h badge are suppressed below (they are
      // the benchmark's series, not the local price's). Everywhere else an
      // administered card captions its figure with the benchmark-reference
      // label. Market assets are untouched (caption stays null).
      const administered = asset.pricing === "administered";
      let caption = null, captionSub = null, localFuel = false;
      if (administered && asset.slug === "gasoline") {
        const row = costsFuel[cc];
        if (row && row.petrol95 != null && rates[row.cur] && rates[cur]) {
          const lv = (row.petrol95 / rates[row.cur]) * rates[cur] * 3.785411784 * factor;
          if (Number.isFinite(lv)) {
            value = lv; localFuel = true;
            const leadTier = row.tiers?.find((tier) => tier.lead);
            const tierLabel = (tier) => {
              const tpl = t(lang, `fuel_tier_${tier.label}`);
              return tpl ? tpl.split("{volume}").join(tier.volume != null ? fmtNumL(lang, tier.volume) : "") : tier.label;
            };
            caption = [t(lang, "local_price"), leadTier ? tierLabel(leadTier) : null].filter(Boolean).join(" · ") || null;
            const tierNoteTpl = row.tiers?.length ? t(lang, "fuel_tiers_note") : null;
            const tierNote = tierNoteTpl ? tierNoteTpl.split("{tiers}").join(row.tiers.map((tier) => {
              const cur = tier.cur ?? row.cur;
              const value = tier.range ? `${fmtNumL(lang, tier.range[0])}–${fmtNumL(lang, tier.range[1])}` : fmtNumL(lang, tier.value);
              return `${tierLabel(tier)}: ${value} ${cur}`;
            }).join("; ")) : null;
            const asof = t(lang, "costs_asof"), srcT = t(lang, "costs_source");
            captionSub = [tierNote, asof ? asof.split("{date}").join(row.date) : null, srcT ? srcT.split("{src}").join(row.src) : null].filter(Boolean).join(" · ") || null;
          }
        }
      }
      if (administered && !localFuel) caption = t(lang, "benchmark_reference");
      // Other-assets audit 2026-12-10: wholesale-benchmark cards carry the
      // same benchmark-reference caption as the page hero.
      if (asset.pricing === "benchmark") caption = [t(lang, "benchmark_reference"), asset.benchmarkOrigin].filter(Boolean).join(" · ");
      // Gold board price sub-caption (gold-premium track): the association /
      // official / market gram price for this country, highest published
      // karat, converted to the card currency. The headline stays the live
      // spot-derived price; the board figure is dated context beneath it.
      if (asset.sym === "GOLD" && !captionSub) {
        const row = goldPremium[cc];
        if (row && rates[row.cur] && rates[cur]) {
          const k = Math.max(...Object.keys(row.grams).map(Number));
          const perGram = row.quotedUnit === "tola" ? row.grams[String(k)] / 11.6638 : row.grams[String(k)];
          const bv = (perGram / rates[row.cur]) * rates[cur];
          const board = t(lang, "gp_board");
          if (Number.isFinite(bv) && board) captionSub = `${board} ${k}K: ${fmtNumL(lang, bv)} ${cur} · ${row.date}`;
        }
      }
      const assetName = assetNameL(lang, asset);
      if (html) {
        // Human landing / share document: no PNG render needed — the
        // page's <img> re-requests the PNG URL with an image Accept and
        // gets the PNG variant. The image URL carries the same share
        // context (unit/karat) as this document, so the preview image a
        // crawler extracts matches the context the document declares.
        // With no context requested it stays byte-identical to v2.
        const iq = new URLSearchParams();
        if (lang.code !== "en") iq.set("lang", lang.code);
        if (unitParam) iq.set("unit", unitParam);
        if (karat != null) iq.set("karat", String(karat));
        const iqs = iq.toString();
        const imgUrl = `https://radarprice.org/api/card/${cc.toLowerCase()}/${slug}.png${iqs ? `?${iqs}` : ""}`;
        const chg = item.changePct != null ? ` · ${item.changePct >= 0 ? "▲" : "▼"} ${Math.abs(item.changePct).toFixed(2)}%` : "";
        // Tail assets live at /<lang>/p/<slug>/ — the per-country path
        // does not exist for them (the v2 landing's button 404'd there).
        const pageUrl = asset.tail ? `${hostBase(lang)}/${lang.code}/p/${slug}/` : `${hostBase(lang)}/${lang.code}/${cc.toLowerCase()}/${slug}/`;
        const page = landingHtml({
          lang,
          title: pageTitle(lang, asset, cc, unitKey, karat, curLabel),
          contextLine: `${fmtNumL(lang, value)}${curLabel ? ` ${curLabel}` : ""}${localFuel ? "" : chg}${caption ? ` · ${caption}` : ""}`,
          imgUrl,
          targetUrl: pageUrl,
          browseUrl: `${hostBase(lang)}/${lang.code}/${cc.toLowerCase()}/`,
          ogUrl: pageUrl,
        });
        renders.set(key, { t: Date.now(), buf: page, html: true });
        res.set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
        return res.send(page);
      }
      // Stored daily candles: DB first (same source as /api/history), the
      // in-memory cache history as fallback. The last 30 stored days draw
      // the chart — as real candlesticks when the rows carry OHLC (the DB
      // rows do), as a line over the closes when they do not (the cache
      // fallback is close-only). 45 days are requested so market holidays
      // still leave ~30 rows.
      let rows = null;
      try { rows = await dailyHistory(asset.sym, 45); } catch { rows = null; }
      const numOrNull = (x) => { const n = Number(x); return Number.isFinite(n) ? n : null; };
      let closes = rows && rows.length ? rows.map((r) => ({ date: r.date, value: Number(r.value), o: numOrNull(r.open), h: numOrNull(r.high), l: numOrNull(r.low) })) : (getCacheHistory()?.[asset.sym] || []).map((h) => ({ date: h.date, value: Number(h.value), o: null, h: null, l: null }));
      closes = closes.filter((r) => Number.isFinite(r.value));
      const last30 = closes.slice(-30);
      const spark = last30.map((r) => r.value);
      // The hero value is linear in the raw price on every branch above,
      // so one scale factor converts the stored rows into the units the
      // card prints (the headline unit in the card's currency).
      const scale = item.price > 0 && Number.isFinite(value) ? value / item.price : 1;
      const dayLabel = (d) => { try { return dateTextL(lang, { day: "numeric", month: "short" }, new Date(`${d}T00:00:00Z`)); } catch { return ""; } };
      const ohlcRows = last30.filter((r) => r.o != null && r.h != null && r.l != null && r.h >= r.l);
      const candles = ohlcRows.length >= 2 ? ohlcRows.map((r) => ({ o: r.o * scale, h: r.h * scale, l: r.l * scale, c: r.value * scale, d: dayLabel(r.date) })) : null;
      const sparkDates = last30.length >= 2 ? [dayLabel(last30[0].date), dayLabel(last30[last30.length - 1].date)] : null;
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
      const shownDate = localFuel ? dateTextL(lang, { day: "numeric", month: "short", year: "numeric" }, new Date(`${costsFuel[cc].date}T00:00:00Z`)) : dateText;
      const buf = await renderCardPng({ assetName, countryName, unitKey, value, curLabel, changePct: localFuel ? null : changePct, spark: localFuel ? null : (spark.length >= 2 ? spark : null), sparkDates: localFuel ? null : sparkDates, candles: localFuel ? null : candles, dateText: shownDate, lang, karat, caption, captionSub });
      renders.set(key, { t: Date.now(), buf });
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "Vary": "Accept" });
      res.send(buf);
    } catch (e) {
      console.error("card render failed", key, e.message || e);
      res.status(500).json({ error: "card failed" });
    } finally {
      claim.end();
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
          txt({ fontSize: 23, color: MUT, marginTop: 6 }, "Live prices · 157 assets · 166 currencies · 215 countries"),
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
  const renders = new BoundedLruCache({ maxEntries: 256, maxBytes: 16 * 1024 * 1024, sizeOf: renderBytes }); // lang[#html] -> { t, buf, html? } — 5-minute render cache, byte-bounded
  const inflight = new Map(); // key -> settle promise of the one in-flight render (claimRender)
  app.get("/api/card/brief/today.png", async (req, res) => {
    const lang = resolveLang(req.query.lang);
    const html = prefersHtml(req);
    const key = `${lang.code}${html ? "#html" : ""}`;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) return sendRenderHit(res, hit);
    // Same limiter discipline as the asset card (see mountCard): after
    // the render cache, real-client-IP key, 2,000/hr, and a limited HTML
    // client still receives the landing instead of bare JSON.
    const claim = await claimRender(inflight, renders, key, () => limited(clientIp(req), "card", 2000, 3600 * 1000) && !html);
    if (claim.hit) return sendRenderHit(res, claim.hit);
    if (claim.blocked) return res.status(429).json({ error: "too many requests" });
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
    } finally {
      claim.end();
    }
  });
}
