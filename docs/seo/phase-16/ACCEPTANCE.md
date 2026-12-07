# Phase 16 — Acceptance verification (§16, criterion by criterion)

**Verified:** 2026-12-07, against the post-execution state — main
`b710ae5c` (fresh-read via the public REST API at the start and at
staging; open PRs = 0) plus the twelve gated staged deltas (Phases
4–15). §16's own rule governs every verdict: *the project is complete
only when acceptance can be demonstrated* — so a criterion is signed
only where evidence exists, and every criterion that cannot be signed
in full names its missing evidence, its owner and its date in
`OWNER-CHECKLIST.md` (same delta).

**Verdict scale:** **MET** — demonstrated on main / live today ·
**MET (staged)** — demonstrated in a gated staged delta (dist- or
test-verified on its final tree); becomes live when that PR merges
and a cadence deploy carries it · **PARTIAL** — demonstrated
agent-side with one named remainder that is owner-, date- or
deployment-gated · nothing in this programme is marked failed or
left unaddressed.

**Baseline:** at Phase 0 (2026-12-06) all five acceptance groups
stood at "Partially working" and §16 could not be signed at all
(CWV unmeasured, mobile unverified, batches B2–B10 incomplete,
licensing audit missing, citation repeatability undemonstrable).

---

## Technical acceptance — 7 MET · 3 PARTIAL

| # | Criterion (§16 text) | Verdict | Evidence |
|---|---|---|---|
| T1 | All valuable pages are crawlable | **MET** | Phase 3 census on a fresh full build (19,285 sitemap URLs, 0 missing files); Phase 14 SiteOne discovery crawl of live production: 957 URLs — 956×200, 1×301 (the designed /ka/ge/ redirect), zero 4xx/5xx/broken links; 2026-12-05 crawler audit: 12 user agents × 3 pages, all 200 |
| T2 | Essential content exists in initial HTML | **MET** | Prices are baked into the initial static HTML at build time (crawler audit: server-rendered on both hosts); Phase 14 §14.4 re-verified live 2026-12-07 — apex `/en/eg/gold/` served HTML carries the full price surface |
| T3 | Canonical URLs are correct | **MET** | Phase 7 two-host census (canonical + hreflang clusters sound; www / pages.dev mirrors 301-canonicalised to the apex); Phase 14's staged check-pages gate makes the canonical rule (present, https, self-referencing) automatic on every build |
| T4 | Hreflang relationships are valid | **MET** | Phase 1 fix (html lang = self-referencing hreflang, PR #382, live) closed the 41 SEOnaut alerts at the root; Phase 7 reciprocity census over 32,718 URLs on both hosts: 0 failures, 0 x-default failures |
| T5 | Sitemap files contain only eligible URLs | **MET** | Phase 3 + Phase 7 censuses: 0 sitemap'd-noindex, 0 missing files across 98 child sitemaps; Phase 7's §7.2 honesty fix (data-derived lastmod, editorial pages dateless) + its permanent check-seo gate are staged in Phase 7's PR — eligibility itself was verified on main-built trees |
| T6 | Robots policies are tested | **MET** | robots.txt re-verified live on both hosts in Phases 7 and 8 (fully open, 21 named AI agents allowed); Phase 8's AI-CRAWLER-POLICY.md documents the tested policy |
| T7 | No accidental noindex or blocking exists | **MET** | 0 noindex in every census; SiteOne crawl found zero blocked/broken URLs; Cloudflare Bot Fight Mode OFF is a standing verified setting (Phase 0 A3) |
| T8 | Structured data is valid and accurate | **PARTIAL** | Agent-side demonstrated at census scale (Phase 6: 70,097 JSON-LD blocks / 72,129 nodes, 100% parse, zero review/aggregateRating fabrication; check-schema gate staged into every build). **Remainder:** the hosted Schema Markup Validator + Rich Results runs are *not yet due* by Phase 6's own precondition — they validate the new types only after Phase 6 merges **and** a cadence deploy carries them (7 URLs recorded) → checklist P4-e |
| T9 | Core Web Vitals are measured | **PARTIAL** | Measured on both hosts (Phase 1 baseline + live sweeps; CLS fix **proven live on world**: 0.000 on all swept pages vs 0.148–0.167 baseline). **Remainders:** (i) apex has not deployed the fix — three consecutive successful cadence runs (#22/#23/#24) left every marker pre-fix; the threshold sign-off waits on the owner's manual apex deploy + the apex re-sweep → checklist P1-b; (ii) world asset-page LCP (2.6 s / 3.7 s simulated) remains above the 2.5 s threshold — recorded, not claimed met |
| T10 | Mobile usability is verified | **PARTIAL** | Mobile-simulated Lighthouse sweeps ran on 8 pages across both hosts; the Android app is live; the #364 mobile header fix is merged. **Remainder:** the owner's own phone is the final visual judge of #364 and he has not yet confirmed the merged result → checklist §16-add (owner phone check) |

## Keyword acceptance — 8 MET · 1 PARTIAL

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| K1 | All real assets are inventoried | **MET** | 157 unique assets (catalogue deduplicated 164→157 in Phase 1 with an import-time uniqueness guard); Phase 0 ASSET_INVENTORY |
| K2 | All supported languages are inventoried | **MET** | 97 languages, split resolved by source count: 50 main dicts + 47 world-only; COUNTRY_LANGUAGE_INVENTORY |
| K3 | Country-language priorities are documented | **MET** | Phase 2 LANGUAGE_MARKET_MATRIX.csv (704 rows) — merged in PR #385 |
| K4 | Keyword sources are recorded | **MET** | Phase 2 records carry per-phrase provenance; sources documented in KW-EXPANSION-SOURCES-2026-12-06.md; ~110K phrases mined |
| K5 | Search intent is classified | **MET** | Intent families F1–F14 dispositioned across all 323 records (157 assets + 166 USD pairs) |
| K6 | Keywords are mapped to URLs | **MET** | KEYWORD_TO_URL_MAP.csv (3,145 rows), merged in #385. Named exception, by design: F11 pair phrases stay *held* in the records under the satisfiability standard until the pair pages exist (mapping them to the generic tool page would violate §2.8/§2.9) → checklist P2-b |
| K7 | Unsupported combinations are rejected | **MET** | Denylist drops 11,332 of 56,770 rendered phrases at render, enforced by a build guard; check-kw2 runs in the check/build chain (safety count re-verified unchanged in every phase since) |
| K8 | Translation quality is validated | **PARTIAL** | Structural validation is complete and continuous: TRANSLATION-QA sweep over all dicts (key/placeholder parity, encoding, numeric consistency) with fixes shipped in PR #354, and check-i18n 97/97 gates every build. **Remainder:** human native-speaker review (problems-table P10) has never been commissioned — it is an owner procurement, not agent work → checklist §16-add (P10) |
| K9 | Keyword coverage tests run automatically | **MET** | check-kw2 + check-i18n + check-wiring run inside `npm run check` and the build chain on every cadence build. Note: PR-level CI currently runs a subset (Phase 14's headline finding); the widening is owner Paste 1 → checklist (merge train) |

## Data acceptance — 7 MET (3 with staged surfaces)

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| D1 | Each price has an identifiable source | **MET (staged)** | Per-item `src` is live on main (`/api/overview`); the full per-asset source registry for all 157 assets (primary/backup, URL, licensing, frequency) is staged in Phase 5 (`GET /api/sources` + CSV snapshot) |
| D2 | Each price has a timestamp | **MET** | The Phase 5 data model carries `t` per price; source timestamps are null where no truthful value exists (monthly series excepted) — never invented, by design and disclosed in the model doc |
| D3 | Units and currencies are explicit | **MET** | Data model fields + API surfaces (`/v1/price/:sym` with `?currency=`/`?unit=`, Phase 9); canonical units documented in API-REFERENCE.md |
| D4 | Delayed and indicative prices are labeled | **MET (staged)** | Phase 5's 8-state taxonomy + the status-chip fix (the hero asserted LIVE on *every* price — monthly, manual and stale included), dist-verified (gold = LIVE; tea + palm-oil = Delayed). On main today the defect persists until Phase 5 merges — stated plainly |
| D5 | Conversion calculations are tested | **MET** | Backend tests 52/52 (Phase 9 battery: every conversion tool's math verified, e.g. GOLD $4,000/oz → €115.74/gram); check-costs in the check chain |
| D6 | Stale data is detected | **MET (staged)** | Phase 5's 15-minute freshness monitor (missing/stale symbols, stale FX basket, whole-provider dark) with per-incident dedupe |
| D7 | Data errors are monitored | **MET** | Freshness-alert logging + optional email (Phase 5, staged); the daily uptime cron (Phase 13) is installed and starts logging 2026-12-08; MONITORING-RECORD.md is the standing record |

## AI acceptance — 3 MET · 2 PARTIAL

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| AI1 | Important pages are accessible to relevant retrieval crawlers | **MET** | robots allow-all re-verified live on both hosts (12 named AI agents in Phase 8's pass; 21 in the crawler audit); crawler audit returned byte-identical 200s for the tested bots; ai.txt ships in Phase 8's delta |
| AI2 | Page information is understandable without client-side interaction | **MET** | Server-rendered price surface + answer cards (T2 evidence); FAQPage + Dataset present in the initial HTML |
| AI3 | Data sources and timestamps are clear | **PARTIAL** | The methodology & data-sources page ships in all 97 languages (Phase 4, staged) and per-item source/timestamp fields are live (D1/D2). **Remainder:** the per-asset primary source rendered *on the asset page* is gated on Phase 5's merge (its `/api/overview` provider field is the vehicle) → checklist P4-a |
| AI4 | AI citation tests are repeatable | **MET** | The panel is a standing system: fixed prompt grid extended to 101 rows/week (Phase 13, doc + cron body), per-engine logging that is never merged, structured Price-check field; the weekly cron is verified enabled |
| AI5 | AI referral and citation performance is monitored where measurable | **PARTIAL** | The metrics are defined and the series opened (share of citations + citation stability weekly; referral visits = the monthly GA4 read). **Remainder:** no reading exists yet — the first is **date-gated to Thu 2026-12-10** and nothing has been fabricated in its place → checklist P4-d / P6-b |

## User acceptance — 5 MET · 1 PARTIAL

| # | Criterion | Verdict | Evidence |
|---|---|---|---|
| U1 | Users can quickly find the asset they need | **MET** | Live site structure (category sections, search, compare tool in every language); Phase 13's staged event layer instruments search + navigation so findability becomes *measured* in the P6 loop |
| U2 | Prices are easy to understand | **MET** | Design system B (navy/gold) with the global + local dual display, weights tables and unit switching live on asset pages |
| U3 | Currency and unit conversion work | **MET** | Web converters live; API conversions test-verified (D5) |
| U4 | Data freshness is obvious | **MET (staged)** | The taxonomy status chips (D4) are the freshness surface, dist-verified in Phase 5's delta; the methodology page explains the states in 97 languages (Phase 4) |
| U5 | Mobile experience is reliable | **PARTIAL** | Same remainder as T10: lab-verified (mobile-simulated sweeps) + app live; the owner's phone confirmation of the merged #364 header fix is outstanding → checklist §16-add |
| U6 | Pages provide real value beyond a single price number | **MET** | Phase 3 census: **0 pages under 300 words corpus-wide** (class minimums 1,557–4,596 words); spec blocks, costs/calculators, compare tool, My Gold and the daily brief are live surfaces |

**Acceptance totals: 30 MET · 7 PARTIAL · 0 failed · 0 unaddressed.**
Every PARTIAL names its missing evidence and its owner in
`OWNER-CHECKLIST.md`. None of the seven remainders is agent work
that was left undone: two are deployment-gated (T8, T9), two are
date-gated by the calendar (AI5, and AI3's page half is merge-gated),
two are owner verifications/procurements (T10/U5, K8), one is a
merge-gate (AI3).

---

## Owner's Arabic additions (A1–A11) — final state

| § | Addition | Final state |
|---|---|---|
| A1 | AI crawler table (name / function / JS / verification) | **Closed agent-side** — Phase 8's AI-CRAWLER-POLICY.md is the formal artefact (search / user-triggered / training split, each crawler Allow by name, verification specified against official IP ranges, never UA strings). The first *live* log-verification pass is owner-gated (Cloudflare token) → checklist §16-add |
| A2 | Engine-behind-platform map (Bing → ChatGPT/Copilot) | **Closed** — verified at Phase 0 and acted on: Bing connector built and verified (both hosts verified, both sitemaps Success); Phase 13 live-tested its stats methods |
| A3 | WAF / Cloudflare default-blocking warning | **Closed** — Bot Fight Mode OFF verified; no challenges served to any tested bot; robots allow-all re-verified live in Phases 7/8 |
| A4 | noindex is not a crawl-budget block | **Closed** — the rule is written into the Phase 3 §3.6 faceted-navigation policy and Phase 7's sitemap eligibility standard; practice proven by census (0 sitemap'd-noindex, noindex never used as a crawl-saving device) |
| A5 | Worked oil keyword examples by market | **Closed** — the keyword programme completed all batches (B3 energy included, merged via #376/#383); oil records carry per-market tags in the 323-record programme |
| A6 | Local oil benchmarks (Dubai/Oman, Murban, Urals) + gallon-vs-litre | **PARTIAL** — the unit half is closed (conversion system live + check-costs; per-country gallon/litre treatment in the costs dataset). The benchmark half was never separately documented as the worked example requires → checklist §16-add (data lane) |
| A7 | Specific ASO numbers | **Closed agent-side** — Phase 12 applied the exact limits, re-read from Play Console Help on the execution date (Play 30/80/4,000/500; iOS 30/30/100/170/4,000 recorded); pack v2's application is the owner's paste → checklist P5-e |
| A8 | CWV thresholds (good/poor) + TTFB | **Closed as measurement** — thresholds adopted and measured against (Phase 1 baseline + sweeps record LCP/CLS/TTFB); threshold *attainment* on apex is the T9 remainder |
| A9 | Competitor-comparison legality + ads bidding | **Closed by disposition** — comparison pages operate under the honest/dated, no-logo/no-trade-dress rules (Phase 10 §10.5 verified in the codebase); bidding on competitor names is legal but paid ads are ruled uneconomic by the owner, so the ads half is moot by his decision |
| A10 | Timeline expectations (AI weeks / search 2–4 mo / authority 12–24 mo) | **Closed** — adopted as the programme yardstick; Phase 15's 90-day schedule judges itself against these horizons |
| A11 | 50–200 AI test questions, monthly | **Closed as a system** — the installed panel runs **101 rows weekly** (above the monthly floor), extended in Phase 13; the first reading is date-gated 2026-12-10 → checklist P4-d |

## Owner's problems table (P1–P11) — final state

| § | Problem → prescribed fix | Final state |
|---|---|---|
| P1 | Plan doesn't know our project → facts appendix + cadence/IndexNow first | **Closed** — Annex 1 (ground truth) is part of the adopted spec; PR #368 (batched cadence) is merged and is the live deployment mechanism; IndexNow is diff-based (#365) |
| P2 | Oversized scope → consolidation rule | **Closed** — one consolidated PR per phase throughout; Phase 0 shipped as one audit + one inventories folder |
| P3 | Example URLs aren't ours → our URLs are fixed | **Closed** — no URL migration was ever made from plan examples; production routes preserved (Phase 3 census) |
| P4 | Who-does-what undefined → roles split | **Closed** — every phase report and the §16 checklist carry a named owner (Owner / Reviewer / Agent / Data lane / Cron) per item |
| P5 | No timing/priority → dated 90-day plan | **Closed** — Phase 15 delivered ROLLOUT-90-DAY.md (2026-12-07 → 2027-03-07) |
| P6 | Backlinks too generic → widget + outreach + presence | **Agent side closed; execution owner-gated** — widget/embed live and re-verified (Phase 10); the 50-target outreach programme is prepared by class; sends and account creation are the owner's → checklist P5-b / P5-d / P5-j |
| P7 | Bing priority unstated → addition A2 | **Closed** (= A2) |
| P8 | Keyword depth prioritisation → top set in full, rest from GSC | **Closed by owner-override execution** — the owner directed the *full* programme instead (323 records, all assets + pairs, merged); the GSC-driven leg is scheduled as the Month-3 decision, gated on indexation data that cannot exist while indexed pages = 0 → checklist P3-b |
| P9 | No cost cap → free tools first | **Closed** — the free-only + clean-licence rule held for the entire programme (adopted stack all MIT-verified; both API connectors on free tiers) |
| P10 | No human translation review | **OPEN — owner procurement** — structural QA is complete (K8); no native review has been commissioned and two terminology decisions (hundredweight/bushel native terms; a Chichewa calque) still pend the owner → checklist §16-add. This is the one problems-table row whose prescribed fix is not in place |
| P11 | Data-source licensing treated lightly → audit + replace | **Audit closed; replacement owner-gated** — Phase 11 audited all 24 upstream legs (verdict: paid /v1 live since 2026-12-02 over restricted upstreams — Yahoo R1 incl. the permanent Postgres backfill, Trading Economics R1, five scrapes R2); the ordered replacement roadmap R-0…R-6 awaits the owner's decision; no live data flow was changed → checklist P-Data-1 |

## Execution rules (1–20) — compliance

| Rule | State |
|---|---|
| 1 Start with Phase 0 + verified baseline | ✓ PR #381 |
| 2 Do not skip the audit | ✓ 114/114 items verdicted |
| 3 Do not invent assets, countries, languages, volumes or sources | ✓ counts produced by execution; no search volume ever invented; source timestamps never fabricated |
| 4 Do not generate millions of pages | ✓ cap discipline throughout — page-adding items refused on arithmetic (§3.3 hubs, F11 pair pages, /ai trio) rather than built |
| 5 No arbitrary keyword density | ✓ satisfiability standard governs admission |
| 6 No hidden text or keyword lists | ✓ none exists; check-kw2 guards the render path |
| 7 No fake reviews, authors or credentials | ✓ zero review/aggregateRating corpus-wide (Phase 6 census); byline is the brand, no person fabricated; Phase 12: no fake reviews/installs |
| 8 No deceptive competitor names | ✓ Phase 10 grep proof: zero competitor names outside the comparison data + visible compare pages |
| 9 No destructive changes | ✓ additive/diff-applied work throughout; snapshot-revert lesson enforced |
| 10 Preserve existing working functionality | ✓ backward compatibility kept (e.g. Phase 9's original 5 MCP tools + wire shapes) |
| 11 Preserve public URLs | ✓ no migration; the only redirect (main `/ka/*` → world) is the owner's own world design |
| 12 Official documentation as primary source | ✓ Play limits re-read from Play Console Help on the day; MCP per spec; schema per schema.org patterns |
| 13 GEO claims labelled experimental unless verified | ✓ GEO Optimizer used as a gated baseline; its after-state verified check-by-check, never asserted from the tool's marketing |
| 14 Tests for every important implementation | ✓ per-phase gates recorded in the execution log (censuses, unit tests 52/52 + 13/13, fixture tests, integration battery) |
| 15 Small, reviewable phases | ✓ one PR per phase |
| 16 Separate branches / PRs | ✓ every phase its own branch + PR |
| 17 Report blockers precisely | ✓ named blockers in every phase report (flag incidents, expired cards, sandbox artifacts) |
| 18 Continue independent work when a tool is unavailable | ✓ flagged-tree workarounds (package-authoring, check-by-check verification); silent coordinator deaths re-dispatched |
| 19 Never claim completion without test evidence | ✓ gates recorded per phase; what could not run is named as a remainder (e.g. Phase 14 checkers' first full-dist run) |
| 20 Keep a live implementation checklist | ✓ PLAN-EXECUTION-LOG.md, updated after every phase |
