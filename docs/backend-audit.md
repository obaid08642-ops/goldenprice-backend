# Backend audit (read-only) — 2026-11-28

Scope: root `server.js` (1,314 lines, Express API), `db.js` / `neon.ts` (Neon Postgres),
`clients.js`, `catalog.js`, `plans.js`, `monthly.js`, `sources.js`, `endpoints.json`, `render.yaml`.
Method: full read of the route table and the handlers named below. No code was changed by this audit.

## What is already in place (verified in the code)

- **Health endpoints:** `GET /api/health` and `GET /api/status` both exist and return
  `{ok, ts, lastUpdate}`.
- **Admin auth:** admin routes (`/api/admin/backfill`, `/api/admin/set`, `/api/admin/status`,
  `/api/admin/refresh`, `/api/admin/cache/clear`) are gated by `okAdmin()` against
  `ADMIN_TOKEN`; there is deliberately no default token — admin is disabled until the
  variable is set.
- **Rate limiting:** a hand-rolled per-IP limiter (`limited()`) guards the public write
  endpoints — `/api/contact` (5/hour) and `/api/alerts` (10/hour) — and both also have a
  honeypot field. API clients are metered by plan in `clients.js`/`plans.js`.
- **Input validation:** public POST bodies are truncated with `clean()`, emails are checked
  against `EMAIL_RE`, alert symbols are whitelisted against `BY_SYM`, and numeric targets
  must be finite and positive. Invalid input returns 400 with a JSON error.
- **Storage:** `db.js` is a no-op without `DATABASE_URL`. Tables: `price_ticks`,
  `price_daily` (PK symbol+day), `contact_messages`, `api_keys`, `alerts`, `api_clients`.
  Indexes exist on `price_ticks(symbol, ts DESC)`, `alerts(sym) WHERE fired_at IS NULL`
  and `api_clients(status)`. Raw ticks are pruned after 30 days (`pruneTicks()`);
  `price_daily` is kept indefinitely by design (one row per symbol per day).
- **Caching headers:** some read endpoints set `Cache-Control` (`/api/history` 300s,
  `/api/rates` 300s, `/api/overview` 60s).
- **Errors:** DB-backed handlers catch and return JSON 500s (e.g. `{error: "db error"}`).

## Findings (for the small fix PRs that follow)

1. **`/api/status` adds nothing over `/api/health`.** It returns the same payload.
   Enrich it with `dbEnabled`, symbol count and cache age so monitors can tell a
   degraded instance from a healthy one. (Small PR.)
2. **Cache headers are inconsistent.** Most price GETs (`/api/gold`, `/api/silver`,
   `/api/metals`, `/api/energy`, `/api/fx`, `/api/crypto`) send no `Cache-Control`,
   although the underlying cache refreshes on a minutes cadence. A short shared
   max-age (60s) on read-only price GETs is safe and cuts origin load. (Small PR.)
3. **No global Express error handler.** Uncaught handler errors fall through to the
   Express default HTML error page, which leaks the framework and breaks API clients
   expecting JSON. Add a final JSON error middleware. (Small PR.)
4. **Rate limiting covers writes only.** Public GETs are unlimited; that is acceptable
   while responses are cached in memory, but the limiter should be extended to
   `/api/history` and `/api/ticks` (the two DB-backed reads) if traffic grows.
   Documented here; no change proposed yet.
5. **Schema lives only in `initDb()`.** There are no migration files. A reference DDL
   file under `db/migrations/` (mirroring `initDb`, never auto-run) is added with the
   fix PRs so a fresh database can be provisioned by hand.
6. **No automated tests for pricing/FX maths.** The conversions live inline in
   `server.js` handlers and are not importable in isolation. Recommendation: extract
   the pure conversion helpers into a small module and unit-test those; this is a
   refactor and is proposed, not done, in this pass.
7. **Backup/restore is undocumented.** The database is Neon Postgres: enable
   point-in-time recovery on the project, and restore = create a branch database from
   a timestamp and repoint `DATABASE_URL`. Noted in `docs/env.md`; the owner performs
   console steps.
8. **Outbound feeds:** prices are fetched from the providers listed in `sources.js`
   and `server.js` (metals.dev, Twelve Data, Alpha Vantage, exchangerate.host,
   Frankfurter, Resend for mail). No other outbound hosts were found. No secrets are
   committed; every key is read from an environment variable (see `docs/env.md`).

## Environment variables

Names only are documented in `docs/env.md`. No values appear in the repository.
