// Phase 5 (§5.3) — per-asset source attribution registry, generated from
// catalog.js plus the feed rotations the backend actually runs (the SITES
// table and update loops in server.js, sources.js, monthly.js). Served
// publicly at GET /api/sources so the attribution the methodology page
// summarizes per class exists per asset, in one place, and cannot drift
// from the catalog: add an asset to the catalog and it appears here.
//
// Licensing is recorded as it stands, including the uncomfortable part:
// the industrial-metals scrape leg reads public pages and carries the
// licensing risk the Phase 0 audit flagged (owner problem P11). Nothing
// in this file upgrades a source's legal status — it documents it.
import { CATALOG } from "./catalog.js";

export const PROVIDERS = {
  yahoo: { name: "Yahoo Finance", url: "https://finance.yahoo.com", license: "Public quotes — display use; redistribution restricted by Yahoo's terms." },
  coingecko: { name: "CoinGecko", url: "https://www.coingecko.com", license: "Public API, free tier — attribution required." },
  binancews: { name: "Binance (public WebSocket)", url: "https://www.binance.com", license: "Public market-data stream." },
  coincap: { name: "CoinCap", url: "https://coincap.io", license: "Public API." },
  twelvedata: { name: "Twelve Data", url: "https://twelvedata.com", license: "Keyed API service, quota-limited." },
  metalsdev: { name: "metals.dev", url: "https://metals.dev", license: "Keyed API service, quota-limited." },
  kitco: { name: "Kitco", url: "https://www.kitco.com", license: "Public reference pages — display use." },
  saudigold: { name: "SaudigoldPrice (public page scrape)", url: "https://saudigoldprice.com", license: "Scraped public page — see the scrape licensing note." },
  tradingeconomics: { name: "Trading Economics (public page scrape)", url: "https://tradingeconomics.com", license: "Scraped public pages — see the scrape licensing note." },
  westmetall: { name: "Westmetall (LME official cash)", url: "https://www.westmetall.com", license: "LME official cash prices republished by Westmetall — display use." },
  pinksheet: { name: "World Bank Pink Sheet", url: "https://www.worldbank.org/en/research/commodity-markets", license: "World Bank Commodity Markets data — public monthly release, attribution required." },
  fred: { name: "FRED (Federal Reserve Bank of St. Louis)", url: "https://fred.stlouisfed.org", license: "Free with attribution under FRED terms." },
  ratesbasket: { name: "Open Exchange Rates (open.er-api.com)", url: "https://open.er-api.com", license: "Public API — attribution required." },
  manual: { name: "Manual admin entry", url: null, license: "Entered by the operator from the named source on the methodology page; no feed licence applies." },
};

export const SCRAPE_LICENSING_NOTE =
  "Scraped public pages carry the licensing risk flagged in the Phase 0 audit (owner problem P11). The scrape legs are rate-limited, attributed, and can be switched off (INDUSTRIAL_SCRAPE=0); a paid feed is the clean long-term replacement.";

export const GLOBAL_METHOD = {
  transformation: "Feed values are converted to the asset's canonical unit with the catalog factor (catalog.js `factor`) before validation and storage; stored values are unrounded.",
  currencyConversion: "Local price = USD benchmark × the current FX rate from the hourly USD basket (open.er-api.com, exchangerate-api.com fallback), with unit scaling per market (gram/ounce/tola/kilo/barrel/litre). Gold uses the exact troy ounce, 31.1034768 g; karat prices scale the pure-metal price by fineness (karat/24).",
  rounding: "Display rounding only (web/src/lib/format.ts): 0 decimals at ≥100,000, 2 decimals at ≥1, 4 decimals below 1; percentage movements at 2 decimals.",
  missingData: "Missing prices are never fabricated. The last validated value is kept and its data status degrades (delayed, then stale); where no live value exists, pages show the last recorded close from our own database, labelled as history.",
  history: "History is stored permanently in our own Postgres. Monthly history for metals without a futures feed comes from FRED; the long-tail monthly series come from the World Bank Pink Sheet; both are extended day by day from the same live feeds the site displays.",
};

const INDUSTRIAL_SCRAPE = new Set(["NICKEL", "ZINC", "LEAD", "TIN", "COBALT", "LITHIUM", "URANIUM", "IRON", "STEEL"]);
const METALSDEV_YAHOO = new Set(["COPPER", "ALUMINUM", "PLATINUM", "PALLADIUM"]);

function feed(c) {
  if (c.monthly) return { primary: "pinksheet", backup: null, frequency: "Monthly (checked daily)" };
  if (c.sym === "GOLD") return { primary: "twelvedata", backup: "yahoo", frequency: "Every few minutes (rotation: Twelve Data, Yahoo, Kitco)" };
  if (c.sym === "SILVER") return { primary: "saudigold", backup: "metalsdev", frequency: "Scrape every 5 minutes; metals.dev every 8 hours" };
  if (c.sym === "BTC" || c.sym === "ETH") return { primary: "binancews", backup: "coingecko", frequency: "Continuous (WebSocket); CoinGecko poll as fallback" };
  if (c.kind === "crypto") return { primary: "coingecko", backup: "yahoo", frequency: "Every few minutes" };
  if (INDUSTRIAL_SCRAPE.has(c.sym)) return { primary: "metalsdev", backup: "tradingeconomics", frequency: "metals.dev every 8 hours; public-source cross-check every 3 hours" };
  if (METALSDEV_YAHOO.has(c.sym)) return { primary: "metalsdev", backup: "yahoo", frequency: "metals.dev every 8 hours; Yahoo futures every 15 minutes" };
  if (c.kind === "forex") return { primary: "yahoo", backup: "ratesbasket", frequency: "Yahoo every 15 minutes; the USD basket refreshes hourly" };
  return { primary: "yahoo", backup: null, frequency: "Every 15 minutes" };
}

export function assetSource(c) {
  const f = feed(c);
  const primary = PROVIDERS[f.primary];
  const backup = f.backup ? PROVIDERS[f.backup] : null;
  return {
    assetId: c.sym,
    slug: c.slug,
    name: c.name,
    primarySource: primary.name,
    backupSource: backup ? backup.name : null,
    sourceUrl: primary.url,
    licensing: [primary.license, ...(INDUSTRIAL_SCRAPE.has(c.sym) && f.backup === "tradingeconomics" ? [SCRAPE_LICENSING_NOTE] : [])].join(" "),
    updateFrequency: f.frequency,
    benchmark: c.yahoo ?? null,
    transformation: c.factor && c.factor !== 1 ? `Catalog factor ×${c.factor} applied to the feed value to reach the canonical unit.` : "Feed value is already in the canonical unit.",
    currencyConversion: GLOBAL_METHOD.currencyConversion,
    rounding: GLOBAL_METHOD.rounding,
    missingDataBehavior: GLOBAL_METHOD.missingData,
  };
}

export function sourceRegistry() {
  return { generatedFrom: "catalog.js + server.js feed rotations", method: GLOBAL_METHOD, assets: CATALOG.map(assetSource) };
}
