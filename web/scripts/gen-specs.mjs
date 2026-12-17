// Generate src/data/specs.ts — the market & contract specification table
// behind the asset-page spec block (Phase 4, §4.3 item 10 + the Phase 2 F14
// carry and the Phase 3 §3.4 market-hours carry).
//
// Sources, by construction:
// - `venue` display strings are projected from the keyword records'
//   `venues[]` (src/data/kw2/records/*.json — facts mined from exchange /
//   authority sources in the keyword programme), shortened mechanically:
//   feed annotations and parentheticals are stripped, at most 3 venues kept.
// - `size` (contract size) is a hand-seeded override table below. An entry
//   exists ONLY where the asset's own record states the figure (provenance
//   noted per line). No size is ever inferred from another asset or venue.
// - `hours` is the venue class's published regular session (exchange
//   sources, S8 class), assigned by token match on the record's raw venue
//   text with hand overrides where the match misfires. Sessions are stated
//   without holiday calendars — the block is indicative market information,
//   the same framing the site uses for its prices.
//
// Usage: node scripts/gen-specs.mjs   (run from web/)
import fs from "node:fs";
import path from "node:path";

const recDir = "src/data/kw2/records";
const ANN = /(feed|yahoo|code|nativecur|f13|f14|s2|symbol|naming|context|spread|reference|front-month|front month|ticker|history)/i;

function stripParens(s) {
  let out = "", depth = 0;
  for (const ch of s) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}
function shorten(v) {
  let s = v.split(" — ")[0];
  s = stripParens(s);
  s = s.split(" - ")[0];
  return s.replace(/\s+/g, " ").replace(/\s·\s$/, "").trim(" ,·");
}

const HOUR_TOKENS = [
  ["lme", /\bLME\b/], ["cme", /COMEX|NYMEX|\bCME\b|CBOT/], ["ice", /\bICE\b/],
  ["mcx", /\bMCX\b/], ["shfe", /SHFE/], ["tadawul", /Tadawul|Saudi Exchange/],
  ["euronext", /Euronext/], ["jpx", /JPX|Tokyo Stock|Japan Exchange/],
  ["hkex", /HKEX|Hong Kong/], ["krx", /KRX|Korea Exchange/],
  ["india-eq", /\bNSE\b|\bBSE\b|National Stock Exchange of India|Bombay Stock Exchange/],
  ["b3", /\bB3\b|Bovespa/], ["asx", /Australian Securities Exchange|\bASX\b/],
  ["tsx", /Toronto Stock Exchange|\bTSX\b/], ["egx", /EGX|Egyptian Exchange/],
  ["bist", /BIST|Borsa Istanbul/], ["us-eq", /NASDAQ|NYSE|US market/],
  ["crypto24", /spot crypto|spot markets aggregated/], ["fx24", /interbank spot FX|spot FX/],
];

// Hand overrides where the mechanical projection misfires or the record
// states a fact the projection cannot place. `size` provenance: the asset's
// own keyword record (venues/intents text), mined from exchange sources.
const OVERRIDES = {
  "ftse-100": { hours: "lse" },
  "tsx": { hours: "tsx" },
  "dax": { hours: "eurex" },
  "euro-stoxx-50": { hours: "eurex" },
  "dow-jones": { hours: "us-eq" },
  "nasdaq": { hours: "us-eq" },
  "sp500": { hours: "us-eq" },
  "nestle": { hours: "six" },
  "shanghai": { hours: "sse" },
  "rice": { hours: "cme" },
  "iron-ore": { hours: "" },
  "dap": { hours: "monthly" },
  "phosphate-rock": { hours: "monthly" },
  "potash": { hours: "monthly" },
  "sawnwood": { hours: "monthly" },
  "urea": { hours: "monthly" },
  "plywood": { hours: "monthly" },
  // Contract sizes stated in the assets' own records:
  // nickel extraSizes: per-venue lot sizes beyond the primary (LME) size —
  // MCX 250 kg: MCX contract specification, Nickel September-2025 contracts
  // onwards (circular MCX/TRD/391/2025): "Trading Unit 250 Kgs".
  "nickel": { size: ["6", "ton"], extraSizes: [["MCX", "250", "kilo"]] }, // record venues: "LME (6-tonne contract, USD/t)"
  "zinc": { size: ["25", "ton"] },         // record F14 text: "25-tonne contract"
  "coffee": { size: ["37,500", "lb"] },    // record F14: "ICE arabica 37,500 lb contract verified S2"
  "natural-gas": { size: ["10,000", "mmbtu"] }, // record F14: "NYMEX contract 10,000 MMBtu (S2)"
  "heating-oil": { size: ["42,000", "gallon"] }, // record F14: "ULSD contract facts (42,000 gallons)"
  // lumber deliberately has no size row: its unit label (u_mbf) already reads
  // "1,000 board feet", so a numeric size would duplicate it on the page.
};

const out = {};
const recFiles = fs.readdirSync(recDir).filter((x) => x.endsWith(".json")).sort();
// 0330: an emptied records dir used to regenerate specs.ts with
// SPECS = {} and exit 0, silently stripping every asset-page spec
// block. Refuse the empty projection before anything is written.
if (!recFiles.length) {
  console.error(`gen-specs: no records in ${recDir} — refusing to overwrite specs.ts with an empty SPECS table`);
  process.exit(1);
}
for (const f of recFiles) {
  const r = JSON.parse(fs.readFileSync(path.join(recDir, f), "utf8"));
  // 0330: a record without a slug projected under the key "undefined",
  // and a duplicate slug silently overwrote the earlier record's spec.
  if (typeof r.slug !== "string" || !r.slug) {
    console.error(`gen-specs: record ${f} has no slug — refusing to project it under "undefined"`);
    process.exit(1);
  }
  if (out[r.slug]) {
    console.error(`gen-specs: duplicate slug "${r.slug}" (${f}) — refusing to overwrite the earlier record's spec`);
    process.exit(1);
  }
  const vs = r.venues ?? [];
  let venue = vs.slice(0, 3).map(shorten).filter(Boolean).join(" · ");
  const raw = vs.join(" ");
  let hours = "";
  for (const [k, pat] of HOUR_TOKENS) if (pat.test(raw)) { hours = k; break; }
  if (!venue && (r.kind === "forex" || r.kind === "currency")) { venue = "Interbank spot FX"; hours = "fx24"; }
  if (venue) venue = venue.charAt(0).toUpperCase() + venue.slice(1);
  if (!venue) continue;
  const o = OVERRIDES[r.slug] ?? {};
  out[r.slug] = {
    venue: o.venue ?? venue,
    ...(o.hours !== undefined ? (o.hours ? { hours: o.hours } : {}) : (hours ? { hours } : {})),
    ...(o.size ? { size: o.size } : {}),
    ...(o.extraSizes ? { extraSizes: o.extraSizes } : {}),
  };
}

const body = `// GENERATED by scripts/gen-specs.mjs from src/data/kw2/records/*.json —
// do not edit by hand; change the generator (or its override table) instead.
// Venue strings are the keyword records' mined venue facts, shortened;
// contract sizes exist only where an asset's own record states the figure;
// hours keys map to the venue classes' published regular sessions below.
export interface Spec { venue: string; size?: [string, string]; extraSizes?: [string, string, string][]; hours?: string }
export const VENUE_HOURS: Record<string, string> = {
  lme: "Mon–Fri · 01:00–19:00 London (LMEselect)",
  cme: "Sun–Fri · 18:00–17:00 ET, daily break 17:00–18:00 (CME Globex)",
  ice: "Mon–Fri · 01:00–23:00 London",
  mcx: "Mon–Fri · 09:00–23:30 IST",
  shfe: "Mon–Fri · 09:00–15:00 + night session (Shanghai)",
  tadawul: "Sun–Thu · 10:00–15:00 (Riyadh)",
  "us-eq": "Mon–Fri · 09:30–16:00 ET",
  euronext: "Mon–Fri · 09:00–17:30 CET",
  eurex: "Mon–Fri · 09:00–17:30 CET (Xetra)",
  lse: "Mon–Fri · 08:00–16:30 London",
  six: "Mon–Fri · 09:00–17:30 CET (Zurich)",
  jpx: "Mon–Fri · 09:00–15:00 JST",
  hkex: "Mon–Fri · 09:30–16:00 HKT",
  krx: "Mon–Fri · 09:00–15:30 KST",
  "india-eq": "Mon–Fri · 09:15–15:30 IST",
  b3: "Mon–Fri · 10:00–18:00 (São Paulo)",
  asx: "Mon–Fri · 10:00–16:00 (Sydney)",
  tsx: "Mon–Fri · 09:30–16:00 ET",
  egx: "Sun–Thu · 10:00–14:30 (Cairo)",
  bist: "Mon–Fri · 09:40–18:10 (Istanbul)",
  sse: "Mon–Fri · 09:30–15:00 (Shanghai)",
  crypto24: "24/7",
  fx24: "24 hours, Mon–Fri",
  monthly: "Monthly assessed benchmark",
};
export const SPECS: Record<string, Spec> = ${JSON.stringify(out, null, 1)};
`;
// 0330: records present but none carrying a venue is the same empty
// overwrite as an empty dir — refuse it too.
if (!Object.keys(out).length) {
  console.error(`gen-specs: ${recFiles.length} records but 0 with a venue — refusing to overwrite specs.ts with an empty SPECS table`);
  process.exit(1);
}
fs.writeFileSync("src/data/specs.ts", body);
console.log(`specs.ts: ${Object.keys(out).length} assets, ${Object.values(out).filter((s) => s.size).length} with contract size, ${Object.values(out).filter((s) => s.hours).length} with hours class`);
