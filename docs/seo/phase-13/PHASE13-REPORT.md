# Phase 13 — Analytics, monitoring & AI citation measurement (§13): execution report

**Date:** 2026-12-07 · **Base:** main `795c0570` (fresh-read at
start) · **Delta:** 4 code files (1 new) + 5 docs, all under
`web/src/scripts/` and `docs/seo/phase-13/` · **Companion record
(workspace, not in this PR):** `gp-growth/MONITORING-RECORD.md`,
opened this phase. **Mid-flight merge:** PR #386 (Phase 3) merged
while this phase executed — main moved `795c0570` → `b710ae5c`; the
merge's entire delta is its 4 Phase 3 docs, re-diffed against this
phase's 9 files: **zero intersection**, so the delta applies
identically onto the new main and no rebase was needed.

Phase 0 verdicts entering the phase: §13.1 partial · §13.2 partial
(gap 6.1) · §13.3 partial (gap 4.4) · §13.4 requires-external
(gap 1.15) · §13.5 partial (gap 6.2) · §13.1 completion owner items
(gap 6.5).

## Per-item tally

- **§13.1 Core analytics — CLOSED agent-side; owner items named.**
  All nine plan systems validated against live evidence gathered this
  phase (full table in MONITORING-SYSTEM.md): Bing Webmaster
  re-validated end-to-end through the connector (both sites verified;
  both sitemap indexes Success — apex 51 / world 40 feed URLs); GA4
  validated in code (Base.astro: gtag + Consent Mode v2 + config) and
  in served HTML (apex gold page fetched today carries the tag);
  sitemap reports closed (Phase 7 + today's re-verification);
  indexing reports closed agent-side (Phase 7 census + IndexNow),
  console layer owner-bound. **Uptime monitoring did not exist —
  built:** daily cron `radar-price-uptime-daily` (8 surfaces incl.
  `/api/health` + `/api/overview` plausibility; first run
  2026-12-08) logging to the monitoring record, with the
  minute-level external monitor named as the owner upgrade. Server
  logs = Render dashboard (owner); CDN logs = blocked (below).
  Owner items carried to §16: GA4 retention → 14 months · GSC API
  activation · Cloudflare token re-issue · CrUX field reads.
- **§13.2 Search performance — CLOSED as a standing system (gap
  6.1).** The sliced report now exists as a defined, operating
  instrument (SEARCH-PERFORMANCE-REPORT.md): all 8 dimensions derived
  mechanically from the URL taxonomy, all 9 metrics mapped to
  sources, weekly pull + monthly dimension review, rows accumulating
  in MONITORING-RECORD §A. First entries recorded today: Bing
  `GetQueryStats` **tested live — empty set** (the method works; the
  site has earned no Bing impressions yet, consistent with zero
  indexation); Bing `GetKeywordStats` tested live with real demand
  data (keyword lane's input, not this series); GSC + GA4 slices
  owner-bound until their APIs connect — no figures invented.
- **§13.3 AI visibility — CLOSED agent-side; the first reading is
  date-gated (gap 4.4 carry executed).** The §8.1 panel extension is
  executed in the panel doc + the cron body: **Claude + Grok** on
  every ChatGPT prompt, **Google AI Mode** on the English prompts
  (grid 65 → 101 rows/week); **Price check** is now a structured
  field (correct / stale / wrong / no price); **share of citations**
  and **citation stability** defined as weekly per-engine metrics;
  **referral visits** defined as the monthly GA4 read (panel §7).
  All eight plan measures map 1:1 (AI-VISIBILITY-PROGRAMME.md).
  **Named date-gated remainder:** the first real reading is due
  **2026-12-10** and is NOT recorded here — nothing fabricated; the
  cron runs the extended grid and the series starts then.
- **§13.4 Crawler logs — CLOSED as far as access allows; the block
  is named (gap 1.15).** The standing procedure is written
  (MONITORING-SYSTEM.md): Cloudflare is the only log source that
  sees page crawls (static Pages; the backend never sees them);
  the eight plan fields per crawler; verification against official
  IP ranges, never UA strings (§8.7 rule); the 4-step first-pass
  procedure for the week access exists. Access layer verified
  (Phase 0's 12-UA live fetch + robots re-verified in Phases 7–8).
  **Log metrics themselves are blocked**: the owner deleted the
  Cloudflare API token (401) — carried to §16 as an owner item.
  Not simulated, not estimated.
- **§13.5 User behaviour — CLOSED (gap 6.2).** The behaviour suite
  is built (BEHAVIOUR-SUITE.md): before this phase the codebase
  contained **zero** GA4 custom events; now a single governed layer
  (`web/src/scripts/analytics.ts`, the only `gtag('event')` caller)
  instruments unit switching, currency switching, converter +
  six calculators (once-per-page usage), chart range/type/
  fullscreen, the compare tool, watchlist add/remove, My Gold
  holdings, email + push alert creation, sharing, and on-site
  search — success-path only, product dimensions only, no typed
  values (GA4's standard `search_term` the sole exception).
  Landing engagement, return visits and search-to-click are
  defined as the GA4/GSC reads they natively are. **Feedback
  dispositioned by name:** no in-product feedback surface exists
  (grep-verified); the channel is the support inbox (owner-read);
  a widget is a product decision, not instrumentation — no metric
  invented.

## Carries — dispositioned explicitly

- **(a) §8.1 panel extension + first reading:** extension EXECUTED
  (panel doc + cron body, above); the **2026-12-10 first real
  reading is a named date-gated remainder** — it lands via the
  weekly cron; §16 confirms it ran on the extended grid. No reading
  fabricated.
- **(b) Phase 11 measurement framework:** ADOPTED as this phase's
  social-series contract. MONITORING-RECORD §B opened under its
  rules: Telegram + WhatsApp are live but **untagged**, so their
  state reads "untagged — no series" (the framework's own wording),
  and their baseline clocks start at the UTM pass — a data-lane
  build item from Phase 11's report, **not** Phase 13 code;
  dispositioned here so the dependency is explicit. The weekly
  series operates from the monitoring record from now on.
- **(c) Phase 12 owner-console baselines:** RECORDED as owner-bound
  inputs in MONITORING-RECORD §D with the exact named screens —
  Play Console → Grow users → **Ratings and reviews** · Quality →
  **Android vitals** (crash/ANR) · **Statistics** (retention +
  store-listing conversion). No public figure exists for a
  2026-12-05 listing; **none was invented**. They enter the series
  when the owner supplies the first reads.

## Extensions beyond the plan text

1. **Uptime monitoring built, not just validated** — §13.1 lists it
   among systems to integrate; none existed, so the phase built the
   agent-side instrument (daily cron + record) and named the
   owner-grade upgrade instead of marking the row "missing".
2. **Price correctness made structural** — §13.3 names correctness
   of cited prices as a measure; the panel held it only as
   free-text. It is now a graded field with a defined comparison
   (vs our live price at run time).
3. **The monitoring record itself** — one standing file where every
   §13 series lands (search, social, AI referral, app, uptime,
   CWV), so Phase 16 audits observations, not intentions.

## Gates (final tree)

- `npm run check` exit 0 — retail · costs · datasets · i18n 97/97 ·
  seo · wiring (215 countries, 97 languages) · kw2 safety
  11,332/56,770 unchanged.
- Full build `[build] Complete!` — 19,687 pages, dist **19,947**;
  post-steps OK (check-card-domain · world-redirects · indexnow
  self-skips locally).
- Dist-verified: the event names are present in the built bundles —
  `unit_switch` + `calculator_use` in the AssetPage chunk,
  `holding_add` in the my-gold chunk, `chart_fullscreen` in the
  chart chunk.
- Live verifications dated 2026-12-07: Bing `GetUserSites` /
  `GetFeeds` ×2 / `GetQueryStats` / `GetKeywordStats` all answered
  through the connector; apex `/en/eg/gold/` fetched with the GA4
  tag present; panel cron verified enabled and its body updated;
  uptime cron created (first run 2026-12-08).

## Cap arithmetic

Delta = 9 repo files: 4 TypeScript sources (1 new + 3 edited) and
5 new docs (documentation is not build output). The sources bundle
into the existing JS chunks **plus one new shared chunk**
(`analytics.*.js`, 181 B — Vite splits the module because three
entries import it), so **dist impact = +1 file** (19,947 vs the
19,946 main reference) → combined Phase 4–13 staged tree =
**19,998/20,000, headroom 2**. Within the cap, stated plainly
(Phase 8's +1 ai.txt is the precedent); the build-to-build count
fluctuates by far more than this (Phase 3 census), and the
structural-headroom programme remains the real fix. No page-adding
work exists in §13 and nothing was shrunk for cap reasons.

## Overlaps

**Zero.** `analytics.ts` (new), `live.ts`, `chart.ts`, `mygold.ts`
appear in no Phase 4–12 manifest (all manifests checked) and not in
PR #386's file list (its 4 Phase 3 docs — merged mid-flight, see
the header note); `docs/seo/phase-13/` is a new directory. No
merge-order constraint from this phase. The workspace-side changes
(panel doc, panel cron body, uptime cron, monitoring record, Bing
connector doc) are operational assets, not repo files — they take
effect immediately and are not part of the PR.
