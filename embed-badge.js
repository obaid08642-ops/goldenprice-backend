// embed-badge.js — local-price embed badges for bloggers (feature slice 3).
//
// Extends the existing USD widget card (server.js GET /embed/:symbol +
// GET /widget.js, fixed 300x118 dark) with three LOCAL-price badge
// variants, owner flag, ON by default since Phase 7 (env EMBED_BADGES_ENABLED=0 or admin config disables):
//
//   gold-gram  GET /embed/GOLD?variant=gold-gram&cc=EG&lang=ar&karat=21
//   fuel       GET /embed/GASOLINE?variant=fuel&cc=SA&lang=ar
//   spot       GET /embed/BTC?variant=spot&cc=EG&lang=en
//   image      GET /embed/badge.svg?variant=gold-gram&cc=EG&lang=ar&karat=21
//              (single path segment, so the existing Pages Function
//              web/functions/embed/[symbol].js proxies it unchanged,
//              query string included — no new function file, and the
//              snippet generator lives on the existing /{en,ar}/widget/
//              page: +0 web files.)
//
// Flag design (partners.js pattern): config in app_kv
// ("embed_badges_config"), default { enabled: false }; the owner flips
// it via POST /api/admin/embed-badges (same admin gate as partners) or
// bootstraps with env EMBED_BADGES_ENABLED=1 (env, when set, wins over
// kv so a deploy can force the surface off/on without a DB write).
// While OFF: variant params on /embed/:symbol are ignored and the
// legacy USD card renders byte-identically; /embed/badge.svg 404s;
// GET /api/embed-badges reports { enabled: false } and the widget page
// generator section stays hidden — nothing new renders anywhere.
//
// Honesty rules (same as card.js / the asset pages):
// - Gold gram: a verified board row (web/src/data/gold-premium/<CC>.json)
//   leads, captioned with its publisher + date (observed local price).
//   Else a country factor from web/src/data/local-factors.json (when
//   that dataset lands) is applied and labelled an ESTIMATE. Else the
//   spot-derived gram is labelled converted-from-global. The three are
//   never conflated, and no figure is fabricated: missing price/FX is
//   a 503, unknown symbol/country/variant a 404/400.
// - Fuel: a verified costs row (petrol95 per litre) leads with its
//   source + date; without one the converted gasoline benchmark is
//   captioned as a benchmark reference, never as the local price.
// - Spot: global price converted at the live FX rate, captioned as
//   converted; benchmark/administered assets keep the benchmark caption.
// - Attribution, two distinct layers, both explicit: (1) the card/image
//   itself shows a visible "Prices by Radar Price" line (a link inside
//   the iframe card) — that is part of the free badge, never hidden;
//   (2) the generated snippet's EXTERNAL source link (anchor wrapping
//   the <img>, or a text link under iframe/script) is optional: on by
//   default in the builder, removable with one untick /
//   buildSnippet({ attribution: false }), and the badge works exactly
//   the same without it. Nothing is paid for either link.
// - No pop/push/vignette formats exist here by construction: the only
//   surfaces are an inline iframe, an inline SVG image and the async
//   script loader, exactly like the existing widget.
import fs from "fs";
import path from "path";
import crypto from "node:crypto";
import { fileURLToPath } from "url";
import { BoundedLruCache } from "./snapshot-cache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OZ_G = 31.1035; // grams per troy ounce (same constant as card.js)
export const BADGE_VARIANTS = ["gold-gram", "fuel", "spot"];
export const BADGE_W = 300, BADGE_H = 118; // same box as the legacy card
export const BADGE_RENDER_CACHE_MAX = 1024; // render-cache entry cap (byte cap below)

// Country code -> currency. Mirror of web/src/data/countries.ts via
// card.js CC_CUR (the site's source of truth); regenerate if that
// file's country set changes.
const CC_CUR = {"EG": "EGP", "SA": "SAR", "AE": "AED", "KW": "KWD", "QA": "QAR", "BH": "BHD", "OM": "OMR", "JO": "JOD", "LB": "LBP", "IQ": "IQD", "LY": "LYD", "TN": "TND", "DZ": "DZD", "MA": "MAD", "SD": "SDG", "YE": "YER", "TR": "TRY", "IR": "IRR", "IN": "INR", "PK": "PKR", "BD": "BDT", "LK": "LKR", "NP": "NPR", "ID": "IDR", "MY": "MYR", "SG": "SGD", "TH": "THB", "VN": "VND", "PH": "PHP", "CN": "CNY", "HK": "HKD", "TW": "TWD", "JP": "JPY", "KR": "KRW", "KZ": "KZT", "GB": "GBP", "IE": "EUR", "DE": "EUR", "AT": "EUR", "CH": "CHF", "FR": "EUR", "BE": "EUR", "ES": "EUR", "IT": "EUR", "PT": "EUR", "NL": "EUR", "PL": "PLN", "RO": "RON", "GR": "EUR", "UA": "UAH", "RU": "RUB", "SE": "SEK", "CZ": "CZK", "HU": "HUF", "US": "USD", "CA": "CAD", "MX": "MXN", "BR": "BRL", "AR": "ARS", "CO": "COP", "CL": "CLP", "PE": "PEN", "NG": "NGN", "ZA": "ZAR", "KE": "KES", "GH": "GHS", "ET": "ETB", "AU": "AUD", "NZ": "NZD", "IL": "ILS", "SK": "EUR", "BG": "BGN", "RS": "RSD", "HR": "EUR", "DK": "DKK", "NO": "NOK", "FI": "EUR", "LT": "EUR", "LV": "EUR", "EE": "EUR", "SI": "EUR", "LU": "EUR", "CY": "EUR", "MT": "EUR", "IS": "ISK", "BY": "BYN", "UZ": "UZS", "AZ": "AZN", "GE": "GEL", "AM": "AMD", "KG": "KGS", "MN": "MNT", "AF": "AFN", "MM": "MMK", "KH": "KHR", "LA": "LAK", "BN": "BND", "MV": "MVR", "UG": "UGX", "TZ": "TZS", "ZM": "ZMW", "ZW": "USD", "RW": "RWF", "SN": "XOF", "CI": "XOF", "CM": "XAF", "AO": "AOA", "MZ": "MZN", "NA": "NAD", "BW": "BWP", "MU": "MUR", "SO": "SOS", "SY": "SYP", "PS": "ILS", "VE": "VES", "EC": "USD", "BO": "BOB", "PY": "PYG", "UY": "UYU", "CR": "CRC", "PA": "USD", "GT": "GTQ", "DO": "DOP", "HN": "HNL", "NI": "NIO", "JM": "JMD", "TT": "TTD", "MG": "MGA", "CD": "CDF", "ML": "XOF", "BF": "XOF", "GN": "GNF", "TG": "XOF", "BJ": "XOF", "SL": "SLE", "LR": "LRD", "MW": "MWK", "PG": "PGK", "FJ": "FJD", "BS": "BSD", "AD": "EUR", "AG": "XCD", "AL": "ALL", "BA": "BAM", "BB": "BBD", "BT": "BTN", "BZ": "BZD", "BI": "BIF", "CV": "CVE", "CF": "XAF", "TD": "XAF", "KM": "KMF", "CG": "XAF", "CU": "CUP", "DJ": "DJF", "DM": "XCD", "GQ": "XAF", "ER": "ERN", "SZ": "SZL", "GA": "XAF", "GM": "GMD", "GD": "XCD", "GW": "XOF", "GY": "GYD", "HT": "HTG", "KI": "AUD", "XK": "EUR", "LS": "LSL", "LI": "CHF", "MH": "USD", "FM": "USD", "MD": "MDL", "MC": "EUR", "ME": "EUR", "MK": "MKD", "NR": "AUD", "NE": "XOF", "PW": "USD", "KN": "XCD", "LC": "XCD", "VC": "XCD", "WS": "WST", "SM": "EUR", "ST": "STN", "SC": "SCR", "SB": "SBD", "SS": "SSP", "SR": "SRD", "TJ": "TJS", "TL": "USD", "TO": "TOP", "TM": "TMT", "TV": "AUD", "VU": "VUV", "VA": "EUR", "MR": "MRU", "PR": "USD", "MO": "MOP", "GL": "DKK", "BM": "BMD", "KY": "KYD", "RE": "EUR", "NC": "XPF", "PF": "XPF", "GP": "EUR", "MQ": "EUR", "GF": "EUR", "AW": "AWG", "CW": "ANG", "GI": "GIP", "JE": "GBP", "IM": "GBP", "GU": "USD", "VG": "USD", "FO": "DKK"};

// ---------- flag config (partners-style) ----------
export function defaultBadgeConfig() {
  return { enabled: true, variants: { "gold-gram": true, fuel: true, spot: true } };
}
export function sanitizeBadgeConfig(input) {
  const errors = [];
  const cfg = defaultBadgeConfig();
  if (!input || typeof input !== "object") return { config: cfg, errors: ["config must be an object"] };
  cfg.enabled = input.enabled !== false; // Phase 7: on unless explicitly disabled
  // variants must be a plain object: `v in "x"` throws TypeError, so a
  // poisoned kv config crashed every badge route instead of defaulting.
  const variants = input.variants && typeof input.variants === "object" && !Array.isArray(input.variants)
    ? input.variants : null;
  if (input.variants != null && !variants) errors.push("variants must be an object");
  for (const v of BADGE_VARIANTS) {
    if (variants && v in variants) cfg.variants[v] = variants[v] === true;
  }
  for (const k of Object.keys(variants || {})) {
    if (!BADGE_VARIANTS.includes(k)) errors.push(`unknown variant: ${k}`);
  }
  return { config: cfg, errors };
}
// Env, when set, wins over kv: "1" forces on, "0" forces off.
export function effectiveBadgeConfig(cfg, env = process.env) {
  const out = sanitizeBadgeConfig(cfg || {}).config;
  if (env.EMBED_BADGES_ENABLED === "1") out.enabled = true;
  else if (env.EMBED_BADGES_ENABLED === "0") out.enabled = false;
  return out;
}
// Only the three known variants can be enabled: an unknown ?variant=
// used to pass this gate (variants[junk] !== false), hijacking the
// legacy card into a 400 and minting junk render-cache keys.
export const badgeEnabled = (cfg, variant) =>
  !!cfg?.enabled && BADGE_VARIANTS.includes(variant) && cfg.variants?.[variant] !== false;

// ---------- local datasets (boot-read, card.js pattern) ----------
// Verified local fuel rows + gold board rows, read once at boot from
// the same files card.js reads. local-factors.json is the factor-model
// dataset (owner decision 2026-12-10: local = global x country factor,
// estimate-labelled, separate from observed board prices); it does not
// exist yet, so the loader simply finds no factors until it lands —
// shape: { "EG": { "goldGram": { "factor": 1.035, "date": "2026-12-10",
// "src": "..." } } } (a bare number is also accepted).
function loadLocalData(dataDir = path.join(__dirname, "web", "src", "data")) {
  const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
  let costsFuel = {}, goldPremium = {}, localFactors = {};
  try {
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
  } catch { costsFuel = {}; }
  try {
    for (const f of fs.readdirSync(path.join(dataDir, "gold-premium"))) {
      const m = f.match(/^([A-Z]{2})\.json$/);
      if (m) { const v = readJson(path.join(dataDir, "gold-premium", f)); if (v) goldPremium[m[1]] = v; }
    }
  } catch { goldPremium = {}; }
  localFactors = readJson(path.join(dataDir, "local-factors.json")) || {};
  return { costsFuel, goldPremium, localFactors };
}

// ---------- labels (en/ar; other langs fall back to en) ----------
const L = {
  en: {
    goldGram: (k) => `Gold ${k}K · per gram`, fuel: "Petrol 95 · per litre",
    board: "Local board price", estimate: "Estimate (local factor)",
    converted: "Converted from the global price",
    benchmark: "Global benchmark reference — not the local pump price",
    localPrice: "Local price", asOf: (d) => `as of ${d}`, asOfTime: (d) => `as of ${d} UTC`, source: (s) => `Source: ${s}`,
    derived: (k, from) => `${k}K derived from the ${from}K board price`,
    perGram: "per gram", powered: "Prices by Radar Price",
  },
  ar: {
    goldGram: (k) => `الذهب عيار ${k} · للجرام`, fuel: "بنزين 95 · للتر",
    board: "سعر السوق المحلي", estimate: "تقدير (معامل محلي)",
    converted: "محوّل من السعر العالمي",
    benchmark: "مرجع عالمي (جملة) — ليس سعر المحطة المحلي",
    localPrice: "السعر المحلي", asOf: (d) => `بتاريخ ${d}`, asOfTime: (d) => `بتاريخ ${d} UTC`, source: (s) => `المصدر: ${s}`,
    derived: (k, from) => `عيار ${k} مشتق من سعر عيار ${from} بالسوق`,
    perGram: "للجرام", powered: "الأسعار من رادار الأسعار",
  },
};
export const badgeLang = (raw) => (String(raw || "").toLowerCase().startsWith("ar") ? "ar" : "en");
const digitsFor = (v) => (v >= 100000 ? 0 : v >= 1 ? 2 : 4); // site fmt() rule
const fmtNum = (v) => new Intl.NumberFormat("en-US", {
  minimumFractionDigits: digitsFor(Math.abs(v)), maximumFractionDigits: digitsFor(Math.abs(v)),
}).format(v);
export const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// A usable FX rate / price / change: finite number only. A negative
// rate times a negative price used to multiply into a fake positive
// badge price, and NaN/Infinity changePct rendered literally.
const posNum = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const chgOf = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
// As-of timestamp from an existing epoch-ms field (overview item.t,
// the live cache stamp) — never render time, never invented: a
// missing/non-finite/non-positive/future stamp yields null and the
// card simply carries no time line. Returns ISO + display forms.
export function asOfOf(t, now = Date.now()) {
  if (typeof t !== "number" || !Number.isFinite(t) || t <= 0 || t > now) return null;
  const iso = new Date(t).toISOString();
  return { iso, text: iso.slice(0, 16).replace("T", " ") };
}

// Country asset page the attribution links to (card.js pageUrl rule:
// tail assets have one global page per language, no country segment).
export function badgeHref({ site, lang, cc, asset }) {
  const base = String(site || "https://radarprice.org").replace(/\/$/, "");
  return asset.tail
    ? `${base}/${lang}/p/${asset.slug}/`
    : `${base}/${lang}/${String(cc).toLowerCase()}/${asset.slug}/`;
}

// ---------- payload ----------
// Pure: all data arrives via deps, so tests run on fixtures.
// Returns { status, error } or the render payload. `basis` records
// which honesty tier produced the figure: board | factor-estimate |
// converted | local-fuel | benchmark.
export function buildBadgePayload(req, deps) {
  const variant = String(req.variant || "");
  const cc = String(req.cc || "").toUpperCase();
  const lang = badgeLang(req.lang);
  const t = L[lang];
  const asset = deps.asset;
  if (!BADGE_VARIANTS.includes(variant)) return { status: 400, error: "unknown variant" };
  if (!asset) return { status: 404, error: "unknown symbol" };
  const cur = CC_CUR[cc];
  if (!cur) return { status: 400, error: "unknown country" };
  if (variant === "gold-gram" && asset.sym !== "GOLD") return { status: 400, error: "gold-gram is GOLD only" };
  if (variant === "fuel" && asset.sym !== "GASOLINE") return { status: 400, error: "fuel is GASOLINE only" };
  if (variant === "spot" && (asset.kind === "index" || asset.kind === "forex"))
    return { status: 400, error: "spot needs a priced asset (not index/forex)" };
  const rates = deps.rates || {};
  const href = badgeHref({ site: deps.site, lang, cc, asset });
  const base = { variant, cc, cur, lang, href, powered: t.powered, changePct: null, asOf: null };

  if (variant === "gold-gram") {
    const karat = [24, 22, 21, 18].includes(Number(req.karat)) ? Number(req.karat) : 24;
    const title = `${t.goldGram(karat)} · ${cc}`;
    const board = deps.goldPremium?.[cc];
    if (board?.grams && posNum(rates[board.cur]) && posNum(rates[cur])) {
      // Observed board gram: exact karat when published, else the
      // highest published karat scaled by karat ratio (still captioned
      // board + publisher + date; the scaling is arithmetic, not a
      // second observation, so the note says so via `derived`).
      // Only positive gram rows count as published: a negative/zero row
      // for the requested karat used to poison the whole board path
      // even when another karat was validly published.
      const published = Object.keys(board.grams).map(Number)
        .filter((k) => k > 0 && posNum(board.grams[String(k)]));
      if (published.length) {
        const fromK = published.includes(karat) ? karat : Math.max(...published);
        let perGram = board.grams[String(fromK)];
        if (board.quotedUnit === "tola") perGram = perGram / 11.6638;
        const value = (perGram / rates[board.cur]) * rates[cur] * (karat / fromK);
        if (Number.isFinite(value) && value > 0) {
          return { ...base, title, karat, basis: "board", derived: fromK !== karat,
            asOf: typeof board.date === "string" && board.date ? { date: board.date.slice(0, 32) } : null,
            value, valueText: `${fmtNum(value)} ${cur}`,
            note: [t.board, fromK !== karat ? t.derived(karat, fromK) : null, board.src ? t.source(board.src) : null, board.date ? t.asOf(board.date) : null]
              .filter(Boolean).join(" · ") };
        }
      }
    }
    const spot = posNum(deps.item?.price);
    if (spot == null || !posNum(rates[cur])) return { status: 503, error: "price temporarily unavailable" };
    const converted = (spot / OZ_G) * rates[cur] * (karat / 24);
    // Same finite/positive guard the board, local-fuel and spot paths
    // apply: a non-finite/non-positive spot price (or rate) must 503,
    // never render "NaN EGP" / "∞ EGP" / a negative price.
    if (!Number.isFinite(converted) || converted <= 0) return { status: 503, error: "price temporarily unavailable" };
    const f = deps.localFactors?.[cc]?.goldGram;
    const factor = typeof f === "number" ? f : f?.factor;
    if (Number.isFinite(factor) && factor > 0 && factor !== 1) {
      const value = converted * factor;
      // A huge finite factor overflows to Infinity ("∞ EGP"): the one
      // path that lacked the finite/positive guard. An unusable factor
      // falls back to the honestly-labelled converted price.
      if (Number.isFinite(value) && value > 0) {
        return { ...base, title, karat, basis: "factor-estimate", value,
            asOf: typeof f?.date === "string" && f.date ? { date: f.date.slice(0, 32) } : asOfOf(deps.item?.t),
            changePct: chgOf(deps.item?.changePct),
          valueText: `${fmtNum(value)} ${cur}`,
          note: [t.estimate, typeof f?.date === "string" && f.date ? t.asOf(f.date.slice(0, 32)) : null].filter(Boolean).join(" · ") };
      }
    }
    return { ...base, title, karat, basis: "converted", value: converted,
      valueText: `${fmtNum(converted)} ${cur}`, note: t.converted,
      asOf: asOfOf(deps.item?.t),
      changePct: chgOf(deps.item?.changePct) };
  }

  if (variant === "fuel") {
    const title = `${t.fuel} · ${cc}`;
    const row = deps.costsFuel?.[cc];
    if (row && posNum(row.petrol95) && posNum(rates[row.cur]) && posNum(rates[cur])) {
      const value = (row.petrol95 / rates[row.cur]) * rates[cur]; // per litre
      if (Number.isFinite(value) && value > 0) {
        return { ...base, title, basis: "local-fuel", value,
          asOf: typeof row.date === "string" && row.date ? { date: row.date.slice(0, 32) } : null,
          valueText: `${fmtNum(value)} ${cur}`,
          note: [t.localPrice, row.src ? t.source(row.src) : null, row.date ? t.asOf(row.date) : null]
            .filter(Boolean).join(" · ") };
      }
    }
    const spot = posNum(deps.item?.price); // USD per gallon (catalog fuel unit)
    if (spot == null || !posNum(rates[cur])) return { status: 503, error: "price temporarily unavailable" };
    const value = (spot / 3.785411784) * rates[cur]; // per litre, converted
    if (!Number.isFinite(value) || value <= 0) return { status: 503, error: "price temporarily unavailable" };
    return { ...base, title, basis: "benchmark", value,
      valueText: `${fmtNum(value)} ${cur}`, note: t.benchmark,
      asOf: asOfOf(deps.item?.t),
      changePct: chgOf(deps.item?.changePct) };
  }

  // spot: global price in the country's currency, default catalog unit.
  const spot = posNum(deps.item?.price);
  if (spot == null) return { status: 503, error: "price temporarily unavailable" };
  let value;
  if (asset.nativeCur) {
    if (!posNum(rates[asset.nativeCur]) || !posNum(rates[cur])) return { status: 503, error: "price temporarily unavailable" };
    value = (spot / rates[asset.nativeCur]) * rates[cur];
  } else {
    if (!posNum(rates[cur])) return { status: 503, error: "price temporarily unavailable" };
    const f = posNum(asset.units?.[0]?.f ?? 1);
    if (f == null) return { status: 503, error: "price temporarily unavailable" };
    value = spot * f * rates[cur];
  }
  if (!Number.isFinite(value) || value <= 0) return { status: 503, error: "price temporarily unavailable" };
  const unitKey = asset.units?.[0]?.key;
  const bench = asset.pricing === "benchmark" || asset.pricing === "administered";
  return { ...base, title: `${asset.name}${unitKey && unitKey !== "coin" && unitKey !== "share" ? ` · per ${unitKey}` : ""} · ${cc}`,
    basis: bench ? "benchmark" : "converted", value,
    valueText: `${fmtNum(value)} ${cur}`,
    note: bench ? t.benchmark : t.converted,
    asOf: asOfOf(deps.item?.t),
    changePct: chgOf(deps.item?.changePct) };
}

// ---------- render (same dark box as the legacy card) ----------
export function renderBadgeHtml(p) {
  const dir = p.lang === "ar" ? ' dir="rtl"' : "";
  const t = L[p.lang] || L.en;
  const asOf = p.asOf?.iso
    ? `<div class="sub"><time datetime="${esc(p.asOf.iso)}">${esc(t.asOfTime(p.asOf.text))}</time></div>` : "";
  const chg = chgOf(p.changePct) != null
    ? ` <small class="${p.changePct >= 0 ? "up" : "dn"}">${p.changePct >= 0 ? "▲" : "▼"} ${Math.abs(p.changePct).toFixed(2)}%</small>` : "";
  return `<!doctype html><html lang="${p.lang}"${dir}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0f1420;color:#eef2f7} .w{padding:12px 14px} .k{font-size:12px;opacity:.75;letter-spacing:.04em;text-transform:uppercase} .p{font-size:28px;font-weight:700;margin:2px 0} .p small{font-size:13px;font-weight:500;opacity:.7} .up{color:#3fb97f}.dn{color:#e5604f} .sub{font-size:12px;opacity:.8} a{color:#8ab4ff;text-decoration:none;font-size:11px}</style></head><body><div class="w"><div class="k">${esc(p.title)}</div><div class="p">${esc(p.valueText)}${chg}</div><div class="sub">${esc(p.note)}</div>${asOf}<a href="${esc(p.href)}" target="_blank" rel="noopener">${esc(p.powered)}</a></div></body></html>`;
}
export function renderBadgeSvg(p) {
  const dir = p.lang === "ar" ? ' direction="rtl"' : "";
  const note = p.asOf?.iso ? `${p.note} · ${(L[p.lang] || L.en).asOfTime(p.asOf.text)}` : p.note;
  const anchor = p.lang === "ar" ? "end" : "start";
  const x = p.lang === "ar" ? BADGE_W - 14 : 14;
  const chg = chgOf(p.changePct) != null
    ? `<tspan fill="${p.changePct >= 0 ? "#3fb97f" : "#e5604f"}" font-size="13"> ${p.changePct >= 0 ? "▲" : "▼"} ${Math.abs(p.changePct).toFixed(2)}%</tspan>` : "";
  // Attribution text is inside the image itself; the snippet wraps the
  // <img> in the visible backlink anchor (buildSnippet).
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE_W}" height="${BADGE_H}" viewBox="0 0 ${BADGE_W} ${BADGE_H}" role="img" aria-label="${esc(p.title)}: ${esc(p.valueText)}"><rect width="${BADGE_W}" height="${BADGE_H}" rx="12" fill="#0f1420"/><g font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" fill="#eef2f7"${dir} text-anchor="${anchor}"><text x="${x}" y="30" font-size="12" opacity=".75">${esc(p.title)}</text><text x="${x}" y="66" font-size="28" font-weight="700">${esc(p.valueText)}${chg}</text><text x="${x}" y="88" font-size="12" opacity=".8">${esc(note)}</text><text x="${x}" y="106" font-size="11" fill="#8ab4ff">${esc(p.powered)}</text></g></svg>`;
}

// ---------- snippet generation ----------
// Mirrored by the widget-page generator (web/src/pages/[lang]/widget.astro);
// keep the two in sync — embed-badge.test.mjs pins these exact strings.
export function badgeQuery({ variant, cc, lang, karat }) {
  const q = new URLSearchParams({ variant, cc: String(cc).toUpperCase(), lang: badgeLang(lang) });
  if (variant === "gold-gram") q.set("karat", String([24, 22, 21, 18].includes(Number(karat)) ? Number(karat) : 24));
  return q.toString();
}
export function buildSnippet({ method, sym, variant, cc, lang, karat, href, title, attribution = true, base = "https://radarprice.org" }) {
  const q = badgeQuery({ variant, cc, lang, karat });
  const label = title || `${sym} price`;
  // Optional external attribution (authority assets 2026-12-24): default
  // on, attribution:false removes every external link from the snippet
  // (the in-card "Prices by Radar Price" line stays — it is part of the
  // badge itself and is disclosed as such on the builder page). No href
  // means no link can be built, so the snippet is link-free either way.
  const link = attribution && href
    ? `\n<p style="font:12px system-ui,sans-serif;margin:4px 0"><a href="${esc(href)}">${esc(L[badgeLang(lang)].powered)}</a></p>`
    : "";
  if (method === "img") {
    const img = `<img src="${esc(base)}/embed/badge.svg?sym=${encodeURIComponent(sym)}&${q}" width="${BADGE_W}" height="${BADGE_H}" alt="${esc(label)} — Radar Price" loading="lazy" style="border:0;border-radius:12px">`;
    return attribution && href
      ? `<a href="${esc(href)}" target="_blank" rel="noopener">${img}</a>`
      : img;
  }
  if (method === "script") {
    const karatAttr = variant === "gold-gram" ? ` data-karat="${[24, 22, 21, 18].includes(Number(karat)) ? Number(karat) : 24}"` : "";
    return `<div data-gp-widget="${esc(sym)}" data-variant="${esc(variant)}" data-cc="${esc(String(cc).toUpperCase())}" data-lang="${badgeLang(lang)}"${karatAttr}></div>\n<script async src="${esc(base)}/widget.js"></script>${link}`;
  }
  return `<iframe src="${esc(base)}/embed/${encodeURIComponent(sym)}?${q}" width="${BADGE_W}" height="${BADGE_H}" style="border:0;border-radius:12px" loading="lazy" title="${esc(label)}"></iframe>${link}`;
}

// ---------- routes ----------
// mountEmbedBadges registers ONLY the new surfaces. The variant branch
// of the legacy /embed/:symbol route stays in server.js, which calls
// handleBadge() when variant params are present AND the flag is on;
// flag off (or no variant) never reaches this module, so the legacy
// card is untouched.
export function mountEmbedBadges({ app, limited, clientIp, getOverview, getRates, bySym, loadConfig, site, localData, renderCacheMax }) {
  // localData is injectable so route tests stay hermetic: without it the
  // test read the real web/src/data board/fuel rows and its converted-
  // price assertion broke the day an Egypt board row landed (the header
  // of embed-badge.test.mjs promises fixtures only). Production passes
  // nothing and reads the real files, unchanged.
  const data = localData ?? loadLocalData();
  // renderCacheMax is a test/ops override; anything but a positive
  // integer falls back to the default cap (the export + override were
  // dropped when the plain Map became BoundedLruCache, leaving
  // embed-badge-render-cache-bounded.test.mjs un-runnable).
  const capEntries = Number.isInteger(renderCacheMax) && renderCacheMax >= 1
    ? renderCacheMax : BADGE_RENDER_CACHE_MAX;
  const renders = new BoundedLruCache({ maxEntries: capEntries, maxBytes: 4 * 1024 * 1024, sizeOf: (e) => Buffer.byteLength(e?.body ?? "") }); // key -> { t, body, etag, type } — 60s, byte-bounded (was a plain Map: no eviction, ever)
  const CACHE = "public, max-age=300, s-maxage=300, stale-while-revalidate=600";

  async function payloadFor(req) {
    const overview = await getOverview().catch(() => null);
    return buildBadgePayload(req, {
      asset: bySym[req.sym], item: overview?.items?.[req.sym] ?? null,
      rates: getRates()?.rates || {}, site,
      costsFuel: data.costsFuel, goldPremium: data.goldPremium, localFactors: data.localFactors,
    });
  }
  // Shared responder: render cache first (cached responses never burn
  // rate-limit budget, card.js v3 rule), then limited() reuse, then
  // ETag/304. Returns true when it answered.
  async function respond(req, res, kind) {
    // The key carries only dimensions that change the body, in their
    // effective form. It used to carry the raw karat/cc/sym strings:
    // buildBadgePayload normalises any unknown karat to 24, so spraying
    // unique junk karat values minted a fresh cache entry (and a fresh
    // render) for the identical badge every time — unbounded entries
    // from one query parameter. Normalised, that spray is one entry.
    const karat = req.variant === "gold-gram"
      ? String([24, 22, 21, 18].includes(Number(req.karat)) ? Number(req.karat) : 24)
      : "";
    const key = `${kind}:${String(req.sym || "").toUpperCase()}:${req.variant}:${String(req.cc || "").toUpperCase()}:${badgeLang(req.lang)}:${karat}`;
    const hit = renders.get(key);
    const send = (entry) => {
      res.set({ "Content-Type": entry.type, "Cache-Control": CACHE, ETag: entry.etag });
      const inm = req.headers?.["if-none-match"];
      if (inm && (inm.trim() === "*" || inm.split(",").map((s) => s.trim().replace(/^W\//, "")).includes(entry.etag)))
        return res.status(304).end();
      return res.send(entry.body);
    };
    if (hit && Date.now() - hit.t < 60 * 1000) { send(hit); return true; }
    if (limited(clientIp(req), "embed-badge", 2000, 3600 * 1000)) {
      res.status(429).type("text").send("Too many requests."); return true;
    }
    const p = await payloadFor(req);
    if (p.error) {
      res.status(p.status).type("html")
        .send(`<!doctype html><title>${p.status}</title><p>${esc(p.error)}.</p>`);
      return true;
    }
    const body = kind === "svg" ? renderBadgeSvg(p) : renderBadgeHtml(p);
    const entry = { t: Date.now(), body,
      etag: '"' + crypto.createHash("sha1").update(body).digest("hex") + '"',
      type: kind === "svg" ? "image/svg+xml; charset=utf-8" : "text/html; charset=utf-8" };
    renders.set(key, entry);
    send(entry);
    return true;
  }

  // Public flag view for the widget-page generator (partners pattern:
  // only what may render). Cached briefly at the edge like /api/partners.
  app.get("/api/embed-badges", async (req, res) => {
    const cfg = effectiveBadgeConfig(await loadConfig().catch(() => null));
    res.set("Cache-Control", "public, max-age=300");
    res.json({ enabled: cfg.enabled, variants: cfg.variants });
  });

  // Image badge. Registered before server.js's /embed/:symbol? No —
  // Express matches in registration order and mountEmbedBadges is
  // called before that route is defined in server.js, so the literal
  // badge.svg segment wins over :symbol. While the flag is off this
  // 404s exactly like an unknown symbol.
  app.get("/embed/badge.svg", async (req, res) => {
    const cfg = effectiveBadgeConfig(await loadConfig().catch(() => null));
    const variant = String(req.query.variant || "");
    if (!badgeEnabled(cfg, variant))
      return res.status(404).type("html").send("<!doctype html><title>Not found</title><p>Unknown symbol.</p>");
    return respond({ headers: req.headers, ip: req.ip, sym: String(req.query.sym || "").toUpperCase(), variant,
      cc: req.query.cc, lang: req.query.lang, karat: req.query.karat }, res, "svg");
  });

  return {
    // Called by server.js's /embed/:symbol when ?variant= is present.
    // Returns false (legacy card renders) while the flag is off.
    async handleBadge(req, res, sym) {
      const variant = String(req.query.variant || "");
      if (!variant) return false;
      const cfg = effectiveBadgeConfig(await loadConfig().catch(() => null));
      if (!badgeEnabled(cfg, variant)) return false;
      await respond({ headers: req.headers, ip: req.ip, sym, variant, cc: req.query.cc, lang: req.query.lang, karat: req.query.karat }, res, "html");
      return true;
    },
  };
}
