# Radar Price API reference — /v1 + /mcp (Phase 9, §9.2)

The complete contract for the public developer API, as implemented in
`clients.js` (backend) and proxied under the site domain. The machine-readable
twin of this document is the OpenAPI spec at `https://radarprice.org/openapi.json`
(`web/src/pages/openapi.json.ts`); where the two disagree, the code governs and
the disagreement is a bug to file, not a choice to make silently.

## Base URLs

- `https://radarprice.org` — public base. `/v1/*` and `/mcp` are proxied by
  Pages Functions (`web/functions/v1/[[path]].js`, `web/functions/mcp.js`) to
  the backend; the backend's key gate, quotas and scope checks are enforced on
  every request, and authenticated responses are never cached (`no-store`).
- `https://goldenprice-backend.onrender.com` — the backend origin. The same
  contract answers here; customers should use the site domain.

## Authentication (§9.2: authentication)

- Every `/v1` data endpoint and `/mcp` requires an API key in the
  `x-api-key` header. Keys look like `gp_` + 36 hex chars.
- Free keys are requested on the developer page and approved manually; paid
  plans (Starter $7 · Pro $19 · Business $49 · Local $49) activate on a
  verified PayPal or NOWPayments payment. A key carries a plan and a scope
  set: `all`, `kind:<kind>` or `sym:<SYMBOL>` entries (Local adds `cc:<CC>`).
- Out-of-scope symbols answer 403; an absent, malformed, pending, expired or
  disabled key answers 401. Keys are never accepted in URLs or bodies.
- Keyless endpoints: `/v1/plans` (plans + which payment providers are live),
  and the website's own `/api/*` surfaces (`/api/overview`, `/api/rates`,
  `/api/freshness`) documented in the OpenAPI spec.

## Endpoints (§9.1 capability map)

| Endpoint | Capability | Notes |
|---|---|---|
| `GET /v1/symbols` | Asset lookup | every catalogue asset + `inScope` for your key |
| `GET /v1/overview` | Current price (all in-scope) | per-item price, change, ranges, `src`, `t`, `stale` |
| `GET /v1/price/:sym` | Current price (one asset) | `?currency=` and `?unit=` conversions (Phase 9) |
| `GET /v1/chart/:sym` | Historical price | daily rows; `?days=` (1–3650), `?points=` (≤1500, downsampled) |
| `GET /v1/rates` | Currency conversion data | 166 currencies, units per 1 USD, `updated` epoch ms |
| `GET /v1/usage` | Plan, scopes, usage counters | day/month usage vs limits |
| `GET /v1/plans` | Plans, categories, providers | no key needed |
| `GET /v1/local`, `GET /v1/local/:cc` | Local retail datasets | Local plan + `cc:` scopes only |
| `POST /mcp` | MCP for AI agents | see MCP-GUIDE.md |

Capability coverage against §9.1's list: asset lookup ✓ · current price ✓ ·
historical price ✓ · currency conversion ✓ (rates data + computed conversion
in `/v1/price` and the MCP `convert_currency` tool) · unit conversion ✓
(MCP `convert_units` / `get_price?unit=` — the catalogue's own per-asset unit
factors) · market information ✓ (kinds/categories via `/v1/symbols` +
`/v1/plans`; trading hours are a website surface, not a /v1 field) · source
metadata ✓ (`src` on every price item, `/api/freshness`, MCP `get_source`) ·
timestamp ✓ (`updated` + per-item `t`, epoch ms) · data freshness status ✓
(per-item `stale` flag + `t`, plan `freshnessSec`, MCP `get_freshness`).

## Rate limits (§9.2: rate limits)

Per plan, enforced in `requireKey` before any handler runs:

| Plan | per minute | per day | per month | max data age (`freshnessSec`) |
|---|---|---|---|---|
| Free | 5 | 10 | 150 | 300 s |
| Starter | 30 | 500 | 15,000 | 60 s |
| Pro | 120 | 5,000 | 150,000 | 30 s |
| Business | 600 | 50,000 | 1,500,000 | 15 s |
| Local | 120 | 5,000 | 150,000 | 300 s |

- Exceeding any window answers 429 with a message naming the window and plan.
- Responses carry `X-Plan`, `X-RateLimit-Limit-Day` and
  `X-RateLimit-Remaining-Day`. Day/month counters are re-based on the
  persistent `api_hits` totals at every key-cache refresh, so a backend
  restart cannot reset them. Every authenticated request is counted,
  including MCP calls (one JSON-RPC request = one hit).

## Errors (§9.2: errors)

- REST errors are JSON: `{ "error": "<message>" }` with a truthful status —
  400 invalid parameter (unknown unit/currency), 401 key problem, 403 scope
  or plan, 404 unknown symbol/country, 429 rate limit, 503 data not ready
  (no price yet, rates not loaded, storage unavailable). No HTML error pages
  on API routes; a final JSON error handler catches the rest as 500
  `{ "error": "internal error" }`.
- MCP errors are JSON-RPC error objects: `-32601` method not found,
  `-32602` invalid params (unknown tool, failed argument validation, unknown
  symbol, out-of-scope symbol, unknown unit/currency), `-32000` server-side
  data state (no price available, rates not ready, internal error). The HTTP
  layer still answers 401/429 before the JSON-RPC layer runs.

## Pagination (§9.2: pagination)

There is no cursor pagination, by design: every list the API returns is
bounded and complete for its scope (`/v1/symbols` and `/v1/overview` return
the full in-scope set; the catalogue is ~160 assets). History is windowed
instead: `days` selects the window and `points` caps the rows with even
downsampling that always keeps the last row.

## Data units (§9.2: data units)

- Prices are USD per the asset's **canonical unit** unless the item says
  otherwise: troy ounce (precious), tonne (industrial), barrel (crude),
  MMBtu (natural gas), US gallon (gasoline/heating oil), bushel (grains),
  pound (uranium, sugar, coffee, cotton), per coin (crypto), per share
  (stocks, in the stock's native currency), points (indices), and a rate
  (forex pairs). The per-item `unit` field states the price's unit class
  (`usd`, a native currency code, or `points`).
- Every asset's own unit list (e.g. GOLD: gram/ounce/kilo/tola) with its
  conversion factors lives in `catalog.js` and is exactly what
  `?unit=` / `convert_units` apply — the API never converts with factors the
  website does not use.

## Timestamps (§9.2: timestamps)

All timestamps are epoch milliseconds (UTC). `updated` = when the overview
was assembled; per-item `t` = when that price was produced by its feed;
history rows carry ISO calendar dates (`date`, the trading day). `stale` is
the pipeline's own verdict that a price is older than its feed's window.

## Versioning (§9.2: versioning)

- The version is in the path (`/v1`). Within v1, changes are additive only:
  new endpoints, new optional parameters, new response fields, new MCP
  tools. A response field is never removed or re-typed within v1.
- A breaking change ships as `/v2` alongside v1; v1 keeps answering until a
  published sunset. The MCP server reports its own implementation version in
  `initialize` (`serverInfo.version`, currently 1.1.0) — tool additions are
  not breaking; tool removals or renames would be.

## Availability (§9.2: availability)

- No SLA is offered or implied. The service runs on Render (backend) behind
  Cloudflare Pages (site domain); plan `freshnessSec` bounds how old a
  served price may be, it is not an uptime promise.
- Operational state is public on the status page (`/{lang}/status/`), and
  data transparency is public without a key at `/api/freshness` (per-symbol
  source + age) and `/api/overview`.

## Licensing (§9.2: licensing)

- API access is sold/granted per plan under the site's Terms
  (`/{lang}/terms/`); the key is personal to the account that requested it.
  Redistribution and resale follow the plan terms; the free plan is for
  evaluation and low-volume use.
- Upstream data licensing is tracked per source in the Phase 5 source
  registry (`/api/sources`, post-merge); the per-source licensing audit is
  Phase 11's P11 item and is **not** closed by this document — this section
  records the customer-facing position only.

## Security posture (§9.2 / §9.3)

- No response contains private credentials, provider keys, internal URLs or
  infrastructure detail; error messages name the failing parameter, never
  internals. Admin functions live on separate `/api/admin/*` routes behind
  the admin token + device session and are not reachable through /v1 or /mcp.
