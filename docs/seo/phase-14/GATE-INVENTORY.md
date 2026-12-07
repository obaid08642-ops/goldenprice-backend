# Phase 14 — Gate inventory: §14.1–§14.6 item by item

State read at main `b710ae5c` (2026-12-07). Three different things are
kept separate throughout, because Phase 0's "partially working" verdicts
blurred them: **(i)** a checker exists, **(ii)** it runs in the local
`npm run check` / `npm run build` chains, **(iii)** it runs in PR CI
(`validate.yml`). A gate that exists but never runs in CI is not a gate.

**The headline structural finding:** `validate.yml` on main runs only 5 of
the 10 checkers (i18n, retail, costs, datasets, icons) and then builds with
**bare `npx astro build`**, which bypasses the entire post-build gate
chain — check-card-domain and world-redirects have never run in PR CI, and
neither would check-schema (Phase 6) or the Phase 14 checkers. The repair
is Paste 1 in CI-WIRING.md (`npm run check` step + `npm run build`).

## §14.1 Technical checks

| Plan item | Gate | Runs where | State |
|---|---|---|---|
| Missing title | check-seo (source: Base.astro carries `<title>`) + **check-pages (NEW, this PR): per-page title presence over dist** | check: local · CI after Paste 1 | closed by this phase |
| Duplicate title | **check-pages (NEW): duplicate-title census over dist** (Phase 4 verified 0 duplicates by census; now executable) | build chain (this PR) | closed by this phase |
| Missing H1 | **check-pages (NEW): exactly-1-`<h1>` per content page** | build chain | closed by this phase |
| Missing/invalid canonical | check-seo (source hook) + **check-pages (NEW): canonical present, absolute https, self-referencing** | check + build | closed by this phase |
| Broken hreflang | check-seo (alternates hook, x-default) + Phase 1's html-lang fix + Phase 7's reciprocity census (32,718 URLs, 0 failures — executed, not a CI gate) | check: local · CI after Paste 1 | closed (census re-runs per phase, not per PR — proportionate: alternates are template-generated) |
| Missing required metadata | check-seo (description/OG/twitter hooks) + **check-pages (NEW): per-page meta description** | check + build | closed by this phase |
| Broken internal links | **check-links (NEW, this PR): every internal anchor + hreflang href resolves to a dist file**; live-side: SiteOne Run B (957 URLs, 0 broken) | build chain + crawl gate | closed by this phase |
| Incorrect status codes | SiteOne crawl gate (404/5xx ceilings = 0, both hosts) + Phase 13's daily uptime cron | post-deploy | closed by this phase |
| noindex conflicts | **check-pages (NEW): noindex ∩ sitemap = fail; sitemap URL without a file = fail; indexable page missing from sitemaps = fail** (Phase 3/7 censuses verified the state; now executable) | build chain | closed by this phase |
| Sitemap inconsistencies | check-pages (above) + check-seo (endpoint/lastmod presence) + Phase 7's lastmod gate (in Phase 7's staged check-seo) | build + check | closed |
| Invalid JSON-LD | **check-schema — Phase 6's staged delta** (wired into its build chain; census-proven). Not on main until Phase 6 merges | build chain (post-P6) + CI after Paste 1 | closed by Phase 6 + Paste 1 |
| Missing essential HTML content | check-pages (title/H1/description floor) + §14.4 live evidence below | build chain | closed |

## §14.2 Keyword checks

| Plan item | Gate | State |
|---|---|---|
| Every target cluster maps to a valid page | Phase 2's KEYWORD_TO_URL_MAP.csv (3,145 rows, on main) is the map; check-links now proves every linked target exists in dist; the map itself is regenerated per batch, not per PR | closed (map + link gate compose) |
| No two pages unintentionally target the same intent | check-kw2 guards + Phase 2's satisfiability model + Phase 4's duplicate-title census (now check-pages) | closed |
| Every generated keyword has an evidence classification | check-kw2 (record guards; the §7 safety metric 11,332/56,770 stands in its output) | closed — runs in `npm run check`; CI after Paste 1 |
| Unsupported combinations rejected | check-kw2 denylist (asset-scoped gold F7f exception incl.) | closed, same wiring note |
| Unvalidated translations not published automatically | the SKIP-set parity guard inside check-kw2 (inflected languages stay dark in both layers until native review) | closed, same wiring note |
| Keyword-stuffing rules not present | Phase 10 verified repo-wide: no meta-keywords element exists; check-seo's placeholder guard covers verification metas | closed by verification |
| Every indexable page has a clear search purpose | Phase 3's census (0 pages < 300 words; class minimums 1,557–4,596) + check-pages' content floor | closed |

## §14.3 Data checks

| Plan item | Gate | State |
|---|---|---|
| Price freshness | Phase 5's runtime layer: `/api/freshness` + the 15-minute freshness monitor + status taxonomy (runtime, by design — freshness is a live property, not a build property) | closed (Phase 5) |
| Source presence | check-cities / check-datasets / check-retail evidence rules (primary-source URL + verbatim quote + plausibility) — retail/costs/datasets run in CI today; **check-cities runs in no chain** (manual only) — recorded as a residual wiring gap, one line in `npm run check` when the cities layer next changes | closed with one named residual |
| Unit / currency correctness | check-costs + check-retail conversion gates (CI today) + Phase 5's `validatePrice`/`validTimestamp` unit tests (13/13, in Phase 5's staged delta) | closed |
| Timestamp correctness | Phase 5's `validTimestamp` + backfill skip rule (tests above) + Phase 7's lastmod honesty gate | closed |
| Conversion accuracy | check-costs/check-retail (above) + Phase 9's integration battery (currency/unit math verified, in its report) | closed |
| Data status accuracy | Phase 5's 8-state taxonomy tests (status never claims "open" without a holiday calendar) | closed |
| Missing-value handling | Phase 5: missing prices never fabricated, proven by test; check-datasets' empty-file rejection | closed |
| **Backend tests in CI** | **none today** — `node --test tests/` is Paste 1's new step | closed by Paste 1 |

## §14.4 Rendering checks

| Plan item | Evidence / gate | State |
|---|---|---|
| Initial HTML contains essential content | Re-verified live 2026-12-07: the served apex gold page carries the full price, tables and FAQ in its initial HTML (text fetch, no JS executed). The model was proven byte-identical-for-crawlers in Phase 0/1 | closed by live verification |
| Crawlers can access the page | Phase 8's robots re-verification + SiteOne Runs A–C (every sampled URL fetched successfully as a crawler UA) | closed |
| Main data not hidden behind JS | same live fetch — prices are in the served HTML; JS polling only refreshes | closed |
| Mobile layout works | Phase 1's template work + Lighthouse mobile harness (local, `tools/lh`) | closed (lab) |
| Tables are accessible | SiteOne accessibility category is the only automated signal (8.4 on both 7-page samples; Run B names the real gaps: 442 unnamed icon controls, 102 unlabelled form inputs — component follow-ups in §16). No dedicated axe-style CI gate exists; adding one is a named extension, not silently claimed | **partial — named** |
| Charts do not cause layout shifts | Phase 1 closed CLS structurally (0.000 in lab + live world sweep); the apex live re-sweep stays open with the §1.9 residual until apex deploys — deployment-bound, not a Phase 14 item | closed agent-side; live residual in §1.9 |

## §14.5 International checks

| Plan item | Gate | State |
|---|---|---|
| Language / country routes | check-wiring (registry ↔ dicts ↔ matrix, both build sets) | closed — CI after Paste 1 |
| Locale formatting | dict-driven rendering + check-i18n key/placeholder parity (97/97) | closed — in CI today |
| Hreflang reciprocity | Phase 7 census (0 failures over 32,718 URLs) + check-links now validates alternate hrefs resolve | closed |
| Canonical consistency | check-pages self-referencing rule, both build sets | closed by this phase |
| Translated metadata | check-i18n parity (structural). **Human/native review is not automatable** — it is the plan's P10 item, owner-bound (native reviewers), named here so the gate inventory does not pretend otherwise | partial — owner-bound by nature |
| Correct local currency / units / timezone | countries.ts registry is the single source; check-wiring validates the matrix; per-country currency rendering is template-generated from it | closed |

## §14.6 Release gate

The plan's seven conditions, mapped to the composed gate as it now stands:

| Condition | Enforced by |
|---|---|
| Content is valid | check-pages + check-schema (post-P6) in the build chain |
| Data is available | check-retail/costs/datasets/cities evidence gates + Phase 5 runtime validation |
| Target URL is correct | check-links + check-pages (sitemap ↔ dist) |
| Metadata unique and accurate | check-pages (duplicate titles, per-page description) |
| Canonical and hreflang valid | check-pages + check-seo + check-wiring |
| Page is useful | Phase 3's word-count census standard (re-verified per phase) + keyword satisfiability (check-kw2) |
| Page passes technical tests | the whole chain above, in PR CI after Paste 1, in every production/cadence build immediately on merge |
| Deployment half | batched cadence (#368, live) + **SiteOne post-deploy crawl gate** (Paste 2) + GEO regression watch (Paste 3) |

**File-cap arithmetic (§14 touches the cap):** this phase's delta adds
**+0 dist files** (two scripts under `web/scripts/`, one `package.json`
line, docs). Combined Phase 4–14 staged tree stays **19,998/20,000 —
headroom 2 files**. No page-adding work exists in §14; nothing was sized
or shrunk for cap reasons.
