# SEO BASELINE — plan §0.4, final form (2026-12-06)

> The §0.5 `SEO_BASELINE.md` deliverable. Every one of the plan's 17 baseline metrics ends in **exactly one state**:
> **Measured** (value + source + date — nothing invented) or **Owner-console-bound** (the number exists only inside an owner console; the exact console + screen is named). Baseline frozen at Phase 0 sign-off, 2026-12-06 (evening, +03). Main tip at freeze: `18d23d51`.

| # | Metric (§0.4) | State | Value / where it lives |
|---|---|---|---|
| 1 | Indexed URLs | **Measured** | **0 externally visible indexed pages** on any engine, both hosts. Source: `site:` probes + indexation findings, DEEP-AUDIT-2026-12-06 (2026-12-06). Owner cross-check screen: GSC → Pages report (its internal "discovered" counter read ~20,272 on 2026-12-02/03 — discovered ≠ indexed). Per-pattern indexation audit due ~2026-12-16. |
| 2 | Valid / invalid sitemap URLs | **Measured** | Apex sitemap index → 200 with **50 child sitemaps**; world index → 200 with **48 children** — both re-counted live at sign-off (2026-12-06). Sampled child URLs resolve 200 with self-matching canonicals; **0 invalid URLs found** in samples. Sources: live fetch 2026-12-06; CRAWLER-AUDIT §3/§5. |
| 3 | Organic impressions | **Owner-console-bound** | Google Search Console → property **radarprice.org (Domain)** → **Performance → Search results**. Not readable by the agent; not invented. |
| 4 | Organic clicks | **Owner-console-bound** | Same screen as #3 (Performance → Search results, Clicks). |
| 5 | Average positions | **Owner-console-bound** | Same screen as #3 (Performance → Search results, Average position). |
| 6 | CTR | **Owner-console-bound** | Same screen as #3 (Performance → Search results, CTR). |
| 7 | Crawl errors | **Owner-console-bound** | Authoritative figures: GSC → **Pages** ("Why pages aren't indexed") and **Settings → Crawl stats**; Bing Webmaster → site radarprice.org → **Reports & Data → Crawl Information**. Interim agent-side evidence (not a substitute): SEOnaut sample crawl of /en/eg/ — 112/112 pages HTTP 200, 0 critical issues, 0 robots-blocked (FREE-TOOLS-SMOKETEST, 2026-12-06). |
| 8 | Core Web Vitals | **Measured** | **No measurement exists** — verified absence across the entire evidence base (no LCP/INP/CLS lab or field figures anywhere, 2026-12-06). This is an agent-side gap, not an owner item: the Unlighthouse lab pass is Phase 1 gap 1.3 and blocks §16 Technical acceptance until run. |
| 9 | Server response times | **Measured** | Indicative only (sandbox-egress curl, not field data): apex `/en/eg/gold/` TTFB 4.75 s / total 4.85 s; world `/en/om/` TTFB 1.17 s / total 1.26 s. Source: live curl `-w`, 2026-12-06. Field TTFB comes with the Phase 1 CWV pass (#8). |
| 10 | Broken internal links | **Measured** | **0 broken** in the sampled crawl: 68,032 internal links recorded across 112 pages, no broken-link class reported. A full-site crawl has not yet run (quarterly SEOnaut cadence adopted). Source: FREE-TOOLS-SMOKETEST §2, 2026-12-06. |
| 11 | Redirect chains | **Measured** | Sampled chains are **single-hop only**: http→https 301; no-trailing-slash→slash 308; www and pages.dev mirrors 301-canonicalised to the apex. No multi-hop chains found. Source: DUP-AUDIT §3b/§3c/§3d, 2026-12-05. |
| 12 | Duplicate titles / descriptions | **Measured** | Near-clean: **1 title collision** (currencies page vs `/{lang}/us/rates/` share "Exchange rates against USD") + **3 long titles** in the 112-page sample. Sources: DUP-AUDIT §7 (2026-12-05); FREE-TOOLS-SMOKETEST §2 (2026-12-06). Fix tracked as gap 1.16. |
| 13 | Missing canonical tags | **Measured** | **0 missing** in all samples: 7/7 self-match (2026-12-05), cross-host cases correct (2026-12-06), both live samples at sign-off correct (apex self-referencing; world `/en/om/` → apex by design). Sources: CRAWLER-AUDIT §5; DEEP-AUDIT; live curl 2026-12-06. |
| 14 | Missing hreflang relationships | **Measured** | Clusters are **structurally complete and reciprocal** in all samples (each country's published set exactly, x-default present, cross-host consistent). Open finding, not an absence: **41 `ERROR_HREFLANG_MISMATCHING_LANG` alerts** in the SEOnaut sample, untriaged (gap 1.12). Sources: DUP-AUDIT §1; DEEP-AUDIT; FREE-TOOLS-SMOKETEST §2. |
| 15 | Missing structured data | **Measured** | Asset pages **complete**: 4 JSON-LD blocks, all parse (WebPage, BreadcrumbList, FAQPage, Dataset — Dataset carries creator, license, data-derived dateModified, temporal/spatial coverage, variableMeasured). Coverage across *all* templates is partial (GEO Optimizer schema sub-score 9/13 on apex gold). Sources: CRAWLER-AUDIT §5; live fetch 2026-12-06; FREE-TOOLS-SMOKETEST §1. |
| 16 | AI crawler requests (identifiable) | **Owner-console-bound** | Request *volume* lives in Cloudflare only: dashboard → zone **radarprice.org** → **Analytics & Logs → HTTP Traffic** (or the owner re-issues a read-only Analytics API token — the previous token was deleted; the API currently returns 401). Crawler *access* is separately proven open by live fetch (12 UAs, all 200, byte-identical). |
| 17 | Existing AI citations / referral traffic | **Measured** | **No readings exist yet** — the weekly AI-visibility panel is configured (Mondays ~09:00 Riyadh) and its **first real reading is due 2026-12-10**, which starts the series. GEO Optimizer's ai_discovery = 0 on both hosts is a *readiness* score, not citation evidence, and is not counted here. Sources: AI-VISIBILITY-PANEL.md; FREE-TOOLS-SMOKETEST §1. |

**Tally:** 11 Measured (#1, #2, #8, #9, #10, #11, #12, #13, #14, #15, #17) · 6 Owner-console-bound (#3, #4, #5, #6, #7, #16) · 0 invented.

**Owner screens, consolidated** (the only owner reads Phase 0 leaves behind):
1. **GSC** (search.google.com/search-console, Domain property `radarprice.org`): Performance → Search results (#3–#6); Pages + Settings → Crawl stats (#7, #1 cross-check).
2. **Bing Webmaster** (bing.com/webmasters, site radarprice.org): Reports & Data → Crawl Information (#7).
3. **Cloudflare** (dash.cloudflare.com, zone radarprice.org): Analytics & Logs → HTTP Traffic (#16) — or re-issue a read-only API token.
