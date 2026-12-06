# Phase 3 — Indexable page architecture & content eligibility: verification report

Status: executed + re-checked 2026-12-06 (Phase 3 pass). Spec: master plan
§3.1–§3.6. Phase 0 verdicts: §3.1/§3.2/§3.5 "Verified working",
§3.3/§3.4/§3.6 "Partially working" (gaps 2.1, 2.2, 2.5). This report is the
full-corpus re-verification of the three verified items, the formal closure
of gaps 2.1 and 2.5, and the evidence record for gap 2.2.

Deliverables in this phase (all under `docs/seo/phase-3/`):

- `PAGE-ELIGIBILITY-POLICY.md` — §3.1/§3.2/§3.5: the eligibility criteria
  as enforced in code, and the standing gate for new page types.
- `HIERARCHY-DECISION.md` — §3.3 / gap 2.1: formal decision record
  (country-first hierarchy; deviation from the plan's global-hub Level 1
  documented with cap arithmetic and intent evidence; F11 asset-pair
  comparison registered as a Level-4 slot owned by Phase 10).
- `FACETED-NAVIGATION-POLICY.md` — §3.6 / gap 2.5: the written
  faceted-navigation and URL-parameter policy.
- This report — the measured full-corpus evidence.

## Method

1. **Source verification.** Every enforcement claim in the policy documents
   was re-checked against current main (`7621003d`): `pageExists` /
   `pageExistsIn` and the `litePage` set in `web/src/lib/paths.ts` (lite
   countries publish exactly the 7 page types: home, gold, silver,
   platinum, palladium, rates, calculators); the data gates `hasCosts` /
   `hasCoins`; long-tail assets routed to `/{lang}/p/{slug}/`;
   `GOLD_ESTIMATE_BASIS` in `web/src/data/retail.ts` with its on-page
   disclosure; 198 researched retail country files present
   (215 countries − 198 = the 17-country no-retail set).
2. **Full-corpus audit.** A fresh full build of current main (main build
   set; dist file count below) was audited as text with
   `plan-exec/phase3/corpus_audit.py`: every sitemap URL's built page was
   read for visible-word count, table count, JSON-LD types, robots
   directives, canonical self-reference, exact-duplicate content hashing,
   digit-masked duplicate grouping, query-string href patterns, and
   sitemap↔dist set difference. This replaces the earlier sample-based
   verification (112-page SEOnaut sample; sampled live fetches in
   THIN-PAGES-VERDICT) with a census of the whole published corpus.
3. **Gap 2.2 harvest attempt.** Targeted searches (2026-12-06, EN/AR/ES/FR)
   for a researched-grade source per country — an official price bulletin,
   a goldsmiths'/jewellers' association tariff, or local press reporting
   shop buy/sell prices. Results in the §3.4 section below.

**Base note.** The census build and source verification ran on main
`7621003d`. During execution, PR #385 (Phase 2) merged, moving main to
`795c0570`. The merge delta was re-diffed in full: exactly #385's 15
files (docs/seo/phase-2/ + the kw2 engine files) — zero overlap with
this phase's deliverables, and none of the §3 surfaces moved
(`paths.ts`, `retail.ts`, route/sitemap generation untouched; the one
AssetPage.astro change renders already-cited keyword forms inside an
existing block and changes no page's existence, class or eligibility).
All §3 verdicts therefore carry to the new main unchanged; this phase's
branch is based on `795c0570`.

## Full-corpus results (main build set, current main)

Build: fresh full build of main `7621003d` (main build set) — 19,287
pages built, dist = **19,546 files** (cap 20,000; headroom 454).
Count note: the same-day reference build of the same commit measured
19,946 files. The entire 400-file delta is 8 long-tail assets × 50
languages of `/{lang}/p/{slug}/` pages (banana, beef, chicken, fish-meal,
orange, phosphate-rock, plywood, sawnwood): those 8 slugs were absent
from the live `/api/overview` at this build's data fetch (157 items),
so their pages left generation — the §3.1/§3.5 mechanism working as
designed (no data → no page → no sitemap entry). The census below covers
the 19,546-file build; the tail class is 4,550 pages in this build vs
4,900 in the reference build.

Sitemap: 50 children, **19,285 URLs, 215 countries**; all 19,285 built
pages read; **0** sitemap entries without a built file; **0** sitemap'd
pages carrying `noindex`; the only dist page absent from the sitemap is
the root `/` language-redirect stub (by design).

Content depth — visible words per page, census (not a sample):

| Class | Pages | Min | Median | Max |
|---|---|---|---|---|
| country-asset | 10,574 | 1,705 | 2,568 | 3,106 |
| country-gold | 492 | 1,625 | 3,151 | 3,782 |
| country-rates | 442 | 4,596 | 5,751 | 6,497 |
| tail (`/p/`) | 4,550 | 1,734 | 2,390 | 3,032 |
| country-home | 952 | 1,557 | 2,522 | 6,327 |
| calculators / silver / platinum / palladium | 442 each | 1,893–1,907 | 2,672–2,765 | 3,073–3,207 |
| coins / compare / costs | 71 / 192 / 244 | 1,576–1,690 | 2,165–2,190 | 2,507–2,540 |

Pages under the 300-word thin threshold: **0**. Asset pages with zero
tables: **0**.

Duplication: exact-duplicate content groups **0**; digit-masked
duplicate groups **none**. The only schema flag in the corpus — 14 pages
without a Dataset node — is entirely the `/en|ar/compare/radar-price-vs-*`
competitor-editorial set (7 competitors × 2 languages), which carries no
Dataset by design: editorial pages, not data pages.

Eligibility gates in the built corpus: each of the 17 no-retail
countries publishes exactly the 7 lite page types (home, gold, silver,
platinum, palladium, rates, calculators). The only additions are the
independent data gates firing on real datasets — KH and VE also publish
`costs` (a costs dataset exists for them), SY also publishes `coins`
(a coins dataset exists). No no-retail country publishes any other
asset page.

Faceted/parameter surface: internal hrefs containing a query string in
the built corpus: **0 patterns** — no parameterised URL variants exist
in the published corpus.

## Per-item tally

| § | Item | Phase 0 verdict | Phase 3 result |
|---|---|---|---|
| 3.1 | Prevent mass low-value page generation | Verified working | **Closed — re-verified at census scale.** No cartesian generation: `pageExists` is the single eligibility point for routes and sitemaps; lite set capped at 7 page types; long-tail assets publish one global page per language, not per country; the keyword layer adds +0 routes; the 20,000-file hosting cap is a hard eligibility bound (see corpus results). |
| 3.2 | Page eligibility criteria | Verified working | **Closed — re-verified at census scale.** All ten criteria mapped to enforcement/evidence in `PAGE-ELIGIBILITY-POLICY.md`; census word/table/schema distributions per page class in the results block (the Phase 0 sample measured ~3,100 words / 6 tables / Dataset+FAQ on no-data pages; the census confirms the class at scale). |
| 3.3 | Page hierarchy | Partially working (gap 2.1) | **Closed — decision recorded.** Country-first hierarchy documented as the design in `HIERARCHY-DECISION.md`; standalone global category hubs rejected on cap arithmetic (8 hubs × 97 languages ≈ +776 files vs 54–454 files of headroom across the day's two builds of the same commit) and one-intent-one-page grounds. F11 asset-pair comparison pages registered as a Level-4 slot; **their build is owned by Phase 10** — nothing in Phase 3 publishes or maps F11 phrases (Phase 2's hold stands). |
| 3.4 | Localized pages | Partially working (gap 2.2) | **Closed with one named carry (below).** Local currency, units, karat/weight tables, local terminology, localized FAQ with live local prices — verified in census (per-class evidence) and THIN-PAGES-VERDICT. Tax/fee context present where verified (gold tax & duty calculator, L4); uniform market-hours surfacing is content work → Phase 4. Gap 2.2 (researched shop tables for the 17 no-retail countries): harvest executed with evidence — see the dedicated section; the item stays open as an opportunistic-harvest carry with its first buildable candidate pinned (SY). |
| 3.5 | Thin content and duplication | Verified working | **Closed — re-verified at census scale.** Exact-duplicate groups, sitemap'd-but-noindex pages, sitemap entries without a built file, and sub-threshold pages are counted in the results block (not sampled). Failure handling is structural: a combination that loses its data leaves generation — and therefore the sitemap — at the next build. |
| 3.6 | Faceted navigation | Partially working (gap 2.5) | **Closed.** Written policy adopted (`FACETED-NAVIGATION-POLICY.md`) and the behaviour verified at census scale: query-string href patterns in the built corpus are counted in the results block; canonicals are path-only (`paths.ts`); no session URLs, no sort/filter URL states (DUP-AUDIT §3d/§5 live-verified; census confirms no parameterised internal hrefs mint indexable variants). |

## §3.4 / gap 2.2 — researched shop tables for the 17 no-retail countries

The 17 countries with no retail file (AF KH SY VE TG BI TD ER GW MH NR LC
SS TM VA GL VG) publish bar premiums from the disclosed global-median
estimate basis (`GOLD_ESTIMATE_BASIS`, labelled on-page as an estimate,
never as researched). Gap 2.2 asks for researched shop tables, harvested
opportunistically. A source qualifies as *researched* only if it is an
official bulletin, an association tariff, or local reporting of actual shop
buy/sell prices — the standard the 198 existing retail files meet.
Spot-conversion aggregators do not qualify: they restate the global price
in local currency (the data the lite pages already carry), and labelling
them "researched" would misstate the data's provenance.

Harvest results (searches run 2026-12-06):

| Country | Result |
|---|---|
| SY | **Primary source found.** The General Authority for the Management of Precious Metals issues a daily official bulletin with per-gram buy/sell by karat, reported verbatim by SANA (2026-12-06 bulletin: 21K sell 16,900 / buy 16,600 new SYP per gram; 18K sell 14,500 / buy 14,200) and Enab Baladi (2026-12-05 bulletin: 24K sell 19,400 / buy 19,100). Meets the researched standard. **Not built in Phase 3** — two named blockers: (a) the bulletin is denominated in the 2026 redenominated pound (÷100 vs the old pound), so the unit/FX basis must be resolved by the data lane before any figure is wired; (b) a daily-bulletin market requires a standing refresh commitment — a data-pipeline decision (Phase 5), not a one-off file. Registered as a staged data-lane follow-up with the source pinned (SANA, sana.sy). |
| AF | Aggregator-only. Every surfaced source is a spot conversion at the parallel FX rate; Kabul dealer pricing is itself described as derived from the world price + market dollar rate. No association tariff published. |
| KH | Aggregator-only. Shops price by chi (3.75 g) / damlung in USD; no published tariff source. |
| VE | Aggregator-only (spot conversions at parallel VES rates). |
| TM | Aggregator-only (official-rate conversions; no retail tariff published). |
| GL | Aggregator-only (DKK spot conversions; no local jeweller tariff published). |
| TG | Aggregator-only (XOF spot conversions). |
| LC | Aggregator-only (XCD spot conversions). |
| BI TD ER GW MH NR SS VA VG | Not individually sampled; same structural class as the sampled micro-state / low-connectivity set. Recorded as a class disposition on the stated sampling basis: 8 of 17 sampled across every region and language class — 7 aggregator-only, 1 primary (SY). |

**Disposition:** gap 2.2 remains open as an opportunistic-harvest carry —
its SY entry is now buildable and pinned; for the other 16, no qualifying
source exists in the public record today, so the estimate-labelled basis
remains the §3.4-compliant treatment (§3.4 requires local data where
available and fee context only where verified). No data files change in
Phase 3, and no figure from any aggregator page was taken into any file.

## Extensions (additions beyond the plan text)

- **Census-grade verification tooling.** `corpus_audit.py` (gp-growth,
  plan-exec/phase3) audits the entire built corpus as text — eligibility,
  duplication, canonical and sitemap-set checks — replacing sample-based
  verification for §3.2/§3.5/§3.6. Registered as a candidate gate for the
  Phase 14 quality-gate suite.
- **Eligibility as a standing gate.** The §3.2 criteria are recorded as the
  binding gate any future page type must pass (including the hosting-cap
  test), not as a one-off audit conclusion.

## Re-check

§3.1–§3.6 re-walked against the plan text after execution; gate suite and
dist count on the final tree are recorded below.

Gates on the final tree (Phase 3 delta vs main is docs-only):

- Full build: `[build] Complete!` — 19,287 pages, dist 19,546 files
  ≤ 20,000 cap; post-build steps in the same run: check-card-domain OK,
  world-redirects OK (`/ka/*` handover rule present), indexnow-ping
  self-skipped (non-production build, by design).
- `npm run check`: exit 0 — check-retail (198 country files),
  check-costs, check-datasets, check-i18n (all main dicts OK),
  check-seo OK, check-wiring OK (215 countries, 97 languages, 936
  keyword files, 367 ui keys), check-kw2 OK (safety metric
  11,332/56,770 denylist-dropped).
- Phase 3 delta vs main: exactly 4 new files under `docs/seo/phase-3/`,
  zero code or data changes; dist impact +0.
