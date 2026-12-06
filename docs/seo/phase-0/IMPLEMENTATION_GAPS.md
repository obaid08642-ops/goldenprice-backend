# IMPLEMENTATION GAPS — Phase 0 final form (2026-12-06)

> The §0.5 `IMPLEMENTATION_GAPS.md` deliverable: section C (gaps ordered by the plan's Phase 15 priorities), §D (blocked / requires external access) and §E (open discrepancies) of the Phase 0 audit, **updated at sign-off** — gap 1.2 closed (PR #368 merged), gap 3.1 finalised to the completed keyword-batch map, the language-split discrepancy resolved against current main, and the owner's pending go-ahead recorded in §D. Full audit context: `SEO_AUDIT.md` in this folder.

# C. IMPLEMENTATION GAPS — ordered by the plan's Phase 15 priorities

Size: S ≤ ~2 h · M ≈ half-day to 2 days · L ≈ multi-day programme. Owner: **agent** = Muse-executable · **owner** = Nayf/reviewer action.

## Priority 1 — Critical foundation

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 1.1 | Indexation workstream (baseline #1; §15-P1) | L | agent | 0 externally indexed pages is the binding constraint on the whole programme; per-pattern indexation audit due ~2026-12-16; engine queues themselves are external |
| 1.2 | World deployment freeze (§1.8, §14.6, P1) | S | owner | **CLOSED at Phase 0 sign-off (2026-12-06):** PR #368 MERGED (connector-verified; main 18d23d51). The batched cadence is the live deployment mechanism for both hosts. Residual ops check — verify the first scheduled batched fire — is a Phase 1 watch item, not a Phase 0 gap |
| 1.3 | Core Web Vitals measurement (§1.9, A8, §14.4) | M | agent | Run the Unlighthouse/lab pass per template; blocks §16 Technical acceptance sign-off |
| 1.4 | Data-status taxonomy in UI (§5.2) | M | agent | Real-time/delayed/indicative/derived/estimated not visibly distinguished per price |
| 1.5 | Per-asset source documentation (§5.3) | M | agent | Primary/backup source, source URL, licensing, rounding, missing-data behaviour — undocumented per asset |
| 1.6 | Standalone methodology / data-sources pages (§4.6, §5.5) | M | agent | /en/methodology/ verified 404; methodology exists only as on-page notes; conversion math itself is verified correct |
| 1.7 | Pipeline data validation (§5.4) | M | agent | Abnormal-jump, duplicate-record, unit/currency-mismatch and invalid-timestamp checks not evidenced |
| 1.8 | Freshness alerting (§5.6) | M | agent | Stale state is detectable (backend flag, data-derived dateModified) but nothing alerts on stale prices, outages or conversion failures |
| 1.9 | Data-model documentation (§5.1) | M | agent | Full per-price field set (received/validated timestamps, delay + exchange status, update interval) not documented or surfaced |
| 1.10 | Per-source licensing audit (P11) | L | agent | FRED is clean; any Yahoo/scraped series must be identified and replaced with licensed sources **before** API-sales or ads scale |
| 1.11 | Duplicate catalog slugs (new finding, §0.2) | S | agent | 164 catalog lines vs 157 unique slugs — lumber, oats, orange-juice, live-cattle, feeder-cattle, lean-hogs, milk defined twice in catalog.js; dedupe + guard |
| 1.12 | Hreflang alert triage (§1.6, §7.3, §14.5) | S | agent | 41 SEOnaut `ERROR_HREFLANG_MISMATCHING_LANG` alerts untriaged against the audited-sound clusters |
| 1.13 | Sitemap lastmod policy (§7.2) | S | agent | lastmod rolls with every rebuild instead of material change only; extend the data-derived dateModified model (#360/#361) to sitemaps |
| 1.14 | World sitemap submissions (§7.4) | S | owner | Submit world sitemap inside the GSC Domain property (retry) + add world host and sitemap in Bing and Yandex Webmaster |
| 1.15 | Console & log access (§0.4, §1.3, §13.4) | M | owner | 6 baseline metrics and all crawler-log analysis sit behind owner consoles / the deleted Cloudflare token (API 401) |
| 1.16 | Title collision + long titles (§4.1) | S | agent | Currencies page vs `/{lang}/us/rates/` share one title; 3 long titles flagged; needs a dedicated dict key in the next dict round |
| — | §0.1 / §0.5 consolidation | — | agent | **Closed by this pass**: this document + `phase0-inventories/` are the consolidated Phase 0 deliverables |

## Priority 2 — High-value search coverage

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 2.1 | L1 category hubs (§3.3) | M | agent | Hierarchy is country-first by design; decide formally: build standalone global category hubs or document the deviation |
| 2.2 | Researched shop tables for 17 countries (§3.4) | M | agent | AF KH SY VE TG BI TD ER GW MH NR LC SS TM VA GL VG run on estimate-labelled premiums; harvest retail data opportunistically |
| 2.3 | Image alt text + visible date/byline (§4.5) | M | agent | 112 images without alt in the sample crawl (accessibility + GEO finding) |
| 2.4 | Cluster-article layer (§10.1) | M | agent | Per-category explainers (oil benchmarks, currency explainers) not demonstrated complete beyond asset/category pages |
| 2.5 | Faceted-navigation policy (§3.6) | S | agent | Behaviour is clean in samples; no written policy, no full-crawl verification |
| 2.6 | Human translation review (P10) | L | owner | Commission native review of the top-20 pages per main language; two terminology decisions also pending owner |
| 2.7 | Coverage roll-up (§15-P2) | L | agent | Localised expansion continues in batches across both hosts |

## Priority 3 — Keyword intelligence expansion

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 3.1 | Batch completion B2–B10 (§2.3, §2.4, §2.6, §14.2, §15-P3) | L | agent | Programme fully raised: 323 records in 11 batches (157 unique assets + 166 USD pairs). Merged: #363/#366/#369/#376/#374. Open: #378 (B4), #377 (B8), #379 (B9), #380 (B10). #372/#373 (B5/B6) conflicted on the shared wiring files — repair pending the owner's explicit go-ahead for flagged-tree processing (§D). Remaining = merges in programme order + B5/B6 repair + B8/B9 re-integration after each wiring merge |
| 3.2 | Keyword-to-URL registry (§2.9) | M | agent | No KEYWORD_TO_URL_MAP.csv; F11 comparison and F9 city clusters held awaiting real pages |
| 3.3 | Spec blocks + local-form rendering (§2.5) | M | agent | Contract/spec phrases (F14) blocked — no spec block on asset pages; some registered local forms don't render in top-12 slices |
| 3.4 | Data-model artifact (§2.1) | M | agent | Model lives in layered files + the standards doc; no single KEYWORD_DATA_MODEL.md / central database file |
| 3.5 | Language-market matrix artifact (§2.7) | S | agent | Matrix is implicit in publishing rules; COUNTRY_LANGUAGE_INVENTORY.json (this pass) is the interim machine form |
| 3.6 | Named Phase-2 deliverables (§2.11) | S | agent | Seven plan-named files absent; standards + batch reports are equivalents, not the deliverables |
| 3.7 | Volume-source decision (§2.2, §2.8) | M | owner | Volume/competition scoring is impossible under the free-only rule; only an owner-approved Keyword Planner (or paid) source changes this |
| 3.8 | Oil worked examples (A5, A6) | M | agent | Oil-by-market keyword set + Dubai/Oman, Murban, Urals and gallon-vs-litre coverage land with energy batch B3 |

## Priority 4 — AI search readiness

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 4.1 | ai_discovery / entity surface (§8.5, §15-P4) | M | agent | ai_discovery = 0 on both hosts (GEO 77/80 overall); add sameAs pillars beyond Wikidata, Organization contactPoint, visible byline/date — a discovery-files workstream, kept small per §8.6's scepticism |
| 4.2 | Authoritative-source citations (§8.4) | M | agent | Central-bank / exchange / EIA / OPEC citation is not systematic per asset; depends on 1.5/1.10 for claim safety |
| 4.3 | MCP server (§9.3) | M | agent | The only genuinely new build in the plan; read-only tools on top of the existing /v1 API |
| 4.4 | AI citation series (§8.1, §13.3, §16-AI) | M | agent | Panel + weekly cron configured; first real reading 2026-12-10 starts the series |
| 4.5 | Monthly 50–200-question set (A11) | M | agent | Upgrade the weekly panel to the owner's prescribed monthly question set |
| 4.6 | Documented AI-crawler policy + IP verification (§8.7) | S | agent | Allow-all posture is implicit in robots.txt; write the search/user-triggered/training policy split; verify crawlers by official IP lists, not UA strings |
| 4.7 | AI crawler table formalisation (A1) | S | agent | Turn the 2026-12-05 audit into the table with JS-execution + verification columns |
| 4.8 | Schema completion (§6.2) | S | agent | DataCatalog and SoftwareApplication/WebApplication schema absent |
| 4.9 | Schema validation runs (§6.4) | S | agent | No Rich Results Test / Schema Markup Validator runs or content-vs-schema consistency tests on record |

## Priority 5 — Authority & distribution

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 5.1 | 50-site outreach (P6, §10.3) | L | agent | Widget + CSV/API legs are live; outreach and publication/directory relationships not started |
| 5.2 | Social accounts (§11) | M | owner | YouTube (recommended) / X / LinkedIn / Facebook / Instagram not created; handles radarprice → radarpriceorg → getradarprice |
| 5.3 | Original-content corpus (§10.2) | M | agent | Comparisons/charts/briefs run as a programme, not a finished body |
| 5.4 | Competitor coverage completion (§10.5) | M | agent | Proposals lane delivered My Gold; remaining proposals P2–P16 undecided (owner) |
| 5.5 | Play listing pack application (§12, A7) | S | owner | Apply PLAY-LISTING-PACK.md: "219" → 215 in 4 places; ASO character numbers verified correct |
| 5.6 | Wikidata statement deletion (§10.4) | S | owner | Delete the wrong standalone statement (P10241 → Q35127) on Q142381375 |
| 5.7 | Authority roll-up (§15-P5) | L | agent | Original research + external references programme |

## Priority 6 — Continuous optimization

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 6.1 | Standing performance report (§13.2) | M | agent | No standing sliced (country/language/asset/category/engine) report evidenced |
| 6.2 | Behaviour monitoring suite (§13.5) | M | agent | GA4 live; no configured suite for calculator use, chart interaction, saved assets, return visits, feedback |
| 6.3 | Technical CI gates (§14.1) | M | agent | Add internal-link, JSON-LD-validity and noindex-conflict gates; wire GEO Optimizer/SEOnaut as gates (SiteOne held — flagged clone, no owner go-ahead) |
| 6.4 | Data CI checks (§14.3) | M | agent | Freshness/licensing checks incomplete; delay/estimate labelling cross-ref 1.4 |
| 6.5 | Analytics completion (§13.1) | M | owner | GA4 retention → 14 months; Bing world sitemap (cross-ref 1.14) |
| 6.6 | 90-day dated schedule (P5) | M | agent | Timelines (A10) and Phase 15 priorities adopted; a dated schedule is not yet an artefact |
| 6.7 | Project-facts appendix (P1) | M | agent | This audit's header is the working substitute; formalise into the adapted plan document |
| 6.8 | Slug registry (§1.4) | S | agent | No centralized slug-registry document |
| 6.9 | noindex rule in guidance (A4) | S | agent | No misuse in practice; write the rule into the crawl/indexation guidance |
| 6.10 | Corpus consolidation (P2) | S | agent | The 3–4-file rule applies going forward; the historical gp-growth corpus is not retro-consolidated |
| 6.11 | Formal agent/owner split document (P4) | S | agent | The split is applied in this section; no standalone artefact |
| 6.12 | Acceptance sign-offs (§16, §15-P6) | M | agent | No acceptance group can be signed off yet: Technical waits on 1.3, Keyword on 3.1, Data on 1.4/1.10, AI on 4.4, User on formal mobile/freshness testing |

---

# D. BLOCKED / REQUIRES EXTERNAL ACCESS — consolidated

- **Owner consoles (no agent access):** GSC impressions/clicks/positions/CTR and crawl stats; Bing/Yandex registrations and the world-sitemap submissions (§7.4, gap 1.14); GA4 retention setting; Play Console listing edits; Wikidata statement deletion; social account creation.
- **Cloudflare:** API token deleted by the owner (401) — all CDN-log metrics (§13.4) and deployment-state reads are dashboard-only until a token is re-issued.
- **Reviewer:** PR #368 (cadence) MERGED 2026-12-06. Keyword programme: #378 (B4), #377 (B8), #379 (B9), #380 (B10) await merge in programme order (wiring PRs need re-integration after each merge); the agent never merges.
- **Owner go-ahead (asked 2026-12-06, pending):** the B5/B6 repair (#372/#373) and the SiteOne Crawler run both require local processing of sandbox-flagged repo content. The owner's explicit approval is the single gate for both; the recipes and inputs are pinned and lose no time when it lands.
- **Sandbox-flagged tree:** `~/workspace/goldenprice-backend` was not touched; all repo evidence came from un-flagged worktrees, the connector, records, and live fetches. SiteOne Crawler was **not** built or run (flagged clone, no owner go-ahead).

# E. OPEN DISCREPANCIES

1. **Language split — RESOLVED at sign-off (2026-12-06):** connector directory listings of current main (18d23d51) count **50 dict files in `web/src/i18n/lang/` + 47 in `web/src/i18n/lang-world/` = 97 total**. The 50 + 47 reading is correct; the older 51 + 46 figures are superseded.
2. **Sitemap counts — resolved in this pass:** apex 50 children, world 48 children (live). Older figures (51 apex / 40 world) are superseded.
3. **security.txt — resolved:** live 200; the 2026-12-05 audit's 404 note is stale.
4. **Asset count semantics:** "164 assets" = catalog lines; unique slugs = 157 (gap 1.11). The keyword programme's per-asset state (KEYWORD_STATE.json) is keyed to the 157 unique slugs + 166 B7 currency records.
