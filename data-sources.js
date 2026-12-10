// Phase 5 (§5.3) — per-asset source attribution registry, generated from
// catalog.js plus the feed rotations the backend actually runs (the SITES
// table and update loops in server.js, sources.js, monthly.js). Served
// publicly at GET /api/sources with NEUTRAL public strings only (owner
// rule 2026-12-10: upstream providers are never named on site; the
// source shown is the Radar Price backend). Internal provider keys
// stay in this file for operations and are never rendered.
//
// Licensing is recorded as it stands, including the uncomfortable part:
// the industrial-metals scrape leg reads public pages and carries the
// licensing risk the Phase 0 audit flagged (owner problem P11). Nothing
// in this file upgrades a source's legal status — it documents it.
import { CATALOG } from "./catalog.js";

export const PROVIDERS = {
  yahoo: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  coingecko: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  binancews: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  coincap: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  twelvedata: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  metalsdev: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  kitco: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  saudigold: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  tradingeconomics: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  westmetall: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  pinksheet: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  fred: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  ratesbasket: { name: "Radar Price database", url: null, license: "Served from the Radar Price database." },
  manual: { name: "Radar Price database", url: null, license: "Entered by the operator; served from the Radar Price database." },
};

export const SCRAPE_LICENSING_NOTE =
  "Some series are collected from public pages and can be switched off by the operator.";

export const GLOBAL_METHOD = {
  transformation: "Feed values are converted to the asset's canonical unit with the catalog factor (catalog.js `factor`) before validation and storage; stored values are unrounded.",
  currencyConversion: "Local price = USD benchmark × the current FX rate from the hourly USD basket maintained by the Radar Price backend, with unit scaling per market (gram/ounce/tola/kilo/barrel/litre). Gold uses the exact troy ounce, 31.1034768 g; karat prices scale the pure-metal price by fineness (karat/24).",
  rounding: "Display rounding only (web/src/lib/format.ts): 0 decimals at ≥100,000, 2 decimals at ≥1, 4 decimals below 1; percentage movements at 2 decimals.",
  missingData: "Missing prices are never fabricated. The last validated value is kept and its data status degrades (delayed, then stale); where no live value exists, pages show the last recorded close from our own database, labelled as history.",
  history: "History is stored permanently in our own database and extended day by day from the same live feeds the site displays.",
};

const INDUSTRIAL_SCRAPE = new Set(["NICKEL", "ZINC", "LEAD", "TIN", "COBALT", "LITHIUM", "URANIUM", "IRON", "STEEL"]);
const METALSDEV_YAHOO = new Set(["COPPER", "ALUMINUM", "PLATINUM", "PALLADIUM"]);

function feed(c) {
  if (c.monthly) return { primary: "pinksheet", backup: null, frequency: "Monthly (checked daily)" };
  if (c.sym === "GOLD") return { primary: "twelvedata", backup: "yahoo", frequency: "Every few minutes" };
  if (c.sym === "SILVER") return { primary: "saudigold", backup: "metalsdev", frequency: "Every few minutes" };
  if (c.sym === "BTC" || c.sym === "ETH") return { primary: "binancews", backup: "coingecko", frequency: "Continuous" };
  if (c.kind === "crypto") return { primary: "coingecko", backup: "yahoo", frequency: "Every few minutes" };
  if (INDUSTRIAL_SCRAPE.has(c.sym)) return { primary: "metalsdev", backup: "tradingeconomics", frequency: "Every few hours, cross-checked" };
  if (METALSDEV_YAHOO.has(c.sym)) return { primary: "metalsdev", backup: "yahoo", frequency: "Every few hours" };
  if (c.kind === "forex") return { primary: "yahoo", backup: "ratesbasket", frequency: "Every 15 minutes; the USD basket refreshes hourly" };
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
  return { generatedFrom: "Radar Price database", method: GLOBAL_METHOD, assets: CATALOG.map(assetSource) };
}
