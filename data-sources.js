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

export const PROVIDERS = Object.freeze({
  yahoo: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  coingecko: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  binancews: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  coincap: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  twelvedata: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  metalsdev: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  kitco: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  saudigold: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  tradingeconomics: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  westmetall: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  pinksheet: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  fred: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  ratesbasket: { name: "Radar Price", url: null, license: "Served by the Radar Price backend." },
  manual: { name: "Radar Price", url: null, license: "Entered by the operator; served by the Radar Price backend." },
});
for (const v of Object.values(PROVIDERS)) Object.freeze(v);

export const SCRAPE_LICENSING_NOTE =
  "Some series are collected from public pages and can be switched off by the operator.";

export const GLOBAL_METHOD = Object.freeze({
  transformation: "Feed values are converted to the asset's canonical unit with the catalog factor (catalog.js `factor`) before validation and storage; stored values are unrounded.",
  currencyConversion: "Local price = USD benchmark × the current FX rate from the USD reference-rate basket maintained by the Radar Price backend, with unit scaling per market (gram/ounce/tola/kilo/barrel/litre). Gold uses the exact troy ounce, 31.1034768 g; karat prices scale the pure-metal price by fineness (karat/24).",
  rounding: "Display rounding only (web/src/lib/format.ts): 0 decimals at ≥100,000, 2 decimals at ≥1, 4 decimals below 1; percentage movements at 2 decimals.",
  missingData: "Missing prices are never fabricated. The last validated value is kept and its data status degrades (delayed, then stale); where no live value exists, pages show the last recorded close from our own database, labelled as history.",
  history: "History is stored permanently in our own database and extended day by day from the same live feeds the site displays.",
});

const INDUSTRIAL_SCRAPE = new Set(["NICKEL", "ZINC", "LEAD", "TIN", "COBALT", "LITHIUM", "URANIUM", "IRON", "STEEL"]);
const METALSDEV_YAHOO = new Set(["COPPER", "ALUMINUM", "PLATINUM", "PALLADIUM"]);

function feed(c) {
  if (c.monthly === true) return { primary: "pinksheet", backup: null, frequency: "Monthly series; may be delayed at times" };
  if (c.sym === "GOLD") return { primary: "twelvedata", backup: "yahoo", frequency: "Checked every 30 seconds; may be delayed at times" };
  if (c.sym === "SILVER") return { primary: "saudigold", backup: "metalsdev", frequency: "Checked every 30 seconds; may be delayed at times" };
  if (c.sym === "BTC" || c.sym === "ETH") return { primary: "binancews", backup: "coingecko", frequency: "Updated every 15 seconds" };
  if (c.kind === "crypto") return { primary: "coingecko", backup: "yahoo", frequency: "Checked every 30 seconds; may be delayed at times" };
  if (INDUSTRIAL_SCRAPE.has(c.sym)) return { primary: "metalsdev", backup: "tradingeconomics", frequency: "May be delayed at times" };
  if (METALSDEV_YAHOO.has(c.sym)) return { primary: "metalsdev", backup: "yahoo", frequency: "May be delayed at times" };
  if (c.kind === "forex") return { primary: "yahoo", backup: "ratesbasket", frequency: "May be delayed at times" };
  if (["precious", "energy", "stock", "index"].includes(c.kind)) return { primary: "yahoo", backup: null, frequency: "Checked every 30 seconds; may be delayed at times" };
  return { primary: "yahoo", backup: null, frequency: "May be delayed at times" };
}

const strOrNull = (v) => (typeof v === "string" && v ? v : null);

export function assetSource(c) {
  if (!c || typeof c !== "object" || Array.isArray(c) || !strOrNull(c.sym)) return null;
  const f = feed(c);
  const primary = PROVIDERS[f.primary];
  const backup = f.backup ? PROVIDERS[f.backup] : null;
  return {
    assetId: strOrNull(c.sym),
    slug: strOrNull(c.slug),
    name: strOrNull(c.name),
    primarySource: primary.name,
    backupSource: backup ? backup.name : null,
    sourceUrl: primary.url,
    licensing: [primary.license, ...(INDUSTRIAL_SCRAPE.has(c.sym) && f.backup === "tradingeconomics" ? [SCRAPE_LICENSING_NOTE] : [])].join(" "),
    updateFrequency: f.frequency,
    benchmark: null, // upstream benchmark symbology is never exposed (owner rule); field kept for API compatibility
    transformation: typeof c.factor === "number" && Number.isFinite(c.factor) && c.factor > 0 && c.factor !== 1 ? `Catalog factor ×${c.factor} applied to the feed value to reach the canonical unit.` : "Feed value is already in the canonical unit.",
    currencyConversion: GLOBAL_METHOD.currencyConversion,
    rounding: GLOBAL_METHOD.rounding,
    missingDataBehavior: GLOBAL_METHOD.missingData,
  };
}

export function sourceRegistry() {
  return { generatedFrom: "Radar Price backend", method: { ...GLOBAL_METHOD }, assets: CATALOG.map(assetSource) };
}
