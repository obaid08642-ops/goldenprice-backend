# PHASE 0 — SEO AUDIT (FINAL, SIGNED-OFF FORM — 2026-12-06)

> This file is the §0.5 `SEO_AUDIT.md` deliverable in its final form: the Phase 0 audit of 2026-12-06 (114-item gap matrix over Phases 0–16 + the owner's 11 additions + 11 problems) **plus** this sign-off addendum, which records the formal verification pass run the same evening under the owner's per-phase protocol (verify → extend, never reduce → execute fully → re-check → one consolidated PR). Where the addendum and the audit body disagree, **the addendum governs** — it is based on fresher evidence.

## Sign-off verification pass — fresh evidence (2026-12-06, evening)

- **Main tip re-read:** `18d23d51` (git ls-remote + connector, this pass).
- **PR #368 (batched deploy cadence) is MERGED** — connector-verified this pass (state: closed / merged). The audit was written while it was still open.
- **Keyword batch map finalised:** merged #363 (B0), #366 (B1), #369 (B2), #376 (B3 v2), #374 (B7); open #378 (B4 v2), #377 (B8), #379 (B9), #380 (B10); #372 (B5) / #373 (B6) open with the diagnosed wiring-file conflict (repair pending the owner's explicit go-ahead — see IMPLEMENTATION_GAPS §D).
- **Live fetches re-run:** apex `/en/eg/gold/` → 200 (169,218 B, byte-size identical to the audit's fresh fetch); world `/en/om/` → 200; robots.txt → 200; `/.well-known/security.txt` → 200; llms.txt → 200 on both hosts (47,351 B / 52,541 B).
- **Sitemap children re-counted live:** apex **50**, world **48** (confirms the audit's resolution).
- **Language split RESOLVED (audit §E item 1):** connector directory listings of current main count **50** dict files in `web/src/i18n/lang/` + **47** in `web/src/i18n/lang-world/` = **97 total**. The 50 + 47 reading is correct; 51 + 46 is superseded.

## Supersessions (audit statements overtaken by events, corrected here)

1. Headline 2 / §1.8 / §14.6 / gap 1.2 — "world deployment-frozen, PR #368 open": **closed.** #368 merged; with auto-deployments OFF on both projects, the merged batched workflow (2.5 h market-gated grid + closed-window light slots + manual dispatch) is now the live deployment mechanism for both hosts. Residual ops check (verify the first scheduled batched fire) is a Phase 1 watch item, not a Phase 0 gap.
2. §2.3 / §15-P3 / gap 3.1 — batch states updated to the final map above; the programme is **fully raised** (323 records: 157 unique assets + 166 USD pairs).
3. §E item 1 — language split resolved (above).
4. Baseline metric #2 — sitemap counts re-verified live at sign-off (50 / 48).

## Extensions recorded in Phase 0 (owner-sanctioned, plan-extending — never reductions)

1. **Two-host publication map** — every country in COUNTRY_LANGUAGE_INVENTORY.json carries `languages_main_host` / `languages_world_host` (the generic plan assumes one host).
2. **File-cap baseline** — Cloudflare Pages cap 20,000 files/project; last full builds (2026-12-06, one per keyword batch, all +0): main dist **19,945**, world dist **18,819**. Headroom: 55 / 1,181 files.
3. **Deploy-cadence baseline** — auto-deployments OFF on both Pages projects (owner, 2026-12-06); PR #368 merged; cadence ≈460 builds/month vs the 500/month account cap (vs 720/month for the retired hourly hook alone).
4. **Keyword programme as a Phase 0 asset** — KEYWORD_STATE.json (B0–B10, PR numbers, merge states, per-asset phrase/denied counts).
5. **Free-tools inventory with first measured results** — GEO Optimizer (MIT): apex 77/100, world 80/100, ai_discovery = 0, bot_blocks []; SEOnaut (MIT): /en/eg/ sample 112 pages, 0 critical / 156 alert / 656 warning, 112 images without alt, 41 hreflang-mismatch alerts; advertools (MIT): verified (840 generated keyword rows; live sitemap parse); SiteOne Crawler (MIT): **not run** — its local clone is sandbox-flagged and awaits the owner's explicit go-ahead. Full record: FREE-TOOLS-SMOKETEST-2026-12-06.md.

## Sibling deliverables in this folder

`SEO_BASELINE.md` (§0.4 — every metric in exactly one state) · `IMPLEMENTATION_GAPS.md` (§C–§E, updated at sign-off) · `ASSET_INVENTORY.json` · `COUNTRY_LANGUAGE_INVENTORY.json` · `URL_INVENTORY.csv` · `KEYWORD_STATE.json`.

---
---

# PHASE 0 — Audit, Baseline & Gap Matrix (2026-12-06)

**Scope:** the owner-approved master plan (`~/workspace/user/files/seo.md`, 1,971 lines: English spec Phases 0–16 + execution rules + the owner's 11 Arabic additions and 11-row problems table), verdicted item by item against measured evidence. Inspection only — no production code was changed for this document.

**Method:** every verdict reconciles the existing evidence base (CRAWLER-AUDIT-2026-12-05, DEEP-AUDIT-2026-12-06, DUP-AUDIT-2026-12-05, KEYWORD-SAFETY-COVERAGE-2026-12-06, KEYWORD-MASTERY-STANDARDS-2026-12-06, KW-BATCH-B0/B1, THIN-PAGES-VERDICT-2026-12-06, TRANSLATION-QA-2026-12-06, PLAN-EVALUATION-2026-12-06, FREE-TOOLS-SMOKETEST-2026-12-06) with fresh live fetches taken 2026-12-06 ~17:10 +03 (raw-HTML curls of both hosts, robots.txt, sitemaps, llms.txt, API endpoints). No numbers are invented: console-only metrics are marked as such.

**Machine inventories (Phase 0 deliverables, generated this pass):** `~/workspace/gp-growth/phase0-inventories/` — ASSET_INVENTORY.json (164 catalog lines), COUNTRY_LANGUAGE_INVENTORY.json (215 countries, 97 languages), URL_PATTERNS.csv (34 page types), KEYWORD_STATE.json (per-asset programme state).

## Verdict tally — 114 items

| Verdict | Count |
|---|---|
| Verified working | 28 |
| Partially working | 79 |
| Missing | 5 (§0.2* — closed by this pass, §1.9, §9.3, P10, P11) |
| Requires external access or approval | 2 (§7.4, §13.4) |
| Broken | 0 |
| Not applicable | 0 |

*§0.2's inventories were Missing at inspection start and were produced as part of this Phase 0 (see inventories above); the matrix row keeps the inspection-time verdict with the closure noted.

## Headline findings

1. **Indexation is the binding constraint.** Baseline metric #1: **zero externally indexed pages** on any engine (DEEP-AUDIT, `site:` probes 2026-12-06; GSC showed ~20,272 discovered / 0 indexed on 2026-12-02/03). Everything else in this matrix is secondary until pages enter the indexes. Per-pattern indexation audit is due ~2026-12-16.
2. **World host is deployment-frozen right now.** The owner executed build-quota step 3 early (auto-deployments OFF on both Pages projects) while PR #368 (the batched-cadence workflow that replaces push-triggered builds) is still open. Apex still updates via the old hourly hook; **world.radarprice.org receives NO deployments** until #368 merges. Owner accepted this trade-off explicitly.
3. **Core Web Vitals have never been measured** (§1.9 Missing) — no LCP/INP/CLS lab or field data exists anywhere in the evidence base. This blocks Technical acceptance (§16).
4. **NEW data finding — duplicate catalog slugs.** ASSET_INVENTORY: the catalog holds 164 lines but only **157 unique slugs**; 7 slugs are defined twice (lumber; agri: oats, orange-juice, live-cattle, feeder-cattle, lean-hogs, milk). Category counts still reconcile exactly (precious 4, industrial 21, energy 6, agri 32, crypto 39, index 19, stock 28, forex 15).
5. **Language-split discrepancy to reconcile.** The newest worktree source (gp-wt-navfix) reads **50 main + 47 world-only** dicts (97 total ✓), against 51 + 46 in earlier records. The total is solid; the split must be re-verified against current main before being cited.
6. **security.txt is live** (assembly-pass fetch 2026-12-06: `/.well-known/security.txt` → 200). This corrects the stale "404, fix staged" note carried in the 2026-12-05 crawler audit (§4.6).
7. **Keyword programme advanced beyond the last synthesis:** B0/B1 merged (#363/#366); B2–B6 are open PRs #369–#373 (in-flight, unmerged); B7–B10 records are prepared. All 157 unique assets have a keyword record in some batch (KEYWORD_STATE.json).
8. **Phase 5 is uniformly Partially** — the price data itself is sound and unfabricated, but the *trust paperwork* (per-asset source documentation, data-status taxonomy in the UI, pipeline validation, freshness alerting, standalone methodology page — `/en/methodology/` verified 404 today) is not built yet.

---

**Assembly-pass corrections (live fetches, 2026-12-06 ~17:15 +03):**
- Apex sitemap index has **50 child sitemaps** today — this resolves the 51 (CRAWLER-AUDIT, 2026-12-05) vs 50 (DEEP-AUDIT) discrepancy in DEEP-AUDIT's favour.
- World sitemap index has **48 child sitemaps** today — the "40 children" figure quoted in older reports (and in some evidence strings below) is stale; the world language expansion has merged since.
- `/.well-known/security.txt` on apex → **200** (see headline 6).

---

# A. GAP MATRIX

## Phase 0 — Discovery, audit & baseline

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 0.1 | Inspect the complete existing project | Partially working | Audits exist and are evidence-based (CRAWLER-AUDIT-2026-12-05, DEEP-AUDIT-2026-12-06, DUP-AUDIT-2026-12-05); PLAN-EVALUATION Phase 0: done in substance, but the plan's 18-item inventory was never produced as one complete inspection |
| 0.2 | Build a verified inventory | Missing → **closed by this pass** | No ASSET/COUNTRY_LANGUAGE/URL inventory files existed at inspection (verified by file search); produced 2026-12-06 in `phase0-inventories/` from repo data files (catalog.js, countries.ts, languages.ts, pages tree, kw-records) |
| 0.3 | Identify technical architecture | Verified working | Astro SSG; routes `/{lang}/{country}/{asset}/` frozen in production; prices baked into static HTML at build, refreshed for humans by JS API polling every 60 s (not WebSocket); CRAWLER-AUDIT §2/§5: full content in first HTML, no JS needed; live today: price present in raw HTML on both hosts |
| 0.4 | Establish a baseline | Partially working | Baseline table in section B: 9 of 17 metrics measured, 6 require owner-console access, CWV never measured |
| 0.5 | Required deliverables | Partially working | The audit function is fulfilled by CRAWLER/DEEP/DUP audits + SEO-GEO-AUDIT-2026-12-05 under different names; the six plan-named files did not exist as such — this document + `phase0-inventories/` now consolidate them (owner's problems-table fix: 3–4 merged files) |

## Phase 1 — Technical SEO foundation

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 1.1 | Crawlability and indexability | Verified working | CRAWLER-AUDIT §2: 12 user agents × 3 pages, all 200, byte-identical, 0 challenge markers, no accidental noindex, no x-robots-tag; live today: valid page 200, nonexistent URL `/en/eg/nonexistent-xyz-123/` = true 404 (1,319 B, noindex on the 404 page) — no soft-404 |
| 1.2 | Rendering architecture | Verified working | CRAWLER-AUDIT §2/§5: prices server-rendered; title/H1/price/currency + 4 JSON-LD blocks in initial HTML; live today: both sample pages carry price + canonical + JSON-LD in raw HTML; DEEP-AUDIT: page price = API price to the cent (no crawler/human contradiction). Note: live refresh is 60 s JS polling, not WebSocket — an enhancement option in the plan, not a defect |
| 1.3 | JavaScript and crawl testing | Partially working | Done: curl + per-bot UA fetches + raw-HTML (JS-disabled equivalent) tests across templates (CRAWLER-AUDIT §2). Not done: search-engine URL-inspection tools and real crawler-log analysis — both need owner console / Cloudflare log access |
| 1.4 | URL architecture | Partially working | Lowercase hyphenated slugs, trailing-slash 308, http→https 301, no session/random IDs, tracking params never mint canonicals (DUP-AUDIT §3d/§5). Deviations vs plan text: production pattern is `/{lang}/{country}/{asset}/`, not the plan's illustrative `/en/markets/gold/` (frozen by owner decision — document, don't migrate; owner problems P3); no centralized slug-registry document evidenced |
| 1.5 | Canonical URLs | Verified working | DUP-AUDIT §1/§4: self-referencing canonicals, host-aware world canonicals, sitemap↔canonical agreement; DEEP-AUDIT clean list (apex self; world `/en/eg/gold/` → apex; world-only `/ka/ge/gold/` → self); live today: both samples correct (world `/en/om/` canonical → apex by design) |
| 1.6 | Hreflang and international SEO | Partially working | DUP-AUDIT §1: reciprocal clusters matching each country's published set exactly, x-default present; DEEP-AUDIT: cross-host clusters consistent; owner language rule confirmed (no IP-forced redirect; device language; visible selectors). Open: 41 `ERROR_HREFLANG_MISMATCHING_LANG` alerts from the SEOnaut sample crawl (FREE-TOOLS-SMOKETEST §2) not yet triaged |
| 1.7 | Robots.txt | Verified working | CRAWLER-AUDIT §3: no Disallow anywhere; `User-agent: *` Allow plus 21 named agents incl. GPTBot, OAI-SearchBot, ClaudeBot/-SearchBot/-User, PerplexityBot/-User, Applebot, CCBot, Google-Extended; sitemap declared; Bot Fight Mode OFF verified; live today: robots.txt 200 with 21 UA lines |
| 1.8 | CDN, caching and performance | Partially working | Cloudflare edge, HSTS, `Cache-Control: public, max-age=0, must-revalidate` (CRAWLER-AUDIT §4); stale state handled honestly (DEEP-AUDIT F3: GOLD `stale:true` on a closed Sunday, page/API agree). Gaps: explicit on-page freshness status incomplete (see §5.2); deployment cadence in transition — auto-deployments OFF on both projects, PR #368 open, **world currently receives no deployments** |
| 1.9 | Core Web Vitals | Missing | No CWV measurement exists: PLAN-EVALUATION Phase 1 — official Unlighthouse measurement "not yet done"; no LCP/INP/CLS lab or field figures in any evidence report |

## Phase 2 — Keyword intelligence

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 2.1 | Central keyword data model | Partially working | Layered corpus (561,286 harvested + 939,254 structured entries; kw2 composer in `web/src/data/kw2/`) and 330 programme records in 11 batches with asset/language/country/intent/unit dimensions (KEYWORD-MASTERY-STANDARDS-2026-12-06); no single KEYWORD_DATA_MODEL.md / central database artifact under the plan's names |
| 2.2 | Keyword research sources | Partially working | Real evidence used: Google autocomplete harvest (443 lang-country combos), competitor structures, local research (KEYWORD-SAFETY-COVERAGE §1). Absent by the owner's free-only rule: Keyword Planner / Trends / GSC volumes and Bing/Yandex/Baidu/Naver tools — **no search-volume numbers exist and none were invented** |
| 2.3 | Keyword evidence classification | Partially working | Satisfiability is the governing admission standard; machine-generated candidates are never published as proven demand (KEYWORD-MASTERY-STANDARDS; KW-BATCH-B0/B1). Rollout: B0 merged (#363), B1 merged (#366), B2–B6 open PRs #369–#373, B7–B10 records prepared (KEYWORD_STATE.json) |
| 2.4 | Search intent classification | Partially working | Intent taxonomy (F1–F14 families incl. comparison F11, causality F12, official-reference F13, contract/spec F14) implemented in kw2 intents + standards, applied per asset; unsatisfiable intents (forecast/prediction/price-target for assets without surfaces) are deliberately denied (KEYWORD-SAFETY-COVERAGE §2.1); coverage tracks batch completion |
| 2.5 | Units and product dimensions | Partially working | Live pages carry gram/ounce/kg, karat tables (24/21/18/14), gold bars ladder 1 g–1 kg (THIN-PAGES-VERDICT); carried gaps: contract-spec phrases blocked (no spec block on asset pages), some registered local forms not rendered in top-12 slices (KW-BATCH-B1, F14) |
| 2.6 | Local language research | Partially working | Native-script local forms researched per market (`kw2/local-forms.json`; e.g. es-mx karat forms, en-in MCX forms render-verified); locale audits exist for ar/es/hi/id/tr; incomplete across 97 languages until B2–B10 land |
| 2.7 | Language-market matrix | Partially working | The matrix exists in practice: 97 languages, 215 countries, each country publishes only its own languages (DUP-AUDIT §1 clusters prove the model), lite countries capped; no LANGUAGE_MARKET_MATRIX.csv artifact (the closest machine form is now COUNTRY_LANGUAGE_INVENTORY.json from this pass) |
| 2.8 | Keyword prioritization | Partially working | Prioritization runs on relevance / satisfiability / data availability, explicitly not on volume (KEYWORD-MASTERY-STANDARDS). Volume/competition/difficulty scores are absent — no reliable free source exists; populating them needs an owner-approved Planner/paid source (§2.2) |
| 2.9 | Keyword-to-page mapping | Partially working | Phrases map onto existing `/{lang}/{country}/{asset}/` pages (≤12 composed per page, +0 routes, +0 files); no KEYWORD_TO_URL_MAP.csv registry; comparison (F11) and city (F9) clusters held awaiting real pages |
| 2.10 | Keyword quality controls | Verified working | Denylist guard drops **10,024 of 56,770 rendered phrases** (prediction/forecast/price-target, unsupported retail, competitor brands, "near me", stale years) with a build-time CI check; phrases guide content blocks, never published as keyword lists (KEYWORD-SAFETY-COVERAGE §2) |
| 2.11 | Required deliverables | Partially working | Substantive equivalents exist (KEYWORD-MASTERY-STANDARDS ≈ data model + quality rules; KW-BATCH-* reports ≈ priority reporting; kw-records ≈ research database); none of the seven plan-named files exists under that name/form |

## Phase 3 — Page architecture & eligibility

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 3.1 | Prevent mass low-value page generation | Verified working | Combinations are not blindly generated: the 17 no-retail-data countries are restricted to 7 page types per language by `pageExists` (`web/src/lib/paths.ts`; THIN-PAGES-VERDICT); expansion is governed by the 20,000-file Pages cap (main dist 19,945, world 18,819); the keyword layer adds +0 routes |
| 3.2 | Page eligibility criteria | Verified working | Measured: sampled no-data pages carry ~3,100 visible words, 6 tables, FAQ + Dataset schema, local-currency conversions, calculators, history — eligibility criteria met; verdict LEAVE indexed, 0 truly thin pages (THIN-PAGES-VERDICT) |
| 3.3 | Page hierarchy | Partially working | L2 asset pages, L3 localized pages and L4 tools/calculators all live; L1 exists as country home / all-prices / rates surfaces rather than standalone global category hubs — the hierarchy is country-first by design, not category-first (deviation to document or build) |
| 3.4 | Localized pages | Partially working | Local currency, units, karat/weight tables, local terminology, localized FAQ with live local prices (THIN-PAGES-VERDICT; DUP-AUDIT §2). Delta: 17 countries use estimate-labelled bar premiums instead of the one researched shop table; local tax/fee context and market hours not uniformly present |
| 3.5 | Thin content and duplication | Verified working | THIN-PAGES-VERDICT: 0 genuinely thin pages; DUP-AUDIT §2: content similarity is boilerplate-dominated, data layer unique per page, verdict SAFE |
| 3.6 | Faceted navigation | Partially working | No infinite/filter URL generation observed: selectors are path-based, query strings don't create canonical variants (DUP-AUDIT §3d/§5), no session URLs; but no written faceted-navigation policy exists and filter-state crawl behaviour is only sample-verified (SEOnaut 112-page sample) |


---

# B. BASELINE (plan §0.4 — 17 metrics, state on 2026-12-06)

| # | Metric | Value / status today | Source |
|---|---|---|---|
| 1 | Indexed URLs | **0 externally visible indexed pages** on any engine (both hosts). GSC's own counter is owner-console-only | DEEP-AUDIT-2026-12-06 F2 (`site:` probes); CRAWLER-AUDIT §5 (GSC 2026-12-02/03: ~20,272 discovered, 0 indexed) |
| 2 | Valid / invalid sitemap URLs | Apex index 200 with **50 child sitemaps**; world index 200 with **48 children** (both live-counted in this pass — older "51 apex / 40 world" figures are superseded). Sampled child URLs resolve 200 with self-matching canonicals; no invalid URLs found in samples | Live fetch 2026-12-06; CRAWLER-AUDIT §3/§5; DEEP-AUDIT |
| 3 | Organic impressions | **Requires external access** — GSC owner console; not invented | — |
| 4 | Organic clicks | **Requires external access** — GSC owner console | — |
| 5 | Average positions | **Requires external access** — GSC owner console | — |
| 6 | CTR | **Requires external access** — GSC owner console | — |
| 7 | Crawl errors | No authoritative console figure (Requires external access for GSC/Bing crawl stats). Live evidence: 112/112 sample pages 200, 0 robots-blocked, 0 critical issues | FREE-TOOLS-SMOKETEST §2 (SEOnaut /en/eg/ sample) |
| 8 | Core Web Vitals | **Not measured** — no LCP/INP/CLS lab or field data exists | PLAN-EVALUATION Phase 1 |
| 9 | Server response times | Sandbox-egress curl only (indicative, not field data): apex `/en/eg/gold/` TTFB 4.75 s / total 4.85 s; world `/en/om/` TTFB 1.17 s / total 1.26 s | Live curl `-w`, 2026-12-06 |
| 10 | Broken internal links | Sample: 0 critical; 68,032 internal links recorded across 112 crawled pages, no broken-link class reported; full-site crawl not yet run | FREE-TOOLS-SMOKETEST §2 |
| 11 | Redirect chains | Sampled chains are single-hop: http→https 301, no-trailing-slash→slash 308; www + pages.dev mirrors 301-canonicalised to apex | DUP-AUDIT §3b/§3c/§3d |
| 12 | Duplicate titles / descriptions | Near-clean: one title collision (currencies page vs `/{lang}/us/rates/` share "Exchange rates against USD") + 3 long titles in the 112-page sample | DUP-AUDIT §7; FREE-TOOLS-SMOKETEST §2 |
| 13 | Missing canonical tags | 0 in all samples: 7/7 self-match (2026-12-05), cross-host cases correct (2026-12-06), both live samples today correct | CRAWLER-AUDIT §5; DEEP-AUDIT; live curl 2026-12-06 |
| 14 | Missing hreflang relationships | Clusters structurally sound and reciprocal; open item: 41 hreflang-lang-mismatch alerts in the SEOnaut sample, untriaged | DUP-AUDIT §1; DEEP-AUDIT; FREE-TOOLS-SMOKETEST §2 |
| 15 | Missing structured data | Asset pages complete (4 JSON-LD blocks, all parse: WebPage, BreadcrumbList, FAQPage, Dataset); GEO Optimizer schema sub-score partial (9/13 pts apex gold) — coverage across all templates not fully audited | CRAWLER-AUDIT §5; FREE-TOOLS-SMOKETEST §1 |
| 16 | AI crawler requests (identifiable) | **Requires external access** — Cloudflare logs/analytics (owner deleted the API token; API returns 401). Crawler *access* is proven open; request *volume* is unmeasured | CRAWLER-AUDIT §2; PLAN-EVALUATION Phase 13 |
| 17 | Existing AI citations / referral traffic | Not yet measured — weekly AI-visibility panel exists, first real reading due 2026-12-10; GEO Optimizer ai_discovery = 0 on both hosts is a readiness score, not citation evidence | PLAN-EVALUATION Phase 8; FREE-TOOLS-SMOKETEST §1 |

**Baseline summary:** 9 of 17 metrics measured, 6 require owner-console access (impressions, clicks, positions, CTR, console crawl errors, AI-crawler volume), 1 not measured (CWV), 1 scheduled (AI citations, first reading 2026-12-10).


---

## Phase 4 — Content, metadata & UX

*Fresh evidence for this phase (2026-12-06 ~17:10 +03):* `GET /en/eg/gold/` → 200, 169,218 B. JSON-LD types present: WebPage, BreadcrumbList, FAQPage (5 Q&A), Dataset, Organization (as Dataset creator). Dataset carries license, creator, data-derived `dateModified 2026-12-06T11:57:04Z`, temporalCoverage 2021-11-26/2026-12-06, spatialCoverage Egypt, variableMeasured. Canonical self-matches; hreflang cluster ar-EG/en-EG (apex) + ka-EG (world) + x-default → en apex. Exactly 1× H1, 17× H2, 3× H3, 7 tables, 33 `<th>`. Footer links /en/about/, /en/contact/, /en/privacy/, /en/terms/, /en/disclaimer/; `/en/about/` → 200 (Organization + WebSite JSON-LD, sameAs incl. Wikidata Q142381375, Telegram, WhatsApp). **`/en/methodology/` → 404.**

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 4.1 | Metadata system | Partially working | Titles/descriptions audited across all 97 dicts in the keyword-safety pass (10,024/56,770 harmful phrases dropped; templates clean of brands/prediction/stale years); live gold page has unique title + description + canonical + hreflang + OG. Open: one real title collision (currencies page vs `/{lang}/us/rates/`) + 3 long titles (DUP-AUDIT §7; SEOnaut) |
| 4.2 | Page headings | Verified working | Fresh fetch: exactly 1 H1, 17 H2, 3 H3, semantic structure; DUP/THIN audits confirm the pattern across sampled asset/country/city templates |
| 4.3 | Recommended asset page structure | Verified working | H1, price card with prices baked into static HTML, currency/unit, FAQ (5 Q&A), price history, tables incl. researched retail shop tables (198 countries), methodology/source notes, related content; THIN-PAGES: even no-local-data pages carry ~3,100 words, 6 tables, FAQ + Dataset |
| 4.4 | Tables | Verified working | Fresh fetch: 7 semantic tables, 33 `<th>` on one gold page; researched retail shop tables in 198 countries; karat/weight/history tables per template (DUP-AUDIT) |
| 4.5 | User experience and conversion | Partially working | Fast static pages, currency/unit switching, calculators, searchable directory, My Gold (PR #362, all 97 languages). Open: 112 images without alt in the SEOnaut sample (accessibility); no visible publication date or byline on asset pages (GEO Optimizer) |
| 4.6 | Trust and transparency | Partially working | Live: /en/about/ 200, /en/contact/, /en/privacy/, /en/terms/, /en/disclaimer/ linked from every page; legal operator «رادار الأسعار» / Radar Price only; support@radarprice.org; no invented credentials anywhere; security.txt verified live 200 in this pass. BUT /en/methodology/ → 404 — no standalone methodology, data-sources, editorial-policy or corrections-policy pages; methodology exists only as on-page notes |

## Phase 5 — Live price data quality & trust

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 5.1 | Standard data model | Partially working | Backend exposes structured fields (`/api/overview` returns price, `src`, `stale` flag, changePct; page and API agree to the cent — DEEP-AUDIT); all FRED history stored permanently in own Postgres. BUT the plan's full field set (received/validated timestamps, delay status, exchange status, per-asset update interval) is not evidenced as a documented, page-visible model |
| 5.2 | Data status | Partially working | Estimate labelling exists (estimate-basis bars / global-median footnote, never presented as researched); backend tracks `stale`. PLAN-EVALUATION records delayed/estimated states "need fuller display in the UI" — the real-time/delayed/indicative/derived taxonomy is not visibly distinguished per price |
| 5.3 | Source attribution | Partially working | On-page source/methodology notes; FRED is the documented licensed history source; Dataset schema carries creator + license. BUT no per-asset primary/backup source, source URL, licensing, rounding or missing-data documentation; PLAN-EVALUATION + owner problem P11 flag scrape/Yahoo-dependent series as a licensing risk |
| 5.4 | Data validation | Partially working | Binding no-fabricated-prices rule; backend 404s unknown symbols instead of inventing them (DEEP-AUDIT probes all 400/404); build-time gates exist for datasets/retail. No evidence of the plan's full pipeline check list (abnormal jumps, duplicate records, unit/currency mismatch, invalid timestamps) |
| 5.5 | Data methodology | Partially working | Conversion math verified live (DEEP-AUDIT: cross-rates arithmetically correct on 3 pairs; local price = global × FX); methodology notes on pages and in Dataset descriptions. BUT no standalone methodology page (/en/methodology/ 404) and no documented rounding / derived-price / missing-data treatment |
| 5.6 | Price freshness monitoring | Partially working | Freshness is observable (backend `stale` flag; Dataset dateModified now data-derived per #360/#361; batched rebuild cadence keeps static pages fresh). No evidence of automated alerts for stale prices, provider outages, failed API calls or conversion failures — the alerting half is unevidenced |

## Phase 6 — Structured data

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 6.1 | General rules | Verified working | CRAWLER-AUDIT: 8/8 JSON-LD blocks parse cleanly, match visible content, no fabricated reviews/ratings, no hidden-content markup; types are page-appropriate |
| 6.2 | Recommended schema types | Partially working | Live: Organization, WebSite, WebPage, BreadcrumbList, FAQPage, Dataset. Absent/not evidenced: DataCatalog, SoftwareApplication/WebApplication (despite a live Play Store app), Article. FinancialProduct correctly not used |
| 6.3 | Dataset and data-source transparency | Verified working | PR #367 MERGED fixed 48 defective costs-page Datasets (invalid `dateModified "2026-S1"` ×11 countries, empty variableMeasured ×37) and lengthened sub-50-char Dataset descriptions in zh/zh-tw/ja/ko; PR #360 added the currencies Dataset with data-derived dateModified. Fresh fetch confirms live Dataset carries creator, license, dateModified, temporalCoverage, spatialCoverage, variableMeasured (distribution / measurementTechnique absent — minor) |
| 6.4 | Validation | Partially working | Automated JSON-LD parsing in CRAWLER-AUDIT (8/8 OK) + a datasets gate in validate.yml; PR #367 shows defects get caught and fixed. No evidence of Schema Markup Validator / Rich Results Test runs or automated visible-content-vs-schema consistency tests as the plan requires |

## Phase 7 — Sitemaps, robots, IndexNow & discovery

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 7.1 | Sitemap architecture | Verified working | Apex index 200 (50 children live today), world index 200 (48 children live today), both fetch 200 as Googlebot/Bingbot; children contain canonical, indexable 200 URLs only (samples verified); split is by language (plan allows category/country splits "where useful") |
| 7.2 | Lastmod | Partially working | Sitemap children carry `<lastmod>` = build date (2026-12-05 in CRAWLER-AUDIT, 2026-12-06 today) — lastmod advances with every rebuild whether or not a page's content materially changed, the pattern §7.2 warns against. Mitigant: Dataset-level dateModified is genuinely data-derived (#360/#361) |
| 7.3 | Hreflang in sitemaps | Partially working | DUP-AUDIT: sitemap hreflang alternates are host-aware and reciprocal (en → apex, world languages → world, x-default → en apex); fresh fetch confirms the live cluster. BUT SEOnaut flagged 41 `ERROR_HREFLANG_MISMATCHING_LANG` alerts, triage pending |
| 7.4 | Search engine submission | Requires external access or approval | GSC: radarprice.org is a DOMAIN property (world auto-covered), but the owner must still submit `https://world.radarprice.org/sitemap.xml` inside it — his first attempt errored 2026-12-06 (sitemaps independently verified valid). Bing + Yandex world host/sitemap owner-pending; Baidu/Naver registration not evidenced |
| 7.5 | IndexNow | Verified working | Key file live on both hosts by design (DEEP-AUDIT: 200, exact key match); PR #365 MERGED made submissions diff-based — a no-change run submits 0 URLs, never a bulk fallback. Correctly not assumed to reach Google |
| 7.6 | Google Indexing API | Verified working | The Google Indexing API is NOT used for ordinary price pages — exactly the plan's requirement; compliance by deliberate non-use |

## Phase 8 — AI search, GEO, AEO

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 8.1 | Target platforms | Partially working | AI-visibility panel exists on a weekly cron (Mondays ~09:00 Riyadh) covering the major AI search surfaces, but the first real reading is due 2026-12-10 — no per-platform citation data exists yet to optimise against |
| 8.2 | AI-readable content | Verified working | Prices baked into static HTML; CRAWLER-AUDIT: all 12 tested search/AI user-agents received 200 with byte-identical full HTML incl. real prices, no JS needed; pages carry explicit asset, price, unit, currency, source and update context |
| 8.3 | Answer-focused content | Verified working | Every asset page carries a genuine FAQ with live prices (5 Q&A even on no-local-data pages; fresh fetch confirms FAQPage on /en/eg/gold/) and a direct price answer in the price card and Dataset description — data-backed, not keyword-manufactured |
| 8.4 | Source-backed content | Partially working | History is FRED-sourced and permanently stored; source notes on pages; the forecast page cites bank targets with source + date (KEYWORD-SAFETY). BUT systematic per-asset citation of authoritative sources (central banks, exchanges, EIA, OPEC) is not evidenced, and some series are scrape/Yahoo-dependent — a claim-risk under §8.4 |
| 8.5 | GEO / citation readiness | Partially working | GEO Optimizer smoke test: apex /en/eg/gold/ 77/100, world /en/om/ 80/100, `bot_blocks: []` on both hosts; original data, tables, stable URLs, consistent entity names. BUT `ai_discovery = 0` on both hosts (weakest category), apex brand_entity only 5 — sameAs pillars beyond Wikidata missing, no Organization contactPoint, no visible byline/date |
| 8.6 | llms.txt | Verified working | Fresh fetch: 200 on both hosts (apex 47,351 B; world 52,541 B), sane structure; PR #360 added llms.txt lines for currencies pages. Correctly treated as optional. Minor cosmetic: country/language counts in the header copy differ between hosts |
| 8.7 | AI crawler policy | Partially working | robots.txt (fresh fetch): explicit per-bot `Allow: /` for search retrieval (OAI-SearchBot, Claude-SearchBot, PerplexityBot), user-triggered retrieval (ChatGPT-User, Claude-User, Perplexity-User) and training crawlers (GPTBot, CCBot, Google-Extended, Applebot-Extended, Meta-ExternalAgent) — an allow-all posture matching the visibility strategy; GEO Optimizer confirms `bot_blocks: []`. BUT the policy is implicit in robots.txt only: no documented policy statement, and no crawler verification via official IP lists (UA strings trusted) |


---

## Phase 9 — Agentic search, APIs & MCP

*Fresh checks:* `/v1/plans` → 200, `/widget.js` → 200, Play Store listing → 200. The `gp-wt-mcp` worktree was listed read-only: it contains only the backend + web clone — a `find -iname "*mcp*"` (excluding node_modules) found **no MCP server files** and package.json has no MCP reference.

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 9.1 | Public data API | Verified working | /v1 is key-gated (401 without key, verified live) and serves asset lookup, current + historical price, conversion, source metadata, timestamps; fresh curl /v1/plans = 200 |
| 9.2 | API design | Verified working | /v1/plans public (200) by design; 5 plans (free / starter $7 / pro $19 / business $49 / local $49) with documented rate limits; PayPal + NOWPayments both LIVE; admin auth = token + device session cookie (PR #331) |
| 9.3 | MCP | Missing | Worktree `gp-wt-mcp` exists but holds no MCP code, tools or package reference (see note above). PLAN-EVALUATION: MCP is the only genuinely new build in Phase 9 — optional and cheap on top of the existing API, but not built |

## Phase 10 — Content authority & external presence

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 10.1 | Topic clusters | Partially working | Category/asset architecture, calculators/converters and gold methodology-type pages are live; My Gold shipped (#362). A full cluster-article layer per category (oil benchmarks, currency explainers) is not demonstrated complete |
| 10.2 | Original content | Partially working | Original global/country comparisons, charts, datasets and daily briefs exist (Telegram morning briefs confirmed 2026-12-05 and 2026-12-06); the corpus is a running programme, not a completed body |
| 10.3 | External authority | Partially working | Embed widget LIVE (/embed/GOLD 200, /widget.js 200 fresh), WordPress plugin + Chrome extension built (`~/workspace/gp-deliverables/`), CSV/data downloads via the API. 50-site outreach and publication/directory relationships not started |
| 10.4 | Brand identity | Partially working | Consistent brand/domain; Organization sameAs incl. Wikidata. Wikidata Q142381375 carries one wrong statement (P10241 → Q35127) for the owner to delete; YouTube/X/LinkedIn/Facebook/Instagram accounts not yet created, so the social identity is incomplete |
| 10.5 | Competitor research | Partially working | COMPETITOR-FEATURE-PROPOSALS-2026-12-06.md exists and My Gold shipped from that lane (#362); deep comparison pages live under the owner's approved honest-comparison rules; the research-to-pages pipeline is part-done, not exhaustive |

## Phase 11 — Social discovery & distribution (phase-level)

| § | Item | Verdict | Evidence |
|---|---|---|---|
| 11 | Social discovery & distribution | Partially working | Telegram channel https://t.me/RadarPrice + bot @RadarPriceGoldBot LIVE, briefs posted 2026-12-05/06; WhatsApp channel exists (no official posting API — manual only); YouTube/X/LinkedIn/Facebook/Instagram/TikTok/Reddit not created (owner decision pending; handles radarprice → radarpriceorg → getradarprice recommended) |

## Phase 12 — App store optimization (phase-level)

| § | Item | Verdict | Evidence |
|---|---|---|---|
| 12 | ASO | Partially working | Android LIVE on Google Play v1.0.1 (store shows "Updated on: Dec 5, 2026", com.radarprice.app; fresh curl 200). Play listing still says "219" countries in 4 places — the corrected pack at `~/workspace/gp-app-build/PLAY-LISTING-PACK.md` is owner-to-apply. NO iOS app exists, so the App Store half is unstarted |

## Phase 13 — Analytics, monitoring & AI citation measurement

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 13.1 | Core analytics | Partially working | GA4 live since 2026-12-02 (G-VHDQWFSFRM) with Consent Mode v2; GSC domain property verified. Open: Bing Webmaster world-sitemap submission (owner), GA4 retention → 14 months (owner), official CWV measurement not yet run, CDN/server-log side blocked (§13.4) |
| 13.2 | Search performance | Partially working | GSC is verified so country/language/query/device slicing is available in principle; audits track index state. No evidence of a standing sliced performance report across asset/category/page-type/engine |
| 13.3 | AI visibility | Partially working | The AI-visibility panel exists on a weekly cron, but the first real reading is due 2026-12-10 — no citation-frequency / correctness / share series exists yet |
| 13.4 | Crawler logs | Requires external access or approval | Crawler *access* is verified by live fetch (12 UAs, all 200, byte-identical), but ongoing CDN-log analysis is blocked: the owner deleted the Cloudflare API token (API returns 401), so log metrics require owner/dashboard access |
| 13.5 | User behavior | Partially working | GA4 + Consent Mode v2 live; calculators/converters and unit/currency switching are live features. No evidence of a configured behaviour suite covering calculator use, chart interaction, saved assets, return visits and feedback as one monitored set |

## Phase 14 — Automated quality gates & testing

| § | Sub-section | Verdict | Evidence |
|---|---|---|---|
| 14.1 | Technical checks | Partially working | validate.yml runs check-i18n, check-retail, check-costs, check-datasets, check-icons.py + a full build under the 20,000-file cap; check-seo and check-wiring also exist. Not CI gates yet: broken-internal-link, invalid-JSON-LD and noindex-conflict checks as specified; GEO Optimizer/SEOnaut are smoke-tested only; SiteOne not run (flagged clone — do not build/run) |
| 14.2 | Keyword checks | Partially working | check-kw2 enforces the denylist + record guards and the satisfiability/evidence standard; but batches B2–B10 are not all merged, so cluster→page mapping and cannibalisation coverage cannot yet be complete |
| 14.3 | Data checks | Partially working | check-costs / check-retail / check-datasets gate conversions and datasets in CI. Open: delay/estimate labelling needs fuller UI surfacing; per-source licensing/freshness audit not completed |
| 14.4 | Rendering checks | Partially working | Core rendering is proven (prices in raw initial HTML, byte-identical for all crawlers, no JS needed, no Cloudflare challenge). Not proven as automated gates: chart layout-shift and table-accessibility checks; CWV unmeasured |
| 14.5 | International checks | Partially working | check-i18n in CI; TRANSLATION-QA: structural QA over all dicts (key/placeholder parity) with fixes in PR #354. Open: 41 SEOnaut hreflang-mismatch alerts to triage; translation validation is structural, not human (see P10) |
| 14.6 | Release gate | Partially working | validate.yml + the 20,000-file cap + full build act as a real gate; foundation fixes mostly merged (#357–#367). The deployment half of the gate is not in force until PR #368 merges |

## Phase 15 — Implementation priority & rollout (state per priority)

| § | Priority | Verdict | Evidence |
|---|---|---|---|
| 15-P1 | Priority 1 — Critical foundation | Partially working | Audits done; canonical/hreflang structurally sound; robots/sitemap live; IndexNow fixed (#365); foundation fixes mostly merged (#357–#367). Outstanding: PR #368 open, CWV unmeasured, external indexing still 0 |
| 15-P2 | Priority 2 — High-value search coverage | Partially working | Core asset/category pages, calculators/converters and localised pages live across both hosts (97 languages); expansion continues in batches — coverage is built, not finished |
| 15-P3 | Priority 3 — Keyword intelligence expansion | Partially working | B0/B1 merged; B2–B6 open PRs #369–#373; B7–B10 records prepared; 330 records / 11 batches for 164 assets + 166 USD pairs |
| 15-P4 | Priority 4 — AI search readiness | Partially working | AI crawler accessibility verified (21 named agents allowed, all 200); structured-data fixes #360/#367 merged. Gaps: ai_discovery = 0 on both hosts, AI panel first reading due 2026-12-10, MCP missing |
| 15-P5 | Priority 5 — Authority & distribution | Partially working | Widget/CSV distribution and Telegram distribution live; genuine comparison pages live. Not started: original-research outreach, 50-site outreach, Reddit/YouTube, remaining social brand presence |
| 15-P6 | Priority 6 — Continuous optimization | Partially working | Feedback loops exist in embryo (weekly AI panel, quarterly SEOnaut plan, evidence-driven keyword batches), but with 0 indexed pages and no AI-panel reading yet there is no measured-performance series to optimise from |

## Phase 16 — Final acceptance criteria (state per group)

| § | Acceptance group | Verdict | Evidence |
|---|---|---|---|
| 16-Technical | Technical acceptance | Partially working | Crawlable, initial-HTML content, canonical, hreflang, sitemap eligibility and robots all verified (SEOnaut sample: 112 pages, 0 critical, 0 noindex, 0 robots-blocked). CWV are **not** measured and mobile usability is not formally verified — acceptance cannot be signed off |
| 16-Keyword | Keyword acceptance | Partially working | Real inventory exists (164 assets + 166 USD pairs, 97 languages, 215 countries); intent/evidence classification and denylist guards run. Batches B2–B10 incomplete; translation quality validated structurally only |
| 16-Data | Data acceptance | Partially working | Prices carry source + timestamp; FRED history stored permanently in own Postgres; conversions CI-tested. Delayed/indicative labelling needs fuller UI surfacing; per-source licensing audit not done |
| 16-AI | AI acceptance | Partially working | Retrieval-crawler access and no-JS understandability proven; sources/timestamps present. Citation-test repeatability cannot be demonstrated until panel readings exist (first due 2026-12-10) |
| 16-User | User acceptance | Partially working | Users can find assets, convert currency/units, and see prices in initial HTML on both hosts; value-beyond-a-number is growing (calculators, My Gold, briefs). Freshness obviousness and mobile reliability are not formally acceptance-tested |


---

## Owner's Arabic additions (A1–A11)

| § | Item | Verdict | Evidence |
|---|---|---|---|
| A1 | AI crawler table (name / function / JS execution / verification method) | Partially working | CRAWLER-AUDIT §2–3: crawlers individually tested (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot et al. — all 200, byte-identical) and robots.txt names 20+ agents with Allow. The formal table with JS-execution + IP-verification columns is not yet a finished artefact |
| A2 | Engine-behind-platform map (Bing → ChatGPT/Copilot priority) | Verified working | PLAN-EVALUATION additions verdict: Bing priority for ChatGPT is confirmed and already factored into our submission priorities |
| A3 | WAF / Cloudflare default-blocking warning | Verified working | CRAWLER-AUDIT §7: Bot Fight Mode OFF and verified; AI Labyrinth off; no challenges served to any of the 12 tested bots — the risk is managed, not merely warned about |
| A4 | noindex is not a crawl-budget block | Partially working | No misuse in practice (SEOnaut crawl: 0 noindex, 0 robots-blocked pages), but the rule is not yet written into the project's crawl/indexation guidance as prescribed |
| A5 | Worked oil keyword examples by market | Partially working | The keyword programme is asset-by-asset with per-market intent (nickel is the worked template), but the energy batch B3 is still in flight, so the oil-by-market worked set (general Arabic / Egypt / Gulf / EN / RU / ZH; global vs local vs calculator intent) is not yet delivered |
| A6 | Local oil benchmarks & gallon-vs-litre examples | Partially working | The unit/currency conversion system is live and CI-tested (check-costs); no evidence that Dubai/Oman, Murban and Urals benchmarks plus per-country gallon/litre treatment are documented/covered as the worked example requires |
| A7 | Specific ASO numbers (Play title 30 / short desc 80 / iOS keywords 100) | Partially working | The numbers are correct (standard Play/App Store limits) and will be applied to the listing pack; the pack exists (`~/workspace/gp-app-build/PLAY-LISTING-PACK.md`) but is owner-to-apply, and there is no iOS app for the 100-char keyword field |
| A8 | CWV threshold numbers (good/poor) + TTFB | Partially working | Thresholds are standard and adopted as the yardstick, but the measurement they judge is missing — official CWV measurement via Unlighthouse not yet run (same gap as §1.9) |
| A9 | Competitor-comparison legality detail + ads bidding on competitor names | Partially working | Comparison half in place: deep comparison pages live under honest/dated, no-logo/no-trade-dress rules. Ads half is moot by owner economics: bidding on competitor names is legal, but paid ads are ruled uneconomic, so it will not be exercised |
| A10 | Timeline expectations (AI weeks / search 2–4 mo / authority 12–24 mo) | Verified working | PLAN-EVALUATION: the timelines are adopted as the official expectations framework |
| A11 | 50–200 AI test questions monthly | Partially working | A weekly AI-visibility panel/cron exists, but the prescribed monthly 50–200-question set is a concrete upgrade not yet implemented; first panel reading due 2026-12-10 |

## Owner's problems table (P1–P11) — verdict = is the prescribed fix in place?

| § | Problem → prescribed fix | Verdict | Evidence |
|---|---|---|---|
| P1 | Plan doesn't know our project → project-facts appendix; first tasks = reduce builds + fix IndexNow | Partially working | IndexNow fixed (#365, diff-based); the owner executed cadence step 3, but PR #368 (the cadence workflow itself) is still open and no formal project-facts appendix to the plan exists yet — this audit's header + inventories are the working substitute |
| P2 | Oversized scope (~25 reports) → Phase 0 ≤ 3 days, merge into 3–4 files | Partially working | Consolidation adopted as a rule (this Phase 0 ships as one audit + one inventories folder); the pre-existing `~/workspace/gp-growth/` corpus still runs to dozens of separate files |
| P3 | Example URLs aren't ours → explicit "our URLs are fixed, examples illustrative" | Verified working | Illustrative URLs never touched the fixed production routes `/{lang}/{country}/{asset}/`; no URL migration was made on the basis of plan examples |
| P4 | Who-does-what undefined → split agent tasks vs owner tasks | Partially working | Owner-only items are identified and tracked in practice (GSC/Bing submissions, GA4 retention, Wikidata deletion, Play listing pack, social accounts, Cloudflare token); the formal split is applied in section C of this document rather than in a standalone artefact |
| P5 | No timing / priority → 90-day plan | Partially working | Expectation timelines adopted (A10) and Phase 15 priorities accepted as the framework; a dated 90-day schedule is not yet a delivered artefact |
| P6 | Backlinks too generic → widget, CSV downloads, 50-site outreach, Reddit + YouTube | Partially working | Widget LIVE (/embed/GOLD 200, /widget.js 200; plugin + Chrome extension built) and CSV/data downloads exist via the API; the 50-site outreach and Reddit/YouTube presence have NOT started |
| P7 | Plan doesn't state Bing priority for AI → add addition #2 | Verified working | Same evidence as A2 |
| P8 | Keywords for ~400 assets at equal depth → top 30–40 assets × top countries in full, rest from GSC after launch | Partially working | Prioritisation exists in practice (batches sequenced, nickel as template, B0/B1 first), but the standing programme is still all 164 assets + 166 pairs in 11 batches, and the "rest from Search Console after launch" leg cannot run while indexed pages = 0 |
| P9 | No cost cap → clear budget, free tools first | Verified working | Free-only + clean-licence rule settled by the owner; the adopted stack is all MIT-verified free tools (GEO Optimizer, SEOnaut, advertools; SiteOne held) per FREE-TOOLS-SMOKETEST and OPENSOURCE-SEO-GEO-TOOLS; paid-data tools explicitly excluded |
| P10 | No human translation review → human reviewer for top-20 pages in each main language | Missing | TRANSLATION-QA is structural QA only and states explicitly it is NOT a native-speaker review; no native human review has been commissioned; two terminology decisions still pending owner (hundredweight/bushel native terms; a Chichewa calque) |
| P11 | Data-source licensing treated lightly → replace Yahoo/scraped series with licensed sources before API sales or ads | Missing | FRED is a clean public source, but the per-source licensing audit has NOT been done, so no Yahoo/scraped series has yet been identified-and-replaced under this fix |


---

# C. IMPLEMENTATION GAPS — ordered by the plan's Phase 15 priorities

Size: S ≤ ~2 h · M ≈ half-day to 2 days · L ≈ multi-day programme. Owner: **agent** = Muse-executable · **owner** = Nayf/reviewer action.

## Priority 1 — Critical foundation

| # | Gap (§) | Size | Owner | Note |
|---|---|---|---|---|
| 1.1 | Indexation workstream (baseline #1; §15-P1) | L | agent | 0 externally indexed pages is the binding constraint on the whole programme; per-pattern indexation audit due ~2026-12-16; engine queues themselves are external |
| 1.2 | World deployment freeze (§1.8, §14.6, P1) | S | owner | PR #368 must merge; until then world gets no deployments (owner accepted the trade-off when executing step 3 early) |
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
| 3.1 | Batch completion B2–B10 (§2.3, §2.4, §2.6, §14.2, §15-P3) | L | agent | In flight: PRs #369–#373 open (B2–B6), records prepared (B7–B10); ~100 h programme remainder, build-contention-bound |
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
- **Reviewer:** PR #368 (cadence) and PRs #369–#373 (keyword batches B2–B6) await merge; the agent never merges.
- **Sandbox-flagged tree:** `~/workspace/goldenprice-backend` was not touched; all repo evidence came from un-flagged worktrees, the connector, records, and live fetches. SiteOne Crawler was **not** built or run (flagged clone, no owner go-ahead).

# E. OPEN DISCREPANCIES

1. **Language split:** newest worktree source = 50 main + 47 world-only (97 total) vs 51 + 46 in earlier records — re-verify against current main before citing the split. (Total 97 is not in doubt.)
2. **Sitemap counts — resolved in this pass:** apex 50 children, world 48 children (live). Older figures (51 apex / 40 world) are superseded.
3. **security.txt — resolved:** live 200; the 2026-12-05 audit's 404 note is stale.
4. **Asset count semantics:** "164 assets" = catalog lines; unique slugs = 157 (gap 1.11). The keyword programme's per-asset state (KEYWORD_STATE.json) is keyed to the 157 unique slugs + 166 B7 currency records.
