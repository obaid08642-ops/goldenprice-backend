// Full route inventory of the current backend (server.js + clients.js,
// enumerated 2026-12-25) and where each route lives in the parallel design.
// The simulation (tools/simulate.mjs) fails if any route is unclassified,
// so a new origin route can never be silently forgotten in the migration.
// Classes: parallel = this Worker public reads; gateway = this Worker's
// slice-2 /v1 read gateway (src/v1-gateway.js, hashed-key auth);
// origin-only = stays on current backend until its own slice; never = must
// never be edge-cached/proxied through a shared cache.
export const ROUTE_INVENTORY = [
  // public reads -> parallel layer
  ...["/api/overview", "/api/crypto-board", "/api/crypto", "/api/crypto/bitcoin",
    "/api/crypto/ethereum", "/api/crypto/silverx", "/api/gold", "/api/silver",
    "/api/metals", "/api/metals/:metal", "/api/energy", "/api/oilgas/brent",
    "/api/oilgas/wti", "/api/oilgas/gas", "/api/rates", "/api/fx", "/api/symbols",
    "/api/freshness", "/api/forecasts", "/api/brief", "/api/news", "/api/status",
    "/api/cache", "/api/history/:symbol", "/api/chart/:symbol", "/api/ticks/:symbol",
    "/api/change/:symbol", "/openapi.json", "/v1/plans",
  ].map((path) => ({ path, method: "GET", cls: "parallel" })),
  // authenticated API -> gateway package
  ...["/v1/overview", "/v1/price/:sym", "/v1/rates", "/v1/currencies",
    "/v1/symbols", "/v1/chart/:sym", "/v1/local", "/v1/local/:cc",
    "/v1/local/:cc/history", "/v1/usage",
  ].map((path) => ({ path, method: "GET", cls: "gateway" })),
  // stateful / money / identity -> origin-only until dedicated slices
  ...["/api/admin/*", "/api/billing/checkout", "/api/billing/nowpayments",
    "/api/billing/paypal", "/api/keys", "/api/keys/status", "/api/alerts",
    "/api/alerts/cancel", "/api/push/*", "/api/telegram/webhook", "/mcp",
    "/api/contact", "/api/hit", "/api/partners/click",
  ].map((path) => ({ path, method: "POST", cls: "origin-only" })),
  // generated media / embeds -> origin-only (card rendering, video, widgets)
  ...["/api/video/latest", "/api/video/latest.jpg", "/api/video/latest.mp4",
    "/embed/:symbol", "/oembed", "/widget.js", "/robots.txt", "/api/health",
    "/api/sources", "/api/partners", "/api/csp-report-stats",
  ].map((path) => ({ path, method: "GET", cls: "origin-only" })),
];
export const CLASSES = ["parallel", "gateway", "origin-only"];
