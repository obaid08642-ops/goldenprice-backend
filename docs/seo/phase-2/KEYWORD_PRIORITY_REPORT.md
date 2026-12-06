# KEYWORD PRIORITY REPORT — Master Plan Phase 2, §2.8

## How prioritization actually runs here (and why not by volume)

§2.8 lists volume first among scoring inputs — but no reliable volume source
exists under the owner's free-only rule, and **no volume figure has ever been
invented to fill the gap** (programme honesty rule). Prioritization therefore
runs on the inputs that exist and are auditable, in this order:

1. **Satisfiability** — a phrase/cluster that no page can answer is not an
   opportunity at any volume (hard gate, not a score).
2. **Evidence strength** — observed/autocomplete position in Layer A →
   SERP incumbency (S2/S3) → cross-market recurrence → composed (weakest).
3. **Relevance to available data** — the asset's feed, units and retail data
   must exist for the market (lite countries, estimate-labelled premiums and
   unpublished languages all demote automatically).
4. **Intent value** — F1/F3/F8 (price-now, per-unit, conversion) outrank
   F7/F12 (chart/news) for page surfaces; F12 routes to the brief, not pages.
5. **Market/language demand signals** — autocomplete depth per combo and
   Trends-relative geography (S6), never absolute numbers.

When the API layer lands (below), volume/competition join as *additional*
inputs — Ads figures as ranges, Bing/GSC as observed data — and this report's
model is re-run. Nothing about today's ranking depends on their absence.

## Programme state at Phase 2 sign-off

- **323 records / 315 files on main** (B0–B10 + consolidated #383):
  109,412 phrases — 101,072 admitted, 6,390 DENIED with reasons, 1,950 GAP
  with named reasons; 97 languages; 1,250 cited local forms (50 combos).
- §7 safety metric, corrected in this phase (checker now uses the engine's
  exact normalization): **11,332 / 56,770** harvested top phrases are
  denylist-dropped at render (previously under-reported as 10,024; the engine
  always dropped them — see `KEYWORD_QUALITY_RULES.md`).
- All §2.11 deliverables exist under the plan's own names in this folder.

## Phase 2 execution (this pass)

| Item | Result |
|---|---|
| Gold F7f engine limitation | **Closed.** `isDenied(lang, phrase, slug?)` is asset-scoped; the forecast class is indexed in `denylist.json._f7f` (106 patterns, 96 keys, record-derived + hand-reviewed) and skipped only for gold. Runtime-proven: gold forecast phrases pass gold-scoped in en + ar, stay denied unscoped and for other assets; non-forecast classes unaffected. Guarded by check-kw2 §10. |
| kw2.ts pattern-trimming follow-up | **Closed.** Denylist patterns are stored normalized (the 11 leading-space year patterns `' 2009'…' 2019'` → bare years); runtime and checker now share one normalization, so phrase-initial stale years are denied identically in both (previously the checker missed them). §10a fails on any future unnormalized pattern. |
| Uranium F6 exception (programme carried item, same class) | **Closed.** Uranium never composes a scrap phrase (`ASSET_INTENT_EXCLUDE`, record-anchored, §10d); copper keeps its scrap phrase — the exclusion is surgical (bundle-test proven). |
| Local forms not rendering in top-12 slices (B1 finding) | **Root-caused and FIXED — see evidence below.** The dedupe assumption was false: own-asset harvested phrases have no full rendering surface on their own page, so deduping local forms against them erased the forms from every surface. `AssetPage.astro` now un-excludes this combo's registered local forms from the Popular block's dedupe set (one call site; related/home/llms composition untouched). |
| §2.2 Layer-2 pools | **Wired.** Harvester gains the Yahoo pool + corrected Bing osjson variant (browser UA + market) behind `--pools` (default unchanged: google). Annex wiring order #1 complete. |
| API ingestion pipeline (§2.2/§2.8) | **Prepared.** `web/scripts/kw-api-ingest.mjs` + `kw-api.env.example`: five adapters (Bing, Google Ads, GSC, Gemini-classification, Naver), env-gated, invents nothing — with no keys it reports each source NOT READY with the exact missing variables (verified: 103,022 candidates enumerated). Activation = owner keys (guide delivered) + a smoke test per adapter, Bing first. |
| Steel-hrc dict names | **Logged to the dict lane / Phase 4** — see carried items. Not fabricated here. |

### Local-forms evidence (B1 finding, root-caused on the Phase 2 build)

B1 recorded two honest non-renders (en-in gold's `gold price today 22 carat` /
`gold price today mcx`; ro-ro platinum's `pret platina 950`) and attributed
them to the harvest channel outranking the forms. Reproduction on this phase's
first build showed the real mechanism: both phrases exist in Layer A for their
combos, appear **nowhere** on their rendered pages (0 occurrences), and were
being deduped out of the composed Popular block by their Layer A twins —
while own-asset harvested phrases render on their own page only through the
top-3 placeholder rotation. The forms were wired (guard §9 green) yet
unrenderable. Fix above; after-state on the rebuilt dist:

- en/in gold page: `gold price today 22 carat` ×1 and `gold price today mcx`
  ×1 — both render in the Popular block (previously 0).
- ro/ro platinum page: `pret platina 950` ×1 (previously 0).
- No regressions on the same build: uranium still composes no scrap phrase,
  copper keeps its, gold's asset page carries no forced forecast phrase, and
  this PR adds no files to the dist (19,946 files total on the final tree —
  the +1 vs the pre-merge baseline is PR #384's, which merged mid-flight; the
  Phase 2 changes were re-diffed onto it with zero file overlap).

## Carried items — assigned, not absorbed

| Item | Why not Phase 2 | Owner phase |
|---|---|---|
| F11 comparison phrases (33 phrases, 4 records) | No asset-pair comparison surface exists — `comparisons.ts` / `/compare/` is competitor-editorial, not asset-vs-asset. Building pair pages is an architecture decision, and a keyword layer needs the pages first. Registry rows in `KEYWORD_TO_URL_MAP.csv` mark every F11 cluster `held`. | Phase 3 (architecture) / Phase 10 (clusters) |
| F14 contract-spec phrases (232 phrases) | No specification block exists on asset pages to satisfy them; phrases stay GAP in the records with the venue facts (LME 6 t lot…) already mined. | Phase 4 (page content) |
| F9 city phrases (51 phrases + per-record GAPs) | Per-city price data is not served; keyword side is ready (cities table, verified names) the moment data lands. District-level multiplication is prohibited regardless (doorway rule). | Phase 5 (data quality) |
| Gold forecast-page keyword surfaces | The engine exception shipped here; wiring the forecast page's own kw surfaces through the scoped call is page-template work. | Phase 4 |
| Steel-hrc asset names in 97 dicts | No dict carries `assets.steel-hrc` (all 644 composed phrases are English-headed). Writing 97 translations here would be unvalidated machine translation — prohibited by §2.6/§2.10. Needs the dict lane's researched names (EN: "Steel (HRC)" / hot-rolled coil). | Dict lane / Phase 4 (§3.4 localized pages) |
| Volume & competition scores (§2.2/§2.8) | Impossible under the free-only rule until the owner's API keys land; the pipeline is prepared and the owner has the step-by-step guide. Yandex is paid (de-minimis) and Baidu is blocked — both need explicit owner exceptions, recorded in the source registry. | Owner (accounts) — then this pipeline |

## §2 re-check (item by item, against current main)

| § | Item | Final state |
|---|---|---|
| 2.1 | Central keyword data model | **Closed** — three-layer model documented in `KEYWORD_DATA_MODEL.md`; all 19 plan dimensions mapped to live fields |
| 2.2 | Keyword research sources | **Closed (agent side)** — S1–S8 active; Yahoo/Bing pools wired; API pipeline prepared. Owner-bound remainder: the five free API keys (guide in owner's hands) |
| 2.3 | Evidence classification | **Closed** — 8-class crosswalk in the data model; every phrase carries source + evidence + class; composed phrases never presented as proven demand |
| 2.4 | Intent classification | **Closed** — F1–F14 implemented per kind + per-asset dispositions in all 323 records; plan-intent crosswalk documented |
| 2.5 | Units & product dimensions | **Closed (keyword side)** — `units_by_market` per record; F14 surface gap carried to Phase 4 (above) |
| 2.6 | Local language research | **Closed (keyword side)** — cited local forms (1,250 / 50 combos), native scripts preserved, SKIP set for unreviewed inflected languages; steel-hrc names carried to the dict lane (above) |
| 2.7 | Language-market matrix | **Closed** — `LANGUAGE_MARKET_MATRIX.csv` (704 country×language rows) generated from current sources and verified 0-diff against the Phase 0 inventory |
| 2.8 | Keyword prioritization | **Closed** — model documented above; volume inputs join when the owner's keys land (pipeline prepared) |
| 2.9 | Keyword-to-page mapping | **Closed** — `KEYWORD_TO_URL_MAP.csv`: 3,145 cluster rows (record × intent family) with disposition, target surface, URL pattern, example URL and status; held clusters named |
| 2.10 | Keyword quality controls | **Verified working, extended** — denylist guard + record guards §8/§9 + new §10 (normalization, _f7f integrity, uranium anchor); rules in `KEYWORD_QUALITY_RULES.md` |
| 2.11 | Required deliverables | **Closed** — all seven plan-named artefacts in this folder (database as manifest + index over the live record set, no drifting copy) |

Gates for this PR: check-kw2 (incl. §10) · check-wiring · check-seo ·
check-retail · check-costs · check-cities · check-i18n 97/97 (50 main + 47
world, explicit codes) · full build with dist count vs the 20,000 cap —
results in the PR body.
