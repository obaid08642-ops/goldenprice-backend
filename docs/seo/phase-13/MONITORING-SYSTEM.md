# Phase 13 — Monitoring system: validation of the nine §13.1 systems + the §13.4 crawler-log procedure

**Date:** 2026-12-07 · **Base:** main `795c0570` · §13.1 asks to
*integrate and validate* nine systems. Each is verdicted below against
evidence gathered in this phase (live calls and fetches dated
2026-12-07), not against the Phase 0 notes. The standing record these
systems feed is `gp-growth/MONITORING-RECORD.md`.

## §13.1 — Validation table

| System | Verdict | Evidence (2026-12-07) | Remaining gap |
|---|---|---|---|
| Google Search Console | **Integrated; data owner-bound** | Domain property verified (covers apex + world); sitemap/Pages/Crawl-stats screens named in the Phase 0 baseline | Search Console **API not activated** (owner key chain, FREE-API-GUIDE order) → performance data is an owner console read until then; world-sitemap submission retry also owner-bound (§7.4 remainder → §16) |
| Bing Webmaster Tools | **Integrated + re-validated live** | Connector calls today: `GetUserSites` — both hosts present, `IsVerified: true` · `GetFeeds` — both sitemap indexes **Success** (apex 51 feed URLs, world 40) · stats methods tested (see SEARCH-PERFORMANCE-REPORT.md) | None agent-side |
| Analytics platform (GA4) | **Integrated + validated in code and live HTML** | `Base.astro` on main: gtag bootstrap + Consent Mode v2 (denied-by-default EEA/UK/CH, `wait_for_update`, CMP update path) + `gtag('config', 'G-VHDQWFSFRM')`, skipped inside Capacitor by design · served apex `/en/eg/gold/` fetched today carries the gtag.js tag with the same ID | Data **retention → 14 months** is an owner console setting (gap 6.5 → §16) · GA4 Data API not connected (owner key chain) |
| Server logs | **Owner-bound (Render dashboard)** | The backend runs on Render; its logs live in the Render dashboard, which no agent credential reaches. In-product signals on main today: `GET /api/health`, token-gated `/api/admin/status` | Staged phases strengthen this layer when they merge (Phase 5's `[freshness-alert]` log lines + Phase 9's MCP audit log are structured log signals by design). No agent-side log pipeline exists today — stated plainly, not papered over |
| CDN logs | **BLOCKED — owner access** | Cloudflare API token was deleted by the owner; the API returns 401 (Phase 0 finding, unchanged) | All CDN-log analysis (§13.4) waits on a re-issued token or owner dashboard reads (gap 1.15 → §16) |
| Uptime monitoring | **Did not exist → BUILT this phase** | No monitor existed anywhere in the stack (repo + workspace grep). Built agent-side: daily cron `radar-price-uptime-daily` (07:15 Riyadh, first run 2026-12-08) fetching 8 surfaces — apex home + gold, world home + gold, both sitemap indexes, `/api/health`, `/api/overview` (200 + plausible ~157-symbol payload) — appending one dated line per day to MONITORING-RECORD §E and reporting any failure prominently | Minute-level alerting is an **owner upgrade**: an external monitor (e.g. UptimeRobot free tier) on an owner account. The daily sweep is detection + record, not a pager — stated as such |
| Core Web Vitals reporting | **Instrument stands; one residual open** | Lab sweep harness `plan-exec/cwv-run.sh` (Lighthouse mobile, both hosts × page classes) is the standing instrument; last full run 2026-12-07 03:25 (Phase 1 §1.9 watch) | §1.9 residual: the CWV fix is live on world only — apex still serves the pre-fix build after two successful cadence runs; closure = owner's manual apex deploy + re-sweep (§16). **Field data (CrUX/INP):** no Google API key connected → field reads are owner PageSpeed Insights runs until the key chain lands; lab TBT is the recorded proxy and is never labelled INP (INP is a field-only metric) |
| Indexing reports | **Agent-side layer closed; console layer owner-bound** | Agent-side: Phase 7's census (32,718 sitemap URLs, 0 missing, 0 sitemap'd-noindex) + IndexNow diff submissions + Bing feed status re-verified today | GSC Pages / Crawl-stats reports are owner screens (named in the Phase 0 baseline). The per-pattern indexation audit due ~2026-12-16 stands as scheduled |
| Sitemap reports | **Closed** | Phase 7 closed the system (honest lastmod, census, IndexNow hardening); Bing side re-verified today via `GetFeeds` (both Success) | GSC sitemaps screen: world-index submission retry owner-bound (§7.4 → §16) |

## §13.4 — Crawler logs: the standing procedure + today's state

The plan's fields per crawler: **request count · requested URLs ·
response status · response time · crawl frequency · blocked requests ·
errors · IP verification where appropriate**, with legitimate crawlers
distinguished from spoofed User-Agent traffic.

**Why Cloudflare is the only source:** the site is static Cloudflare
Pages output — page crawls never touch the Render backend, so the
backend's logs cannot see them. CDN logs are therefore not one option
among several; they are the whole §13.4 data layer, and they are
blocked by the deleted token (above).

**What is verified today (agent-side):**

- Crawler *access*: Phase 0's live fetch — 12 crawler user-agents, all
  200, prices server-rendered; robots.txt allow-all re-verified live on
  both hosts in Phases 7–8 (21 named AI agents + all search crawlers,
  no Disallow).
- The verification rule is fixed (§8.7): a crawler claim is verified
  against the operator's **official IP ranges** (Google, Bing, OpenAI
  publish theirs), never against the UA string — a request claiming a
  crawler UA from outside its ranges is recorded as spoofed.

**First-pass procedure (executes the week log access exists):**

1. Pull 7 days of Cloudflare HTTP logs for both hosts.
2. Filter to known crawler UAs (search + AI, per the robots.txt named
   set); verify each crawler's IPs against its official ranges; split
   verified vs spoofed.
3. Tabulate the eight plan fields per crawler (verified set only;
   spoofed volume reported separately, as its own line).
4. Append the table to the monitoring record as its crawler section;
   repeat monthly, and after any robots.txt change.

**Partial coverage that exists today:** Bingbot's crawl behaviour is
visible in the Bing Webmaster console (owner read); the API exposes no
crawl-log method — tested methods are the stats pair in
SEARCH-PERFORMANCE-REPORT.md. No other engine offers an agent-reachable
crawl feed. The §13.4 verdict is therefore: **procedure built and
access-layer verified; log metrics blocked on owner access (gap 1.15),
carried to §16 — not simulated, not estimated.**
