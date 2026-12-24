// Single source of truth for the public OpenAPI document, shared by the
// site build (web/src/pages/openapi.json.ts -> radarprice.org/openapi.json)
// and the backend route (server.js GET /openapi.json, which is what
// api.radarprice.org/openapi.json reaches: the gateway Worker covers
// /v1/* only, everything else on the API domain hits the backend origin).
// Audit 2026-12-17 item 26: the API domain answered 404 for the spec
// because only the site domain generated it.
const api = "https://api.radarprice.org";
// OpenAPI 3.0.3 description of the public /v1 API. Nullable fields use
// `nullable: true` (3.0 syntax) — the 3.1 array form type:["integer","null"]
// is invalid here and strict validators/SDK generators reject the document
// (0139). (keeps docs, SDK generators and search engines in sync with the code).
export function buildOpenApiSpec(CATALOG) {
  const key = [{ ApiKey: [] }];
  // Every keyed operation can answer 401 (missing/inactive key — live
  // verified 2026-12-24 on all nine /v1 families) and 429 (the info
  // description promises 429 over any cap). Only overview/mcp declared
  // them; the other nine declared neither, so generated SDKs/directories
  // modelled auth and rate-limit failures as impossible on those routes.
  const unauthorized = { description: "Missing or inactive key" };
  const rateLimited = { description: "Credit, per-IP or bandwidth limit reached (see limitScope)" };
  const spec = {
    openapi: "3.0.3",
    info: { title: "Radar Price API: gold, metals, energy, crops, crypto, stocks, indices, currencies", version: "1.1.0", contact: { name: "Radar Price support", email: "support@radarprice.org", url: "https://radarprice.org/en/developers/" }, termsOfService: "https://radarprice.org/en/terms/", license: { name: "Radar Price API terms (not an open-data licence)", url: "https://radarprice.org/en/terms/" }, description: "Live and historical prices. Free and paid plans; request a key on the developer page. Limits are credits, not raw requests: single price = 1 credit, rates = 2, chart/history = 10, full overview = 25, symbols = 5, local dataset = 10. Free: 1,050 credits/day burst, 110 credits/minute, 10,500 credits/month, 100 MB/month fair-use bandwidth. Starter $7: 3,500/day, 150/minute, 63,000/month, 500 MB. Pro $19 and Local $49 (Pro limits + local data): 10,500/day, 300/minute, 210,000/month, 2 GB. Business $49: 105,000/day, 1,000/minute, 2,100,000/month, 20 GB. The daily figure is a burst cap; the monthly cap is the sustained limit. Responses are gzip-compressed when the client sends Accept-Encoding: gzip, and bandwidth counts bytes actually sent. Over any cap the API returns HTTP 429 with a limitScope field. Paid keys approved before the credit ladder took effect keep legacy 1-per-request counting and the higher of the old/new caps until their first renewal. No plan by itself grants commercial-use or redistribution rights. Free-tier users are asked to credit Radar Price with a link to https://radarprice.org where the data is shown; prices are indicative and may be delayed, and local retail figures are labelled estimates or dated researched values, never a shop quote. Cite a figure with its unit, currency and update time (see https://radarprice.org/en/about/#press). Breaking change in 1.1.0: src/provider/benchmark fields are kept but now carry neutral Radar Price values only (upstream providers are never named); consumers must not parse them for provenance." },
    servers: [{ url: api }],
    // Phase 3 tool-readiness (2026-12-19): validators/SDK generators and
    // API directories score operationId/tags/externalDocs; none existed.
    externalDocs: { description: "Developer documentation, plans and MCP guide", url: "https://radarprice.org/en/developers/" },
    tags: [
      { name: "Prices", description: "Current prices, overview, history and symbols" },
      { name: "Currencies", description: "Currency rates against USD" },
      { name: "Local data", description: "Local-plan per-country retail datasets" },
      { name: "Account", description: "Plans and usage" },
      { name: "AI agents", description: "MCP endpoint for AI tools" },
      { name: "Public", description: "Free keyless endpoints used by the website" },
    ],
    components: {
      securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "x-api-key" } },
      schemas: {
        PriceItem: { type: "object", properties: { price: { type: "number", nullable: true }, unit: { type: "string", description: "unit of the price: 'usd' (USD per the asset's canonical unit), a native currency for stocks/forex, or 'points' for indices" }, changePct: { type: "number", nullable: true }, spark: { type: "array", items: { type: "number" } }, stale: { type: "boolean" }, src: { type: "string", nullable: true, description: "neutral source class: radarprice, manual, history, monthly, rates-cross or estimate (1.1.0: upstream feed tags removed)" }, t: { type: "number", nullable: true, description: "epoch ms of the price" }, hi52: { type: "number", nullable: true }, lo52: { type: "number", nullable: true }, status: { type: "string", nullable: true, description: "data-status taxonomy (Phase 5 §5.2): real-time, near-real-time, delayed, periodic, indicative, derived, estimated, unavailable", enum: ["real-time", "near-real-time", "delayed", "periodic", "indicative", "derived", "estimated", "unavailable"] }, delayStatus: { type: "string", nullable: true, enum: ["none", "delayed", "periodic", "not-applicable"] }, exchangeStatus: { type: "string", nullable: true, enum: ["always-open", "closed-weekend", "not-applicable", "unknown"] }, updateIntervalSec: { type: "number", nullable: true, description: "expected refresh cadence of the feed in seconds" }, provider: { type: "string", nullable: true, description: "\"Radar Price\" when a price exists (1.1.0: upstream provider names removed)" }, validated: { type: "number", nullable: true, description: "epoch ms when the price passed the server's validation gate" } } },
        Overview: { type: "object", properties: { updated: { type: "number", description: "epoch ms when this overview was assembled" }, items: { type: "object", additionalProperties: { $ref: "#/components/schemas/PriceItem" } } } },
        Chart: { type: "object", properties: { symbol: { type: "string" }, source: { type: "string" }, data: { type: "array", items: { type: "object", properties: { date: { type: "string" }, value: { type: "number" } } } } } },
        Rates: { type: "object", properties: { base: { type: "string", example: "USD" }, rates: { type: "object", additionalProperties: { type: "number" } }, updated: { type: "number" } } },
        Usage: { type: "object", properties: { plan: { type: "string" }, scopes: { type: "array", items: { type: "string" } }, unit: { type: "string", enum: ["credits"] }, creditCosts: { type: "object", additionalProperties: { type: "integer" } }, grandfathered: { type: "boolean" }, usedToday: { type: "integer", description: "credits used today" }, dailyBurstLimit: { type: "integer" }, usedThisMonth: { type: "integer", nullable: true, description: "credits used this month" }, monthlyLimit: { type: "integer", nullable: true }, perMinute: { type: "integer", description: "credits per minute" }, bandwidthUsedBytesThisMonth: { type: "integer" }, bandwidthLimitMB: { type: "integer", nullable: true }, expiresAt: { type: "string", nullable: true } } },
        Plans: { type: "object", additionalProperties: { type: "object", properties: { name: { type: "string" }, price: { type: "number" }, daily: { type: "integer", description: "credits per day (burst cap)" }, monthly: { type: "integer", nullable: true, description: "credits per month" }, perMin: { type: "integer", description: "credits per minute" }, bandwidthMB: { type: "integer", description: "fair-use response bandwidth per month, MB after gzip" }, freshnessSec: { type: "integer", description: "Cache-Control max-age (seconds) sent with /v1 responses for this plan. Not a data-age guarantee: no plan offers tick-by-tick data or a guaranteed maximum data age; each response carries its update time." } } } },
      },
    },
    security: key,
    paths: {
      "/v1/overview": { get: { summary: "Latest prices, daily change, performance and ranges for every asset in your scope", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Overview" } } } }, "401": unauthorized, "429": rateLimited } } },
      "/v1/chart/{symbol}": { get: { summary: "Daily history for one symbol", parameters: [{ name: "symbol", in: "path", required: true, schema: { type: "string", enum: CATALOG.map((c) => c.sym) } }, { name: "days", in: "query", schema: { type: "integer", default: 365, maximum: 3650 } }, { name: "points", in: "query", schema: { type: "integer", default: 400, maximum: 1500 } }], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Chart" } } } }, "401": unauthorized, "403": { description: "Symbol not in your key scope" }, "429": rateLimited } } },
      "/v1/price/{symbol}": { get: { summary: "Current price for one symbol, with optional ?currency= (ISO 4217) and ?unit= (one of the asset's own units, e.g. gram for GOLD) conversions", parameters: [{ name: "symbol", in: "path", required: true, schema: { type: "string", enum: CATALOG.map((c) => c.sym) } }, { name: "currency", in: "query", schema: { type: "string" } }, { name: "unit", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/PriceItem" } } } }, "400": { description: "Unknown unit or currency" }, "403": { description: "Symbol not in your key scope" }, "401": unauthorized, "404": { description: "Unknown symbol" }, "429": rateLimited } } },
      "/v1/rates": { get: { summary: "Currency rates against USD (166 currencies)", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } }, "401": unauthorized, "429": rateLimited } } },
      "/v1/currencies": { get: { summary: "Alias of /v1/rates — all currency rates against USD (166 currencies)", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } }, "401": unauthorized, "429": rateLimited } } },
      "/v1/local": { get: { summary: "Local-plan only: which countries have a local retail dataset covered by your key", responses: { "200": { description: "OK" }, "401": unauthorized, "403": { description: "Local data needs the Local plan" }, "429": rateLimited } } },
      "/v1/local/{country}": { get: { summary: "Local-plan only: the per-country retail dataset (tax, duty, making charges, bar premiums) for one covered country", parameters: [{ name: "country", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "403": { description: "Country not in your key scope, or not the Local plan" }, "401": unauthorized, "404": { description: "No local dataset for that country" }, "429": rateLimited } } },
      "/v1/local/{country}/history": { get: { summary: "Local-plan only: append-only history of one country's local prices (fuel per litre incl. tiers/kerosene, gold board gram prices, making-charge range), newest effective date first. Optional ?series=fuel|gold_board|gold_making_range, ?field= (e.g. petrol95, tier:quota_first, karat21_sell), ?since=YYYY-MM-DD, ?limit= (max 1000). Each observation carries value, currency, unit and effective date; the displayed source is the Radar Price database. Corrections append, never overwrite.", parameters: [{ name: "country", in: "path", required: true, schema: { type: "string" } }, { name: "series", in: "query", schema: { type: "string", enum: ["fuel", "gold_board", "gold_making_range"] } }, { name: "field", in: "query", schema: { type: "string" } }, { name: "since", in: "query", schema: { type: "string", format: "date" } }, { name: "limit", in: "query", schema: { type: "integer", default: 200, maximum: 1000 } }], responses: { "200": { description: "OK" }, "400": { description: "Country must be a 2-letter code" }, "403": { description: "Country not in your key scope, or not the Local plan" }, "401": unauthorized, "429": rateLimited, "503": { description: "Storage unavailable" } } } },
      "/mcp": { post: { summary: "MCP (Model Context Protocol) endpoint for AI agents: stateless JSON-RPC with the same key, scopes and limits as /v1. Read-only tools: list_symbols, search_assets, get_prices, get_price, get_history, get_rates, convert_currency, convert_units, compare_assets, get_source, get_freshness. See the MCP guide in the repository (docs/seo/phase-9/MCP-GUIDE.md).", security: key, requestBody: { content: { "application/json": { schema: { type: "object", properties: { jsonrpc: { type: "string", example: "2.0" }, id: {}, method: { type: "string", example: "tools/call" }, params: { type: "object" } } } } } }, responses: { "200": { description: "JSON-RPC result or error object" }, "401": unauthorized, "429": rateLimited } } },
      "/v1/symbols": { get: { summary: "All symbols and whether your key covers them", responses: { "200": { description: "OK" }, "401": unauthorized, "429": rateLimited } } },
      "/v1/usage": { get: { summary: "Your plan, scope and usage today", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Usage" } } } }, "401": unauthorized, "429": rateLimited } } },
      "/v1/plans": { get: { summary: "Plans and limits (no key needed)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Plans" } } } } } } },
      "/api/overview": { get: { summary: "Free keyless overview used by the website itself (all assets, USD)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Overview" } } } } } } },
      "/api/rates": { get: { summary: "Free keyless currency rates against USD", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } } } } },
      "/api/freshness": { get: { summary: "Free keyless per-symbol data age and freshness (transparency)", security: [], responses: { "200": { description: "OK" } } } },
      "/api/sources": { get: { summary: "Free keyless per-asset Radar Price registry: update frequency, transformation, conversion and rounding rules, missing-data behaviour", security: [], responses: { "200": { description: "OK" } } } },
    },
  };
  // Stable operationIds (SDK method names must not churn) + one tag each.
  const OPS = {
    "GET /v1/overview": ["getOverview", "Prices"],
    "GET /v1/chart/{symbol}": ["getChart", "Prices"],
    "GET /v1/price/{symbol}": ["getPrice", "Prices"],
    "GET /v1/rates": ["getRates", "Currencies"],
    "GET /v1/currencies": ["getCurrencies", "Currencies"],
    "GET /v1/local": ["listLocalCountries", "Local data"],
    "GET /v1/local/{country}": ["getLocalCountry", "Local data"],
    "GET /v1/local/{country}/history": ["getLocalHistory", "Local data"],
    "POST /mcp": ["callMcp", "AI agents"],
    "GET /v1/symbols": ["listSymbols", "Prices"],
    "GET /v1/usage": ["getUsage", "Account"],
    "GET /v1/plans": ["getPlans", "Account"],
    "GET /api/overview": ["getPublicOverview", "Public"],
    "GET /api/rates": ["getPublicRates", "Public"],
    "GET /api/freshness": ["getPublicFreshness", "Public"],
    "GET /api/sources": ["getPublicSources", "Public"],
  };
  for (const [path, item] of Object.entries(spec.paths))
    for (const [method, op] of Object.entries(item)) {
      const hit = OPS[`${method.toUpperCase()} ${path}`];
      if (hit) { op.operationId = hit[0]; op.tags = [hit[1]]; }
    }
  return spec;
}
