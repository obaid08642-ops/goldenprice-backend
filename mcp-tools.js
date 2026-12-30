// Pure helpers for the MCP endpoint (POST /mcp in clients.js) and the
// /v1 price conversions. No I/O, no database, no credentials: every function
// works on data the caller already holds (catalog entries, overview items,
// the FX rates map), so the whole module is unit-testable offline
// (tests/mcp-tools.test.mjs) and the MCP surface stays read-only by
// construction — there is simply no write path in here.

// ---- generic unit conversion (quantities) ----
// Factors to the dimension base (gram / litre / MMBtu). Standard constants;
// price conversions do NOT use this table — they use the catalog's own
// per-asset unit factors below, so a price the API quotes always converts
// exactly the way the website converts it.
export const GLOBAL_UNITS = {
  mass: { gram: 1, kilogram: 1000, tonne: 1_000_000, ounce: 28.349523125, troy_ounce: 31.1034768, pound: 453.59237, tola: 11.6638038, pennyweight: 1.55517384 },
  volume: { litre: 1, millilitre: 0.001, gallon_us: 3.785411784, barrel_oil: 158.987294928, cubic_meter: 1000, cubic_foot: 28.316846592 },
  energy: { mmbtu: 1, btu: 0.000001, therm: 0.1, kwh: 0.003412141633, gigajoule: 0.94781712 },
};
// Own-property lookup only: `u in table` also matches inherited
// Object.prototype members, so "constructor"/"toString" used to pass as
// units and the conversion silently returned NaN (serialised as null)
// instead of the unknown-unit error. Same rule for currency rates and
// argument names below.
const hasOwn = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const unitDimension = (u) => Object.keys(GLOBAL_UNITS).find((d) => hasOwn(GLOBAL_UNITS[d], u)) || null;
const finiteAmount = (amount) => {
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new Error("amount must be a finite number");
  return amount;
};
// A finite amount can still overflow to Infinity in conversion
// (1e308 tonne -> gram); Infinity serialises as null over MCP/JSON,
// silently posing as "no value". Fail loudly instead.
const finiteResult = (v) => {
  if (!Number.isFinite(v)) throw new Error("result out of range");
  return v;
};

/** Convert a quantity between two generic units of one dimension. Throws Error with a stable message on unknown units or a dimension mismatch. */
export function convertQuantity(amount, fromUnit, toUnit) {
  finiteAmount(amount);
  const df = unitDimension(fromUnit), dt = unitDimension(toUnit);
  if (!df) throw new Error(`unknown unit ${fromUnit}`);
  if (!dt) throw new Error(`unknown unit ${toUnit}`);
  if (df !== dt) throw new Error(`cannot convert ${fromUnit} (${df}) to ${toUnit} (${dt})`);
  return finiteResult((amount * GLOBAL_UNITS[df][fromUnit]) / GLOBAL_UNITS[df][toUnit]);
}

// ---- catalog unit factors (prices) ----
// A catalog entry's `units` list maps unit key -> f, where f is how many
// canonical units one of that unit is (catalog.js: price is USD per
// canonical unit — troy ounce for precious, tonne for industrial, ...).
// Price per unit u = canonical price * f(u).
export function catalogUnitFactor(entry, unitKey) {
  const u = (entry?.units || []).find((x) => x.key === unitKey);
  // A zero/negative/non-finite catalog factor is corrupt data, not a
  // unit: f=0 made quantity conversion divide by zero (Infinity) and
  // price conversion quote 0. Treat it as unknown.
  return u && typeof u.f === "number" && Number.isFinite(u.f) && u.f > 0 ? u.f : null;
}
export function priceInUnit(canonicalPrice, entry, unitKey) {
  const f = catalogUnitFactor(entry, unitKey);
  if (f == null || typeof canonicalPrice !== "number" || !Number.isFinite(canonicalPrice)) return null;
  const v = canonicalPrice * f;
  return Number.isFinite(v) ? v : null;
}
/** Quantity conversion using an asset's own catalog units (e.g. GOLD gram <-> tola). Returns null when either unit is not one of the asset's units. */
export function convertCatalogQuantity(entry, amount, fromUnit, toUnit) {
  finiteAmount(amount);
  const ff = catalogUnitFactor(entry, fromUnit), ft = catalogUnitFactor(entry, toUnit);
  if (ff == null || ft == null) return null;
  const v = (amount * ff) / ft;
  return Number.isFinite(v) ? v : null;
}

// ---- currency conversion ----
// rates: { CODE: units per 1 USD } with USD itself = 1 (the /v1/rates map).
export function convertCurrencyAmount(amount, from, to, rates) {
  finiteAmount(amount);
  const rateOf = (code) => {
    if (code === "USD") return 1;
    const r = hasOwn(rates, code) ? rates[code] : null;
    return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : null;
  };
  const rf = rateOf(from), rt = rateOf(to);
  if (!rf) throw new Error(`unknown currency ${from}`);
  if (!rt) throw new Error(`unknown currency ${to}`);
  return { converted: finiteResult((amount / rf) * rt), rate: finiteResult(rt / rf) };
}

// ---- catalogue search ----
/** Ranked substring/exact search over symbol, name, slug, code and kind. Returns at most `limit` entries. */
export function searchCatalog(catalog, query, limit = 25) {
  // NaN/negative/huge limits made slice() drop or dump unpredictably.
  limit = Number.isFinite(limit) ? Math.min(100, Math.max(0, Math.floor(limit))) : 25;
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const c of catalog) {
    const sym = c.sym.toLowerCase(), name = c.name.toLowerCase();
    let s = -1;
    if (sym === q) s = 0;
    else if (sym.startsWith(q)) s = 1;
    else if (name.startsWith(q)) s = 2;
    else if (sym.includes(q) || name.includes(q)) s = 3;
    else if ((c.slug || "").includes(q) || (c.code || "").toLowerCase() === q || c.kind === q) s = 4;
    if (s >= 0) scored.push([s, c]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].sym.localeCompare(b[1].sym)).slice(0, limit).map(([, c]) => c);
}

// ---- compare ----
/** Rows for compare_assets: each symbol's price/change plus its price ratio to the first symbol that has a price. */
export function compareRows(symbols, items) {
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const rows = symbols.map((sym) => {
    const v = hasOwn(items, sym) ? items[sym] : null;
    return { symbol: sym, price: num(v?.price), changePct: num(v?.changePct), unit: v?.unit ?? null, stale: v?.stale ?? null };
  });
  const base = rows.find((r) => r.price != null && r.price > 0)?.price ?? null;
  for (const r of rows) {
    const ratio = base && r.price != null ? r.price / base : null;
    r.ratioToFirst = ratio != null && Number.isFinite(ratio) ? ratio : null;
  }
  return rows;
}

// ---- source + freshness descriptors (from data the overview already carries) ----
/** Where an asset's price comes from, using only catalog facts + the live item's src tag. No invented provenance. */
export function sourceDescriptor(entry, item) {
  const feedType = entry.manual ? "manual" : entry.live === false ? "dedicated" : entry.yahoo ? "exchange" : "dedicated";
  return {
    symbol: entry.sym, name: entry.name, kind: entry.kind, code: entry.code,
    feedType, // dedicated = a live feed writes the symbol directly · exchange = exchange feed (benchmark ticker below) · manual = admin-entered series. Upstream providers are never named (owner rule).
    benchmarkTicker: null, // upstream benchmark symbology is never exposed (owner rule); field kept for MCP compatibility
    priceSource: item?.src ? "Radar Price backend" : null, // upstream feed tags are never exposed
    canonicalUnit: (entry.units || []).find((u) => u.f === 1)?.key ?? null,
  };
}
/** Freshness of one price (or of the whole overview when item is null): age of the price timestamp + the stale flag the pipeline computed.
 * §16 deepening: the Phase 5 data status (near-real-time / periodic / delayed)
 * and the expected update interval the overview item carries ride along, so a
 * client can tell a monthly series from a broken feed. */
export function freshnessDescriptor(item, overviewUpdated, now = Date.now()) {
  const rawT = item ? item.t ?? null : overviewUpdated ?? null;
  // A non-numeric timestamp (ISO string, NaN) made ageSeconds NaN,
  // which serialises as null while priceTimestamp still looked real.
  const t = typeof rawT === "number" && Number.isFinite(rawT) && rawT > 0 ? rawT : null;
  return {
    updated: overviewUpdated ?? null,
    priceTimestamp: t,
    ageSeconds: t ? Math.max(0, Math.round((now - t) / 1000)) : null,
    stale: item ? !!item.stale : null,
    status: item?.status ?? null,
    expectedIntervalSec: item?.updateIntervalSec ?? null,
  };
}
/** The Phase 5 source-registry record for an asset (the record GET /api/sources
 * serves and the asset page's source line renders), shaped for MCP output.
 * Input is a data-sources.js assetSource() record; null in → null out. */
export function registryDescriptor(reg) {
  if (!reg) return null;
  return {
    primarySource: reg.primarySource ?? null,
    backupSource: reg.backupSource ?? null,
    sourceUrl: reg.sourceUrl ?? null,
    updateFrequency: reg.updateFrequency ?? null,
    licensing: reg.licensing ?? null,
    transformation: reg.transformation ?? null,
  };
}

// ---- argument validation (JSON-Schema-lite, matching the advertised inputSchemas) ----
const TYPE_OK = {
  string: (v) => typeof v === "string",
  number: (v) => typeof v === "number" && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === "boolean",
  array: (v) => Array.isArray(v),
  object: (v) => v != null && typeof v === "object" && !Array.isArray(v),
};
/** Returns null when valid, else a human-readable error string. Rejects unknown keys when the schema sets additionalProperties:false. */
export function validateArgs(schema, args) {
  if (args == null || typeof args !== "object" || Array.isArray(args)) return "arguments must be an object";
  const props = schema?.properties || {};
  if (schema?.additionalProperties === false) for (const k of Object.keys(args)) if (!hasOwn(props, k)) return `unknown argument ${k}`;
  for (const k of schema?.required || []) if (args[k] === undefined) return `missing required argument ${k}`;
  for (const [k, spec] of Object.entries(props)) {
    const v = args[k];
    if (v === undefined) continue;
    if (spec.type && TYPE_OK[spec.type] && !TYPE_OK[spec.type](v)) return `argument ${k} must be ${spec.type}`;
    if (typeof v === "string") {
      if (v.length > (spec.maxLength ?? 64)) return `argument ${k} is too long`;
      if (spec.pattern && !(new RegExp(spec.pattern)).test(v)) return `argument ${k} has an invalid format`;
    }
    if (typeof v === "number") {
      if (spec.minimum != null && v < spec.minimum) return `argument ${k} must be >= ${spec.minimum}`;
      if (spec.maximum != null && v > spec.maximum) return `argument ${k} must be <= ${spec.maximum}`;
    }
    if (Array.isArray(v)) {
      if (spec.minItems != null && v.length < spec.minItems) return `argument ${k} needs at least ${spec.minItems} items`;
      if (spec.maxItems != null && v.length > spec.maxItems) return `argument ${k} allows at most ${spec.maxItems} items`;
      if (spec.items?.type === "string" && !v.every((x) => typeof x === "string" && x.length <= 64)) return `argument ${k} must be an array of short strings`;
    }
  }
  return null;
}

// ---- the tool catalogue (single source for tools/list + validation + docs) ----
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const SYM = { type: "string", maxLength: 12, pattern: "^[A-Za-z0-9]{1,12}$" };
export const TOOL_DEFS = [
  { name: "list_symbols", description: "List every asset in the catalogue with its category and whether the key's scopes include it.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: RO },
  { name: "search_assets", description: "Search the catalogue by symbol, name, slug, code or category (e.g. 'gold', 'oil', 'crypto'). Returns matching assets and whether the key's scopes include them.", inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 64 } }, required: ["query"], additionalProperties: false }, annotations: RO },
  { name: "get_prices", description: "Current prices for all assets included in the key's scopes.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: RO },
  { name: "get_price", description: "Current price for one asset by symbol (e.g. GOLD). Optional currency (ISO 4217, converted at the current /v1 rates) and unit (one of the asset's own units, e.g. gram or tola for GOLD) convert the quoted price.", inputSchema: { type: "object", properties: { symbol: SYM, currency: { type: "string", maxLength: 3, pattern: "^[A-Za-z]{3}$" }, unit: { type: "string", maxLength: 16 } }, required: ["symbol"], additionalProperties: false }, annotations: RO },
  { name: "get_history", description: "Daily price history for one asset (date, value, open, high, low).", inputSchema: { type: "object", properties: { symbol: SYM, days: { type: "number", minimum: 1, maximum: 3650 } }, required: ["symbol"], additionalProperties: false }, annotations: RO },
  { name: "get_rates", description: "Current FX rates (units per 1 USD) used across the API.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: RO },
  { name: "convert_currency", description: "Convert an amount between two currencies at the current /v1 rates. Returns the converted amount and the applied cross rate.", inputSchema: { type: "object", properties: { amount: { type: "number", minimum: 0, maximum: 1e12 }, from: { type: "string", maxLength: 3, pattern: "^[A-Za-z]{3}$" }, to: { type: "string", maxLength: 3, pattern: "^[A-Za-z]{3}$" } }, required: ["amount", "from", "to"], additionalProperties: false }, annotations: RO },
  { name: "convert_units", description: "Convert a quantity between units. With a symbol, the asset's own units are used (e.g. GOLD: gram/ounce/kilo/tola); without one, generic mass (gram…troy_ounce…tola), volume (litre, gallon_us, barrel_oil…) and energy (mmbtu, kwh, therm…) units convert within their dimension.", inputSchema: { type: "object", properties: { amount: { type: "number", minimum: 0, maximum: 1e15 }, from_unit: { type: "string", maxLength: 16 }, to_unit: { type: "string", maxLength: 16 }, symbol: SYM }, required: ["amount", "from_unit", "to_unit"], additionalProperties: false }, annotations: RO },
  { name: "compare_assets", description: "Side-by-side current price and daily change for 2 to 5 assets, with each price as a ratio of the first asset's price.", inputSchema: { type: "object", properties: { symbols: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 } }, required: ["symbols"], additionalProperties: false }, annotations: RO },
  { name: "get_source", description: "Data-source metadata for one asset: feed type (dedicated live feed, exchange feed or manual series), the asset's canonical unit, and the Radar Price source-registry record (update frequency and transformation). Upstream providers are not named.", inputSchema: { type: "object", properties: { symbol: SYM }, required: ["symbol"], additionalProperties: false }, annotations: RO },
  { name: "get_movers", description: "Top gainers and losers today among assets in the key's scopes, by daily change percent.", inputSchema: { type: "object", properties: { limit: { type: "number", minimum: 1, maximum: 25 } }, additionalProperties: false }, annotations: RO },
  { name: "get_freshness", description: "Data freshness: with a symbol, that price's timestamp, age in seconds, stale flag, Phase 5 data status and expected update interval; without one, the overview's update time and how many in-scope prices are currently stale.", inputSchema: { type: "object", properties: { symbol: SYM }, additionalProperties: false }, annotations: RO },
];
export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);
