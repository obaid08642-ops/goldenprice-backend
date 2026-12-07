# Radar Price MCP guide (Phase 9, §9.3)

The MCP server is a distribution and integration channel for AI agents — not
an SEO ranking factor, and it is documented that way everywhere it appears.

## Endpoint

- `POST https://radarprice.org/mcp` (proxied to the backend; the backend
  origin `https://goldenprice-backend.onrender.com/mcp` answers identically).
- Stateless JSON-RPC 2.0 over POST: `initialize`, `ping`, `tools/list`,
  `tools/call`. Notifications answer 202. There is no session and no SSE
  stream; each request is independent.
- Registry metadata for the official MCP registry lives at `server.json` in
  the repository root (name `io.github.obaid08642-ops/radar-price`).

## Authentication

Every request — including `initialize` and `tools/list` — carries your Radar
Price API key in the `x-api-key` header (request a free key on the developer
page, `https://radarprice.org/en/developers/`). The key's plan scopes and
rate limits apply to MCP exactly as to /v1; one JSON-RPC request counts as
one API hit. There is no anonymous mode: without a valid key the endpoint
answers HTTP 401 before any JSON-RPC processing.

Client configuration (any MCP client that supports remote HTTP servers with
custom headers):

```json
{
  "mcpServers": {
    "radar-price": {
      "url": "https://radarprice.org/mcp",
      "headers": { "x-api-key": "gp_YOUR_KEY" }
    }
  }
}
```

## Tools (all read-only)

| Tool | Arguments | Returns |
|---|---|---|
| `list_symbols` | — | every asset: symbol, name, kind, `inScope` for your key |
| `search_assets` | `query` | ranked matches over symbol/name/slug/code/kind |
| `get_prices` | — | current prices for all in-scope assets + `updated` |
| `get_price` | `symbol`, optional `currency`, optional `unit` | the price item; conversions as `priceInCurrency` / `pricePerUnit` |
| `get_history` | `symbol`, optional `days` (1–3650) | daily rows: date, value, open, high, low |
| `get_rates` | — | FX rates (units per 1 USD) + `updated` |
| `convert_currency` | `amount`, `from`, `to` | converted amount + applied cross rate |
| `convert_units` | `amount`, `from_unit`, `to_unit`, optional `symbol` | converted quantity; with a symbol the asset's own units/factors are used (`via: "catalog"`), otherwise generic mass/volume/energy units (`via: "generic"`) |
| `compare_assets` | `symbols` (2–5) | price + daily change per asset, each as `ratioToFirst` |
| `get_source` | `symbol` | feed type (dedicated / yahoo / manual), Yahoo ticker, the current price's `src` tag, canonical unit |
| `get_freshness` | optional `symbol` | per-symbol: price timestamp, age seconds, stale flag; without a symbol: overview `updated`, in-scope total + stale count |

Tool results are JSON text content (the existing wire shape since the
endpoint's first version). Errors are JSON-RPC errors: `-32602` for invalid
params (including failed validation, unknown or out-of-scope symbols,
unknown units/currencies), `-32000` for data-state failures (no price yet,
rates not ready), `-32601` for unknown methods.

## Security model (§9.3 requirements, as implemented)

- **Read-only by default** — every tool is annotated
  `readOnlyHint: true` and no handler mutates anything; the helpers in
  `mcp-tools.js` contain no write path at all.
- **Authentication where appropriate** — the same `requireKey` gate as /v1
  (key format, active/approved status, expiry) runs before dispatch.
- **Rate limiting** — the plan's per-minute/day/month limits in the same
  gate; 429s are HTTP-level, before JSON-RPC.
- **Input validation** — every `tools/call` argument set is validated
  against the tool's advertised `inputSchema` (required fields, types,
  string patterns/lengths, numeric ranges, array bounds) and unknown
  arguments are rejected (`additionalProperties: false` in every schema).
- **Audit logs** — one structured line per `tools/call`:
  `{mcp_audit: 1, client: <api client id>, tool, ms, ok}` in the backend
  log. The key and argument values are never logged. Per-client daily/monthly
  hit totals persist in `api_hits` via the shared gate.
- **No arbitrary database access** — handlers read only the in-memory
  overview/rates surfaces and the daily-history reader the /v1 chart
  endpoint uses; there is no query tool and no SQL in the MCP path.
- **No access to admin functions** — admin routes are separate
  (`/api/admin/*`, admin token + device session) and unreachable from /mcp.
- **No exposure of private provider credentials** — responses contain only
  public market data and catalog facts; provider keys never leave the
  backend's environment.

## Limits

- Prices are USD per canonical unit unless converted; conversions use the
  current rates snapshot and the catalogue's own unit factors.
- History is daily bars (the same data as `/v1/chart`), not ticks.
- The free plan's limits (5/min, 10/day, 150/month) make MCP evaluation
  possible but small by design; paid plans raise them (see API-REFERENCE.md).
