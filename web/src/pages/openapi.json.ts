import { CATALOG } from "../../../catalog.js";
// The spec's server URL is the public API base on the site domain: /v1 is
// proxied through radarprice.org (web/functions/v1/[[path]].js) to the
// backend, so tools importing this spec call the proxied base directly.
const api = "https://radarprice.org";
// OpenAPI 3 description of the public /v1 API (keeps docs, SDK generators and search engines in sync with the code).
export function GET() {
  const key = [{ ApiKey: [] }];
  const spec = {
    openapi: "3.0.3",
    info: { title: "Radar Price API: gold, metals, energy, crops, crypto, stocks, indices, currencies", version: "1.0.0", description: "Live and historical prices. Free and paid plans; request a key on the developer page." },
    servers: [{ url: api }],
    components: {
      securitySchemes: { ApiKey: { type: "apiKey", in: "header", name: "x-api-key" } },
      schemas: {
        PriceItem: { type: "object", properties: { price: { type: "number", nullable: true }, unit: { type: "string", description: "unit of the price: 'usd' (USD per the asset's canonical unit), a native currency for stocks/forex, or 'points' for indices" }, changePct: { type: "number", nullable: true }, spark: { type: "array", items: { type: "number" } }, stale: { type: "boolean" }, src: { type: "string", nullable: true }, t: { type: "number", nullable: true, description: "epoch ms of the price" }, hi52: { type: "number", nullable: true }, lo52: { type: "number", nullable: true } } },
        Overview: { type: "object", properties: { updated: { type: "number", description: "epoch ms when this overview was assembled" }, items: { type: "object", additionalProperties: { $ref: "#/components/schemas/PriceItem" } } } },
        Chart: { type: "object", properties: { symbol: { type: "string" }, source: { type: "string" }, data: { type: "array", items: { type: "object", properties: { date: { type: "string" }, value: { type: "number" } } } } } },
        Rates: { type: "object", properties: { base: { type: "string", example: "USD" }, rates: { type: "object", additionalProperties: { type: "number" } }, updated: { type: "number" } } },
        Usage: { type: "object", properties: { plan: { type: "string" }, scopes: { type: "array", items: { type: "string" } }, usedToday: { type: "integer" }, dailyLimit: { type: "integer" }, usedThisMonth: { type: ["integer", "null"] }, monthlyLimit: { type: ["integer", "null"] }, perMinute: { type: "integer" }, expiresAt: { type: ["string", "null"] } } },
        Plans: { type: "object", additionalProperties: { type: "object", properties: { name: { type: "string" }, price: { type: "number" }, daily: { type: "integer" }, monthly: { type: ["integer", "null"] }, perMin: { type: "integer" }, freshnessSec: { type: "integer" } } } },
      },
    },
    security: key,
    paths: {
      "/v1/overview": { get: { summary: "Latest prices, daily change, performance and ranges for every asset in your scope", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Overview" } } } }, "401": { description: "Missing or inactive key" }, "429": { description: "Rate limit" } } } },
      "/v1/chart/{symbol}": { get: { summary: "Daily history for one symbol", parameters: [{ name: "symbol", in: "path", required: true, schema: { type: "string", enum: (CATALOG as any[]).map((c) => c.sym) } }, { name: "days", in: "query", schema: { type: "integer", default: 365, maximum: 3650 } }, { name: "points", in: "query", schema: { type: "integer", default: 400, maximum: 1500 } }], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Chart" } } } }, "403": { description: "Symbol not in your key scope" } } } },
      "/v1/price/{symbol}": { get: { summary: "Current price for one symbol, with optional ?currency= (ISO 4217) and ?unit= (one of the asset's own units, e.g. gram for GOLD) conversions", parameters: [{ name: "symbol", in: "path", required: true, schema: { type: "string", enum: (CATALOG as any[]).map((c) => c.sym) } }, { name: "currency", in: "query", schema: { type: "string" } }, { name: "unit", in: "query", schema: { type: "string" } }], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/PriceItem" } } } }, "400": { description: "Unknown unit or currency" }, "403": { description: "Symbol not in your key scope" }, "404": { description: "Unknown symbol" } } } },
      "/v1/rates": { get: { summary: "Currency rates against USD (166 currencies)", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } } } } },
      "/v1/local": { get: { summary: "Local-plan only: which countries have a local retail dataset covered by your key", responses: { "200": { description: "OK" }, "403": { description: "Local data needs the Local plan" } } } },
      "/v1/local/{country}": { get: { summary: "Local-plan only: the per-country retail dataset (tax, duty, making charges, bar premiums) for one covered country", parameters: [{ name: "country", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "OK" }, "403": { description: "Country not in your key scope, or not the Local plan" }, "404": { description: "No local dataset for that country" } } } },
      "/mcp": { post: { summary: "MCP (Model Context Protocol) endpoint for AI agents: stateless JSON-RPC with the same key, scopes and limits as /v1. Read-only tools: list_symbols, search_assets, get_prices, get_price, get_history, get_rates, convert_currency, convert_units, compare_assets, get_source, get_freshness. See the MCP guide in the repository (docs/seo/phase-9/MCP-GUIDE.md).", security: key, requestBody: { content: { "application/json": { schema: { type: "object", properties: { jsonrpc: { type: "string", example: "2.0" }, id: {}, method: { type: "string", example: "tools/call" }, params: { type: "object" } } } } } }, responses: { "200": { description: "JSON-RPC result or error object" }, "401": { description: "Missing or inactive key" }, "429": { description: "Rate limit" } } } },
      "/v1/symbols": { get: { summary: "All symbols and whether your key covers them", responses: { "200": { description: "OK" } } } },
      "/v1/usage": { get: { summary: "Your plan, scope and usage today", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Usage" } } } } } } },
      "/v1/plans": { get: { summary: "Plans and limits (no key needed)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Plans" } } } } } } },
      "/api/overview": { get: { summary: "Free keyless overview used by the website itself (all assets, USD)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Overview" } } } } } } },
      "/api/rates": { get: { summary: "Free keyless currency rates against USD", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } } } } },
      "/api/freshness": { get: { summary: "Free keyless per-symbol source and data age (transparency)", security: [], responses: { "200": { description: "OK" } } } },
    },
  };
  return new Response(JSON.stringify(spec, null, 1), { headers: { "Content-Type": "application/json" } });
}
