# F11 asset-pair comparison — Phase 10 build decision & execution

Status: executed 2026-12-07 (Phase 10). Origin: Phase 2 held the F11
comparison keyword family (157 records, family marked GAP, zero phrases
admitted); Phase 3 §3.3 registered asset-pair comparison pages as a
Level-4 slot and assigned the build to this phase, under Phase 4
metadata standards, with the F11 clusters held until the surface exists
and passes the §3.2 eligibility gate.

## What already existed (verified this phase, source + live)

An asset-pair comparison **tool** is live at `/{lang}/{cc}/compare/`
for every primary country in every published language
(`AssetPage.astro`, compare view): two asset selectors over the priced
core catalogue, the live ratio between the pair, range buttons
(30 days / 1 year / 5 years / all) and a relative-performance chart.
Default pair: gold vs silver. Live check 2026-12-07:
`https://radarprice.org/en/eg/compare/` → 200. The tool is linked from
the site-wide tool navigation on every country page.

So the L4 comparison *function* was already discharged; what does not
exist is the indexable per-pair page layer that pair-specific search
intent ("gold vs silver", "Brent vs WTI") requires.

## What this phase built

The competitor-comparison hub (`/{lang}/compare/`, EN + AR) gains an
asset-pair section: it names the popular pairs (gold vs silver,
Brent vs WTI, gold vs Bitcoin, copper vs aluminium), explains what the
tool shows (live ratio + relative performance in the visitor's market
currency), and links to the tool for the hub's resolved country.
+0 dist files (edits inside two existing files:
`web/src/data/comparisons.ts`, `web/src/pages/[lang]/compare/index.astro`).
Zero overlap with the staged Phase 4–9 deltas.

## The per-pair page layer — dispositioned on cap arithmetic

A static pair page costs one dist file per published language per
pair, on top of the combined staged tree (Phases 4–9) at
**19,997 / 20,000 — headroom 3 files**, with a build count that
fluctuates by hundreds on live-data availability (Phase 3 census
measured a −400 swing on the same commit).

| Candidate set | Files | Combined total | Verdict |
|---|---|---|---|
| 1 pair × 97 languages (parity standard) | +97 | 20,094 | Breach |
| 12 canonical pairs × EN/AR (the compare family's own precedent) | +24 | 20,021 | Breach |
| 1 pair × EN/AR | +2 | 19,999 | Lands 1 file under the cap against a ±400 fluctuation — the exact risk class Phase 8 refused for its 3-file /ai trio |

Per-pair static pages are therefore **deferred to the
structural-headroom programme**, first in queue with the Phase 8 /ai
trio and the two §10.1 prose explainers. The opening set when headroom
exists: gold–silver, brent–wti, gold–bitcoin, gold–platinum,
silver–platinum, copper–aluminium, bitcoin–ethereum, eur–usd
(8 pairs; EN/AR first under the compare-family precedent, parity
extension as headroom allows), generated under the existing
`compare/[cmp].astro` route pattern with Phase 4 metadata standards
(single H1, byline + checked date, Dataset of both series).

## Keyword layer

The F11 family stays **held** in the kw2 records (family GAP note
unchanged). Mapping pair phrases onto the generic tool page would
violate the programme's satisfiability standard (§2.8: the destination
must visibly answer the phrase; the tool answers pair intent
interactively, not as a pair-specific page) and the one-intent-one-page
rule (§2.9). The phrases compose and map when the pair pages land; the
records' F11 note already routes them there.
