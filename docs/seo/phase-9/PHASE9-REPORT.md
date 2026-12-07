# Phase 9 — Agentic search, APIs & MCP (§9) — execution report

Executed + re-checked 2026-12-07 (overnight chain). Base: main `795c0570`.
Delta: 9 files, **+0 dist files** (combined staged tree stays 19,997/20,000).
State: **STAGED-READY** — delta committed locally on branch `muse/seo-phase9`
in `~/workspace/gp-wt-plan7`; complete push package at
`~/workspace/gp-growth/plan-exec/phase9-push/`. Nothing pushed (overnight
protocol: approval cards queue for the owner).

## Headline correction to the Phase 0 verdict

Phase 0 verdicted §9.3 **Missing** — that verdict was wrong. It searched the
old `gp-wt-mcp` worktree for MCP *files*; the implementation lives inside
`clients.js` on main: a stateless JSON-RPC `POST /mcp` with 5 tools behind
the same key gate as /v1 (verified in main's source at `795c0570` via
raw.githubusercontent and live: `POST /mcp` without a key → 401). §9.3 was
therefore **partially working**, not missing — 5 of the plan's 8 tools in
some form, partial validation, no per-tool audit log, no site-domain route,
no documentation. This phase completed it to the plan's full standard. The
Phase 0 audit's method note stands corrected here; its §9.1/§9.2 "verified
working" verdicts were re-verified and hold.

## §9.1 Public data API — CLOSED (verified + completed)

Capability-by-capability against the plan's list, code + live verified:

| Capability | Surface | Verdict |
|---|---|---|
| Asset lookup | `GET /v1/symbols` | ✓ (401 without key, live) |
| Current price | `GET /v1/overview` + **new `GET /v1/price/:sym`** | ✓ single-asset REST gap closed this phase, with `?currency=` / `?unit=` conversions |
| Historical price | `GET /v1/chart/:sym` | ✓ daily rows, days/points windowing |
| Currency conversion | `GET /v1/rates` (166 currencies) + computed conversion in `/v1/price` and MCP | ✓ |
| Unit conversion | catalogue unit factors (`catalog.js`) — **no API surface existed** | ✓ shipped via `/v1/price?unit=` + MCP `convert_units` / `get_price(unit=)`, using the website's own factors |
| Market information | kinds/categories via `/v1/symbols` + `/v1/plans` | ✓ at the API's design scope; trading hours remain a website surface (Phase 4's spec block) — disposition recorded, not silently dropped |
| Source metadata | `src` on every price item · keyless `/api/freshness` · MCP `get_source` | ✓ (richer per-asset registry is Phase 5's staged `/api/sources` — post-merge deepening, see carries) |
| Timestamp | `updated` + per-item `t` (epoch ms) | ✓ |
| Data freshness status | per-item `stale` + `t` · plan `freshnessSec` · MCP `get_freshness` | ✓ |

`/v1/plans` live 200 · `/v1/symbols` live 401-without-key · both re-checked
2026-12-07. The Local-plan endpoints (`/v1/local`, `/v1/local/:cc`) were
found live in code but **absent from the OpenAPI spec** — added (§9.2).

## §9.2 API design — CLOSED (documented + spec completed)

- **API-REFERENCE.md** (this directory) now documents all nine required
  points against the code: authentication, rate limits (the full plan
  table + the `X-RateLimit-*` headers + restart-proof counters), errors
  (REST `{error}` shape + status map; MCP JSON-RPC codes), pagination
  (bounded-complete lists + history windowing, by design), data units
  (canonical unit per kind + the `unit` field semantics), timestamps
  (epoch ms; history = ISO dates), versioning (path version, additive-only
  within v1, /v2 rule, MCP serverInfo versioning), availability (no SLA;
  freshness ≠ uptime; status page + keyless transparency endpoints),
  licensing (plan terms; upstream audit explicitly left to Phase 11's P11).
- **OpenAPI spec completed** (`web/src/pages/openapi.json.ts`): added
  `/v1/price/{symbol}`, `/v1/local`, `/v1/local/{country}` and `/mcp` paths,
  `PriceItem.unit` and `Overview.updated` schema fields. Built spec verified
  in dist: 13 paths. ⚠️ **Overlap flag:** Phase 5's staged delta also
  modifies this file ("OpenAPI aligned") — merge Phase 5 first, then
  re-diff this phase's hunks (2 schema properties + 4 paths; no shared
  lines with Phase 5's data-model fields expected, but the re-diff is owed).
- The developer page already carried auth/plans/quickstart (verified);
  its MCP section is a named carry (the file sits inside Phase 6's staged
  delta — see carries).

## §9.3 MCP — CLOSED (built to the plan's full tool set + security list)

The existing endpoint was extended, not replaced — wire shape, error style
and the 5 original tools are backward compatible.

- **Tools: 11** (catalogue in `mcp-tools.js` `TOOL_DEFS`, the single source
  for tools/list + validation + docs): `list_symbols`, **`search_assets`**,
  `get_prices`, `get_price` (**+ optional `currency` / `unit` conversions**),
  `get_history`, `get_rates`, **`convert_currency`**, **`convert_units`**,
  **`compare_assets`**, **`get_source`**, **`get_freshness`** — the plan's
  eight potential tools all exist (search ✓ current ✓ historical ✓ unit
  conversion ✓ currency conversion ✓ compare ✓ data source ✓ freshness ✓).
- **Security requirements, one by one:** read-only by default ✓ (every tool
  annotated `readOnlyHint`; the helper module contains no write path) ·
  authentication ✓ (the shared `requireKey` gate runs before dispatch,
  including for `initialize`/`tools/list`) · rate limiting ✓ (same
  per-minute/day/month plan limits; one JSON-RPC request = one hit) ·
  input validation ✓ (**new:** every call validated against the advertised
  schema — required fields, types, patterns, ranges, array bounds; unknown
  arguments rejected) · audit logs ✓ (**new:** one structured
  `{mcp_audit, client, tool, ms, ok}` line per tools/call; key and argument
  values never logged; persistent per-client totals via the shared gate) ·
  no arbitrary database access ✓ (handlers read only the overview/rates
  in-memory surfaces + the chart endpoint's history reader) · no admin
  functions ✓ · no private credentials in responses ✓.
- **Discovery:** `initialize` now returns usage `instructions` and
  serverInfo 1.1.0 · **new Pages Function `web/functions/mcp.js`** proxies
  `/mcp` on the site domain (live check pre-phase: `radarprice.org/mcp`
  answered 405 — no route existed; post-deploy it reaches the backend gate)
  · **`server.json`** (repo root) carries the official MCP-registry
  metadata for `io.github.obaid08642-ops/radar-price` · **MCP-GUIDE.md**
  (this directory) documents endpoint, auth, client config, the tool table
  and the security model.
- **Verification:** the mounted handler was integration-tested offline
  against stubbed DB/data surfaces — gate 401, initialize, tools/list = 11,
  every tool called with correct math (GOLD $4,000/oz → €115.74/gram at
  0.9 EUR/USD), validation rejects unknown args (`-32602`), unknown
  tool/symbol rejected, REST `/v1/price` 200/404 shapes. 9 new unit tests
  for the pure helpers (`tests/mcp-tools.test.mjs`).

## Gates (final tree = main 795c0570 + this delta only)

- `node --test tests/*.test.mjs` — **52/52** (43 mygold-math + 9 mcp-tools).
  (Bare `node --test tests/` fails identically on the unmodified Phase 8
  tree — a pre-existing Node invocation quirk on this box, not a regression.)
- Integration battery above: all green.
- `npm run check` — exit 0 (retail · costs · datasets · i18n 97/97 · seo ·
  wiring · kw2 11,332/56,770).
- Full build — `[build] Complete!`, post-steps OK (check-card-domain,
  world-redirects; indexnow self-skipped locally), **dist 19,946 files =
  the base's own count → Phase 9 delta +0**; combined staged tree
  19,997/20,000, headroom 3, unchanged.
- Live re-checks: `/v1/plans` 200 · `/v1/symbols` 401 · backend `/mcp` 401
  (gate live) · site `/mcp` 405 (route ships with this phase's Function).

## Named carries out of Phase 9

1. **Developer-page MCP section + llms.txt mention** — post-merge
   follow-up: `developers.astro` is inside Phase 6's staged delta and
   `llms.txt.ts` inside Phase 8's; adding MCP there now would stack
   conflicts. Small, mechanical, §16 checklist.
2. **MCP registry submission** — `server.json` is authored and valid; the
   actual publish to the official registry needs the owner's
   GitHub-authenticated registry flow (owner action, morning list).
3. **get_source / get_freshness deepening** — after Phase 5 merges, its
   `/api/sources` registry and status taxonomy can enrich both tools
   (extension path, not a gap in this phase's standard).
4. **Upstream data-licensing audit** — Phase 11's P11 item; §9.2's
   licensing section records the customer-facing position only.
5. **Overlap/re-diff:** `openapi.json.ts` — Phase 5 before Phase 9 (or
   re-diff). All other Phase 9 files appear in no Phase 4–8 manifest:
   zero overlap (`clients.js`, `mcp-tools.js`, `tests/mcp-tools.test.mjs`,
   `web/functions/mcp.js`, `server.json`, `docs/seo/phase-9/*`).

## Re-check outcome

§9.1–§9.3 re-walked item by item against the spec text and the Phase 0
verdicts (one verdict corrected with evidence, above). Nothing reduced:
the phase's only genuinely new build grew from "evaluate an MCP server"
to a completed, hardened, documented one, because the evaluation found a
partial implementation already in production whose completion *is* the
phase's work.
