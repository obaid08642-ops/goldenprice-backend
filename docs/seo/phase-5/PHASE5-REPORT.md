# Phase 5 — Live price data quality & trust infrastructure (§5) — execution report

Executed 2026-12-07 (overnight chain) on current main `795c0570` (merge
of PR #385). PR #386 (Phase 3) was open throughout; its four files under
`docs/seo/phase-3/` are untouched. Phase 4's PR is STAGED, not merged —
its 109-file delta lives in `~/workspace/gp-wt-plan3`; this phase's work
was executed in that same worktree on files Phase 4 did not touch, plus
two files it did (flagged below), and is staged as its own package whose
non-overlap files are byte-identical to a main-based delta.

Phase 0 verdicts for §5 were uniform: 5.1–5.6 all **Partially working**
("the price data itself is sound and unfabricated, but the trust
paperwork is not built yet"). This phase builds the paperwork — and, in
§5.2, fixes a live honesty defect the paperwork exposed.

## Per-item tally

| § | Item | Phase 0 verdict | Phase 5 result |
|---|---|---|---|
| 5.1 | Standard data model | Partially working | **Closed.** The full field set is implemented in `data-quality.js` (`priceModel`) and exposed per price on `/api/overview` and `/api/freshness`; documented in `docs/seo/phase-5/DATA-MODEL.md`; the OpenAPI schema carries the same fields. Fields the platform does not have (a true source timestamp for feed prices) are `null`, never invented |
| 5.2 | Data status | Partially working | **Closed + defect fixed.** The 8-state taxonomy is implemented (`classifyStatus`) and served per price. The web hero asserted a LIVE chip on **every** price — monthly Pink Sheet series, manual entries and stale values included; the chip now follows the taxonomy (fresh feed value → LIVE, everything else → Delayed, reusing the dict labels present in all 97 languages), in both the SSR hero and the answer card, and live.ts re-renders through the same function so the label cannot drift after polling |
| 5.3 | Source attribution | Partially working | **Closed.** `data-sources.js` generates the per-asset registry for all 157 catalog assets (primary/backup source, source URL, licensing, update frequency, transformation, conversion, rounding, missing-data behaviour) from the catalog + the actual feed rotations; served at `GET /api/sources`, described in OpenAPI, and snapshotted at `docs/seo/phase-5/SOURCE-REGISTRY.csv` (157 rows). The scrape licensing risk (P11) is recorded in the registry itself, not hidden |
| 5.4 | Data validation | Partially working | **Closed.** The unified rules live in `data-quality.js` (`validatePrice`, `validTimestamp`) with 13 unit tests. `putCatalog` now runs them (range/unit/missing reject immediately; the long-standing >30% jump 3-strike semantics preserved); `put()` — the single write gate every feed path ends in — gained the catalog range check, closing the direct-`put()` bypass used by the crypto/FX/energy loops; backfill rows on invalid timestamps are now skipped. Duplicate records were already impossible at storage (price_daily `ON CONFLICT` upsert, one history entry per day) and are documented as such. Missing prices are never fabricated — unchanged, and now stated in the registry's missing-data behaviour |
| 5.5 | Data methodology | Partially working | **Closed.** The standalone methodology page shipped in Phase 4 §4.6 (verified here: all 97 dicts carry `legal.methodology`, the route is in the legal PAGES list). This phase aligns the machine surfaces with it: the API model fields, the OpenAPI descriptions and the Dataset-visible status now state the same conversion/rounding/freshness rules the page prose states (cross-check table in the re-check section below) |
| 5.6 | Price freshness monitoring | Partially working | **Closed.** A 15-minute monitor in server.js re-evaluates the admin status report: missing/stale symbols, a stale FX basket (conversion failures), and whole-provider outages (worded as "outage or unexpected market closure" — the platform cannot tell them apart and the alert does not pretend to). Incidents are always logged (`[freshness-alert]`) and emailed to ALERT_EMAIL when mail is configured, deduped per incident for 6 h; the last run is exposed on `/api/admin/status` as `freshnessMonitor`. Data mismatches were already handled upstream (the >12% TE-vs-LME cross-check rejection in sources.js) and are documented in the monitor's comment |

## Carries — dispositions

- **(a) F9 city-layer phrases → Phase 5 (from Phase 2).** Disposition:
  **closed by verification + the evidence rule.** The city layer exists
  and is validated: `check-cities` passes on 447 figures across 42
  cities in 4 countries (PK 17 cities, TR 12, ID 8, IN 5), every figure
  carrying primary-source evidence (src/url/quote/date). City pages are
  published on the WORLD build only — `cityLangs()` returns [] on the
  main build by design, because the main build is at the file cap
  (Phase 4's staged tree measures 19,996 of 20,000; city routes cannot
  fit on main — the Phase 3 §3.3 arithmetic precedent). F9 phrases for
  the 42 served cities are satisfiable on the world build; F9 phrases
  for every other city stay GAP under the keyword programme's evidence
  rule (no per-city price data → no phrase), and district-level
  multiplication stays prohibited (doorway rule). Expanding city data
  to more countries is a data-lane harvest task, not §5 scope; §5 owns
  the quality/trust layer, which the city data already satisfies.
- **(b) Methodology 95-dict rollout.** **Closed by Phase 4 §4.6 —
  verified, not redone.** All 97 dicts carry `legal.methodology`
  (checked mechanically this phase: 97/97), and `methodology` is in
  the `[legal].astro` PAGES list.
- **(c) Gap 2.2 — Syria (SY) daily-refresh decision (from Phase 3).**
  **Decision recorded: DO NOT commit to a daily refresh yet.** The
  source (the General Authority for the Management of Precious Metals'
  daily bulletin via SANA) is a daily source; committing to it means
  a daily ingest that does not exist, on top of an unresolved unit
  basis (the 2026 redenominated pound, ÷100). A daily source ingested
  sporadically would publish stale prices wearing a fresh source's
  clothes — exactly what §5.2/§5.6 now label and alert on. The build
  stays a staged data-lane follow-up with two named preconditions:
  (1) resolve and document the redenominated-pound unit basis;
  (2) build the automated daily ingest (no manual daily commitment is
  accepted). Until both hold, SY keeps its current lite publication
  (7 page types + coins data gate) and gap 2.2 stays OPEN as an
  opportunistic-harvest carry. This decision is Phase 5's to make
  because §5 owns freshness commitments; it is recorded here and in
  the execution log.

## Overlap with Phase 4's staged delta (explicit, per protocol)

Two Phase 5 files are files Phase 4 also touched. Their staged copies
in this phase's package are stacked on Phase 4's versions and must be
re-diffed after Phase 4's PR merges (the established pattern):

- `web/src/lib/render.ts` — Phase 4: byline + H1 fix. Phase 5: the
  hero's LIVE chip becomes the taxonomy-driven `statusChipHtml`.
- `web/src/components/AssetPage.astro` — Phase 4: spec block, titles,
  H1. Phase 5: the answer card's hardcoded LIVE chip becomes
  `statusChipHtml(lang, it0)`.

All other Phase 5 files are untouched by Phase 4 and identical to a
main-based delta: `server.js`, `data-quality.js` (new),
`data-sources.js` (new), `tests/data-quality.test.mjs` (new),
`web/src/lib/api.ts`, `web/src/pages/openapi.json.ts`,
`docs/seo/phase-5/*` (new).

## File-cap arithmetic

Phase 5 adds **zero** dist files: no new routes or pages; the web
changes edit existing files; the backend and docs are outside the web
build. Main tree stays 19,546; the combined Phase 4 + Phase 5 tree
stays at Phase 4's measured 19,996 ≤ 20,000 (verified on this phase's
final build, below). Nothing in §5 required a new page: the §5.3
registry is an API surface, and the §5.5 page already exists.

## Gates (final tree)

- `node --check` on `server.js`, `data-quality.js`, `data-sources.js`: OK.
- `node --test tests/data-quality.test.mjs`: **13/13 pass** (taxonomy
  membership, unavailable/monthly/manual/stale degradation, exchange
  status honesty, the full §5.1 field set, range/unit/jump validation,
  manual-exemption limits, timestamp validity, loop-cadence intervals).
- `npm run check` (web): exit 0 — retail, costs, datasets, i18n,
  seo, wiring (215 countries, 97 languages, 373 ui keys on the
  combined tree), kw2 (safety metric unchanged 11,332/56,770) all green.
- Full build: **[build] Complete!** on the combined Phase 4 + Phase 5
  tree (19,737 pages, 662.69 s); dist **19,996 files ≤ 20,000 cap**
  (Phase 5 delta +0, exactly Phase 4's measurement); post-build
  check-card-domain OK, world-redirects OK, BUILD_EXIT=0.
- Dist spot checks: gold (`/en/us/gold/`) carries the LIVE chip in
  both the hero and the answer card; the monthly assets tea and
  palm-oil (`/en/p/tea/`, `/en/p/palm-oil/`) carry the Delayed chip
  in both places and no LIVE chip anywhere — the §5.2 fix verified in
  the built output, not just in source.

## Re-check (§5 walked again, item by item)

- §5.1: field-by-field against DATA-MODEL.md — all 16 fields present
  in `priceModel`, on both endpoints, and in OpenAPI. Source timestamp
  is null except monthly — by design, recorded in the doc.
- §5.2: taxonomy membership proven by test (every classifyStatus
  result ∈ the 8-state set); the UI defect was verified in the pre-fix
  source (unconditional chip in render.ts + AssetPage.astro) and the
  fix verified in dist.
- §5.3: registry row count == catalog count (157 == 157, generated,
  cannot drift); the CSV snapshot matches the generator output.
- §5.4: every §5.4 check named in the plan maps to a mechanism —
  missing (finite gate), abnormal jumps (validatePrice + 3-strike),
  stale (taxonomy + monitor), duplicates (storage upserts), units
  (unit-mismatch + write-gate unit), currency mismatch (unit check on
  native-currency writes), invalid timestamps (backfill gate),
  source outages (§5.6), conversion factors (catalog factor + range
  gate catches wrong-factor results).
- §5.5: methodology prose vs machine surfaces — conversion (31.1034768
  g/oz, karat fineness), rounding (digitsFor), refresh claims (60 s
  browser poll, cadence rebuilds) all match the code; the one prose
  claim tightened by this phase is freshness labelling itself.
- §5.6: every alert class in the plan maps to an incident type —
  stale prices ✓, provider outages ✓ (feed-dark rule), failed API
  requests ✓ (a failed feed is a stale/missing symbol set), unexpected
  market closures ✓ (named as the alternative in the feed alert),
  data mismatches ✓ (upstream cross-check + FX-basket incident),
  currency conversion failures ✓ (FX-basket incident).

## Named carries out of Phase 5

- Gap 2.2 (SY) stays OPEN with the decision and preconditions above.
- F9 expansion beyond the 42 served cities: data-lane harvest, GAP
  until data exists.
- The scrape licensing risk (P11) is documented in the registry; the
  clean fix (a paid industrial feed) remains an owner decision.
- Tick-size/contract-size data-lane work from Phase 4 is unaffected.

## Incident note

The first attempt to set up this phase's worktree (gp-wt-plan2) was
flagged by the sandbox execution-risk check immediately after a
fetch/checkout; that tree was abandoned untouched and all work was
done in the already-active Phase 4 worktree (gp-wt-plan3) on the files
listed above. Nothing was pushed from the flagged tree.
