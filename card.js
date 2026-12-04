// card.js — dynamic share cards: GET /api/card/:cc/:slug.png renders a
// 1200x630 PNG (og:image / twitter:image) for one asset in one country, from
// the same live data the site serves: the overview snapshot for the price and
// 24h change, and the stored daily candles (price_daily via dailyHistory,
// cache history as fallback) for the 7-day sparkline. Missing price, missing
// FX rate or unknown country/asset -> 404; nothing is ever fabricated.
// Rendering: satori (element tree -> SVG) + @resvg/resvg-js (SVG -> PNG),
// with subset Noto Sans embedded in card-fonts.js so the render is
// identical on any host (no system-font dependency).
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

export async function renderCardPng({ assetName, countryName, unitKey, value, curLabel, changePct, spark, dateText }) {
  const up = changePct != null && changePct >= 0;
  const chgColor = changePct == null ? LIME : up ? UP : DN;
  const badge = changePct == null ? null : div(
    { display: "flex", alignItems: "center", backgroundColor: up ? "#34c98a26" : "#ff7a8526", borderRadius: 999, padding: "10px 22px", marginLeft: 28 },
    [
      { type: "svg", props: { width: 20, height: 18, viewBox: "0 0 20 18", children: [{ type: "polygon", props: { points: up ? "10,1 19,17 1,17" : "10,17 19,1 1,1", fill: chgColor } }] } },
      txt({ fontSize: 30, fontWeight: 700, color: chgColor, marginLeft: 10 }, `${up ? "+" : "-"}${Math.abs(changePct).toFixed(2)}%`),
      txt({ fontSize: 22, color: MUT, marginLeft: 10 }, "24h"),
    ],
  );
  const tree = div(
    // NB: satori treats the root width/height as the CONTENT box and adds
    // padding on top — so the root is sized 1200x630 minus the padding.
    { width: 1088, height: 550, display: "flex", flexDirection: "column", backgroundColor: INK, padding: "44px 56px 36px", fontFamily: "Noto Sans", color: PAPER },
    [
      div({ display: "flex", justifyContent: "space-between", alignItems: "center" }, [
        div({ display: "flex", alignItems: "center" }, [
          div({ width: 18, height: 18, borderRadius: 5, backgroundColor: LIME, marginRight: 14 }, ""),
          txt({ fontSize: 34, fontWeight: 700, color: PAPER }, "Radar Price"),
        ]),
        txt({ fontSize: 27, color: MUT }, countryName),
      ]),
      div({ height: 6, backgroundColor: LIME, borderRadius: 3, marginTop: 22, opacity: 0.9 }, ""),
      txt({ fontSize: 46, fontWeight: 700, color: "#ffffff", marginTop: 30 }, assetName),
      txt({ fontSize: 26, color: MUT, marginTop: 4 }, unitKey === "point" ? "index points" : `per ${UNIT_EN[unitKey] || unitKey}${curLabel ? ` · ${curLabel}` : ""}`),
      div({ display: "flex", alignItems: "center", marginTop: 12 }, [
        txt({ fontSize: 92, fontWeight: 700, color: "#ffffff" }, fmtNum(value)),
        curLabel ? txt({ fontSize: 40, fontWeight: 700, color: GOLD, marginLeft: 18 }, curLabel) : null,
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
  const svg = await satori(tree, { width: 1200, height: 630, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 }, font: { loadSystemFonts: false } }).render().asPng();
}

export function mountCard({ app, limited, clientIp, getOverview, getRates, dailyHistory, getCacheHistory }) {
  const renders = new Map(); // "CC/slug" -> { t, buf } — 5-minute render cache
  app.get("/api/card/:cc/:file", async (req, res) => {
    if (limited(clientIp(req), "card", 600, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    const cc = String(req.params.cc || "").toUpperCase();
    const file = String(req.params.file || "");
    const slug = file.endsWith(".png") ? file.slice(0, -4) : "";
    const asset = BY_SLUG[slug];
    const cur = CC_CUR[cc];
    if (!asset || !cur) return res.status(404).json({ error: "not found" });
    const key = `${cc}/${slug}`;
    const hit = renders.get(key);
    if (hit && Date.now() - hit.t < 300 * 1000) {
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300" });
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
      const countryName = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc) || cc; } catch { return cc; } })();
      const dateText = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(item.t || Date.now()));
      const buf = await renderCardPng({ assetName: asset.name, countryName, unitKey, value, curLabel, changePct, spark: spark.length >= 2 ? spark : null, dateText });
      renders.set(key, { t: Date.now(), buf });
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300" });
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
// only, English labels (the subset fonts are Latin-only, like the og cards),
// 404 while gold is unpriced; nothing is ever fabricated.
function chgBadge(changePct, big) {
  if (changePct == null) return null;
  const up = changePct >= 0;
  const color = up ? UP : DN;
  return div(
    { display: "flex", alignItems: "center", backgroundColor: up ? "#34c98a26" : "#ff7a8526", borderRadius: 999, padding: big ? "8px 18px" : "5px 12px", marginLeft: big ? 24 : 16 },
    [
      { type: "svg", props: { width: big ? 18 : 14, height: big ? 16 : 13, viewBox: "0 0 20 18", children: [{ type: "polygon", props: { points: up ? "10,1 19,17 1,17" : "10,17 19,1 1,1", fill: color } }] } },
      txt({ fontSize: big ? 28 : 22, fontWeight: 700, color, marginLeft: 8 }, `${up ? "+" : "-"}${Math.abs(changePct).toFixed(2)}%`),
    ],
  );
}

export async function renderBriefCardPng({ gold, silver, eg, sa, movers, dateText }) {
  const gramRow = (label, row) => row ? div({ marginTop: 20 }, [
    txt({ fontSize: 25, color: MUT }, label),
    txt({ fontSize: 36, fontWeight: 700, color: "#ffffff", marginTop: 4 }, `24K ${fmtNum(row.v24)} · 21K ${fmtNum(row.v21)} ${row.cur}`),
  ]) : null;
  const tree = div(
    // Root width/height are the CONTENT box (see renderCardPng): 1080 minus padding.
    { width: 968, height: 992, display: "flex", flexDirection: "column", backgroundColor: INK, padding: "48px 56px 40px", fontFamily: "Noto Sans", color: PAPER },
    [
      div({ display: "flex", justifyContent: "space-between", alignItems: "center" }, [
        div({ display: "flex", alignItems: "center" }, [
          div({ width: 18, height: 18, borderRadius: 5, backgroundColor: LIME, marginRight: 14 }, ""),
          txt({ fontSize: 34, fontWeight: 700, color: PAPER }, "Radar Price"),
        ]),
        txt({ fontSize: 25, color: MUT }, dateText),
      ]),
      div({ height: 6, backgroundColor: LIME, borderRadius: 3, marginTop: 22, opacity: 0.9 }, ""),
      txt({ fontSize: 27, color: MUT, marginTop: 24 }, "Daily market brief"),
      txt({ fontSize: 30, fontWeight: 700, color: GOLD, marginTop: 20 }, "Gold — per ounce (USD)"),
      div({ display: "flex", alignItems: "center", marginTop: 6 }, [
        txt({ fontSize: 80, fontWeight: 700, color: "#ffffff" }, fmtNum(gold.price)),
        chgBadge(gold.changePct, true),
      ].filter(Boolean)),
      silver ? div({ marginTop: 24 }, [
        txt({ fontSize: 26, fontWeight: 700, color: MUT }, "Silver — per ounce (USD)"),
        div({ display: "flex", alignItems: "center", marginTop: 4 }, [
          txt({ fontSize: 52, fontWeight: 700, color: "#ffffff" }, fmtNum(silver.price)),
          chgBadge(silver.changePct, false),
        ].filter(Boolean)),
      ]) : null,
      div({ height: 2, backgroundColor: "#ffffff22", marginTop: 28 }, ""),
      gramRow("Egypt — EGP / gram", eg),
      gramRow("Saudi Arabia — SAR / gram", sa),
      movers && movers.length ? div({ marginTop: 28 }, [
        txt({ fontSize: 25, color: MUT }, "Top movers today"),
        ...movers.map((m) => div({ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }, [
          txt({ fontSize: 32, fontWeight: 700, color: PAPER }, m.name),
          chgBadge(m.changePct, false),
        ])),
      ]) : null,
      div({ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }, [
        div({}, [
          txt({ fontSize: 32, fontWeight: 700, color: LIME }, "radarprice.org"),
          txt({ fontSize: 23, color: MUT, marginTop: 6 }, "Live prices · 164 assets · 219 countries"),
        ]),
        qrDataUri ? div({ backgroundColor: "#ffffff", borderRadius: 14, padding: 10, display: "flex" }, [
          { type: "img", props: { src: qrDataUri, width: 108, height: 108 } },
        ]) : null,
      ].filter(Boolean)),
    ].filter(Boolean),
  );
  const svg = await satori(tree, { width: 1080, height: 1080, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1080 }, font: { loadSystemFonts: false } }).render().asPng();
}

// Registered from server.js BEFORE mountCard: this literal route must win
// over /api/card/:cc/:file (which would read "brief" as a country code).
export function mountBriefCard({ app, limited, clientIp, getOverview, getRates }) {
  let hit = null; // { t, buf } — single card, 5-minute render cache
  app.get("/api/card/brief/today.png", async (req, res) => {
    if (limited(clientIp(req), "card", 600, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    if (hit && Date.now() - hit.t < 300 * 1000) {
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300" });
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
      const movers = Object.entries(items)
        .filter(([, v]) => v && v.price != null && v.changePct != null)
        .sort((a, b) => Math.abs(b[1].changePct) - Math.abs(a[1].changePct))
        .slice(0, 3)
        .map(([sym, v]) => ({ name: BY_SYM[sym]?.name || sym, changePct: v.changePct }));
      const dateText = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date(g.t || Date.now()));
      const buf = await renderBriefCardPng({
        gold: { price: g.price, changePct: g.changePct ?? null },
        silver: s && s.price != null ? { price: s.price, changePct: s.changePct ?? null } : null,
        eg: gramRow("EGP"), sa: gramRow("SAR"), movers, dateText,
      });
      hit = { t: Date.now(), buf };
      res.set({ "Content-Type": "image/png", "Cache-Control": "public, max-age=300" });
      res.send(buf);
    } catch (e) {
      console.error("brief card render failed", e.message || e);
      res.status(500).json({ error: "card failed" });
    }
  });
}
