# Phase 8 — keyword planting + citation measurement

## Planting machinery (slice D)

One allocator (`web/src/lib/keyword-planting.js`) governs every surface a
harvested phrase may land on, so caps hold as a system:

| Surface | Cap | Rule |
|---|---|---|
| `<title>` | 1 phrase | Only short titles (<40 chars); composed ≤65 chars; phrase must add a token the title lacks, else untouched |
| Capsule H2 (direct-answer heading) | 1 | Allocator-picked, deny-checked, never a near-duplicate of the title |
| FAQ questions | 2 keyword-phrased | Existing Layer-C stems, deduped against dict FAQ, page FAQ cap unchanged |
| Related internal-link chips | 12 | `PLANT_CAPS.relatedLinks` |
| Popular-search chips | 12 | `PLANT_CAPS.popularLinks` |
| Distinct planted phrases/page | 16 | Near-duplicates (token Jaccard >=0.7) plant once; length 3–90 chars |

No stuffing by construction: a phrase is planted at most once per page,
repetition of title tokens is rejected, and structured (composed)
phrases are never blended into harvested provenance.

## Coverage report

```bash
node web/scripts/keyword-coverage-report.mjs          # human summary
node web/scripts/keyword-coverage-report.mjs --json   # machine
node web/scripts/keyword-coverage-report.mjs --out=/tmp/kw-coverage.json
```

Scans `web/src/data/keywords/` plus `web/src/data/keywords-extended/`
when other Phase 8 slices land extended corpora there; chunk files are
merged and phrases deduped per combo+slug. Harvested vs structured
counts are reported separately, with top/thinnest assets for the next
harvest slice.

## Duplicate-similarity guard

```bash
node web/scripts/check-duplicate-similarity.mjs
```

Must stay green after any planting change (hardest-family median
Jaccard < 0.85; Phase 2 measured 0.805 → 0.665 after unique-facts).

## Citation before/after measurement

Use the existing weekly panel — do not invent a second instrument
(`docs/seo/weekly-visibility-measurement.md`,
`web/scripts/weekly-visibility-measure.mjs`):

1. **Before** (baseline already recorded): panel 2026-12-24 cited
   **0/72**, named **0/10**; Bing indexed apex ~21.5%, world ~0.95%;
   ledger `docs/seo/weekly-visibility-readings.json`.
2. Deploy Phase 8, wait for recrawl (sitemap lastmod + IndexNow), then
   run the same 15-prompt × engine panel (102 cells) on the same
   weekday, same prompts, entering results as JSON per the protocol.
3. Compare only measured-vs-measured; unrun/blocker cells render as
   status, never 0; per-engine rates keep run-cell denominators and
   are never merged into one AI score.
4. Attribute movement honestly: planting is one variable among
   recrawl timing, freshness injection (Phase 2) and distribution
   (Phase 4) — report the delta with those confounders named, and
   keep the keyword-coverage report from the same week beside it so
   coverage growth and citation movement can be read together.
