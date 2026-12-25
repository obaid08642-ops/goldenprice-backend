# Radar Price Backend

Backend for Radar Price (https://radarprice.org): live and historical
prices for gold, silver, platinum-group and industrial metals, energy,
agriculture, cryptocurrencies, stocks, indices and 166 currencies,
served to the website, the key-gated `/v1` API and the MCP endpoint.

Upstream data providers are never named in any public surface (owner
rule, 2026-12-10): API payloads carry neutral source values only
(`src: "radarprice"`, `provider: "Radar Price"`), and the source shown
to users is the Radar Price database («المصدر: قاعدة بيانات رادار
الأسعار»). Local administered/board prices keep their publisher name
and date — that is the price-setter's identity, not our upstream.

- In-memory price cache with validated write gates, daily history in
  our own database, and an admin panel for manual overrides.
- Admin UI: `public/admin.html` (served at `/admin.html`; nothing else
  in the repo is served statically).

## Public surfaces (discovery)
Radar Price covers 157 assets and 166 currencies, presented in local
currency for 215 countries in 97 languages, with verified local fuel
prices (official source and effective date per country).

- Website: https://radarprice.org
- Developer docs: https://radarprice.org/en/developers/
- OpenAPI specification: https://api.radarprice.org/openapi.json
  (same generated document at https://radarprice.org/openapi.json)
- APIs.json: https://radarprice.org/apis.json
- API catalog (RFC 9727): https://radarprice.org/.well-known/api-catalog
- Embeddable widgets: https://radarprice.org/en/widget/

Prices are indicative and may be delayed. Data-use and redistribution
terms are confirmed in writing per use case; no open-data or
commercial licence is granted by a free API key alone.

## Deploy
1) Create a web service connected to this repo.
2) Build command: (none) — dependencies install from `package.json`.
3) Start command: `node server.js`
4) Environment: `PORT`, `ADMIN_TOKEN` (a strong secret), `DATABASE_URL`,
   and the upstream API keys configured in the deployment environment
   (never committed).

## Endpoints
- `/api/overview` — every catalog price with status/freshness model
- `/api/freshness`, `/api/status`, `/api/health`
- `/api/sources` — per-asset Radar Price source registry (neutral)
- `/api/rates` — 166 currency rates against USD
- `/api/gold`, `/api/silver`, `/api/crypto`, `/api/metals`, `/api/energy`
- `/v1/*` and `/mcp` — key-gated API for developers and AI agents
  (see https://radarprice.org/en/developers/ and `/openapi.json`)
- Admin (header `x-admin-token`):
  - `POST /api/admin/set`  body: `{symbol, price, unit, force}`
  - `POST /api/admin/refresh`

## Notes
- Prices are indicative and may be delayed; every payload carries its
  update time and data status.
- Manual entries are flagged stale after 48h.
- Optional email alerts for missing/stale prices are configured via
  environment variables in the deployment.
