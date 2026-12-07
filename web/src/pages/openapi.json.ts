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
        PriceItem: { type: "object", properties: { price: { type: "number", nullable: true }, changePct: { type: "number", nullable: true }, spark: { type: "array", items: { type: "number" } }, stale: { type: "boolean" }, src: { type: "string", nullable: true }, t: { type: "number", nullable: true, description: "epoch ms of the price" }, hi52: { type: "number", nullable: true }, lo52: { type: "number", nullable: true }, status: { type: "string", nullable: true, description: "data-status taxonomy (Phase 5 §5.2): real-time, near-real-time, delayed, periodic, indicative, derived, estimated, unavailable", enum: ["real-time", "near-real-time", "delayed", "periodic", "indicative", "derived", "estimated", "unavailable"] }, delayStatus: { type: "string", nullable: true, enum: ["none", "delayed", "periodic", "not-applicable"] }, exchangeStatus: { type: "string", nullable: true, enum: ["always-open", "closed-weekend", "not-applicable", "unknown"] }, updateIntervalSec: { type: "number", nullable: true, description: "expected refresh cadence of the feed in seconds" }, provider: { type: "string", nullable: true }, validated: { type: "number", nullable: true, description: "epoch ms when the price passed the server's validation gate" } } },
        Overview: { type: "object", properties: { items: { type: "object", additionalProperties: { $ref: "#/components/schemas/PriceItem" } } } },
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
      "/v1/rates": { get: { summary: "Currency rates against USD (166 currencies)", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } } } } },
      "/v1/symbols": { get: { summary: "All symbols and whether your key covers them", responses: { "200": { description: "OK" } } } },
      "/v1/usage": { get: { summary: "Your plan, scope and usage today", responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Usage" } } } } } } },
      "/v1/plans": { get: { summary: "Plans and limits (no key needed)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Plans" } } } } } } },
      "/api/overview": { get: { summary: "Free keyless overview used by the website itself (all assets, USD)", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Overview" } } } } } } },
      "/api/rates": { get: { summary: "Free keyless currency rates against USD", security: [], responses: { "200": { description: "OK", content: { "application/json": { schema: { $ref: "#/components/schemas/Rates" } } } } } } },
      "/api/freshness": { get: { summary: "Free keyless per-symbol source and data age (transparency)", security: [], responses: { "200": { description: "OK" } } } },
      "/api/sources": { get: { summary: "Free keyless per-asset source attribution registry (Phase 5 §5.3): primary/backup source, licensing, update frequency, transformation, conversion and rounding rules, missing-data behaviour", security: [], responses: { "200": { description: "OK" } } } },
    },
  };
  return new Response(JSON.stringify(spec, null, 1), { headers: { "Content-Type": "application/json" } });
}
