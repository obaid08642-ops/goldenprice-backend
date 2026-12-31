# Phase 8 slice A — top assets × all languages (harvested corpus)

Provenance law (owner correction 2026-12-31): every phrase in
`web/src/data/keywords-top/<lang>.json` is a real autocomplete suggestion
returned by Google, Bing, or YouTube for that language (hl) and, where the
language has a primary country in `countries.ts`, that country (gl/market).
Phrases are source-tagged by array key (`google` / `bing` / `youtube`).
Nothing is auto-generated, composed, or translated into another language and
counted as harvested. Dictionary words are used only as query *seeds*;
seeds themselves are excluded from the corpus. Counts below are harvested
phrases only. The pre-existing corpus (`web/src/data/keywords/`, 443
lang×country combos, 51 languages) is untouched — this layer extends
coverage to all 97 languages for the 20 strongest assets; planting/wiring
is slice D.

Harvester: `web/scripts/harvest-top-assets.mjs` (+ pure lib
`web/scripts/kw-top-lib.mjs`). Rate-limited (delay+jitter, bounded
concurrency), disk-cached in `web/.cache/kw-top/` (resumable; cache hits =
zero network), 429/403 circuit-breaks a source, extend-only union merge
(never replaces existing phrases), relevance filter (asset mention +
price-intent word from the language's own kw vocabulary or a digit).
Machine-readable run report: `web/src/data/keywords-top/_coverage.json`.

## Run 2026-12-31

- Coverage: **941/1,940** asset×language cells filled (20 assets × 97
  languages); **10,505** unique harvested phrases (union across sources).
- By source: Google 877/1,940 cells, 6,721 phrases; Bing 460/1,940, 3,087;
  YouTube 408/1,940, 2,050. No source circuit-broke; zero request errors
  in the completing run (3,527 requests + 2,647 cache hits; earlier
  interrupted run contributed the cache).
- Strongest: gold 83/97 langs (1,752 phrases), silver 71/97, coffee 67/97,
  gasoline 58/97, copper/corn 56/97, bitcoin 52/97 (926 phrases).
  Weakest: nasdaq 15/97, wti-oil 20/97, brent-oil 24/97 — autocomplete
  demand for these is thin outside English/major languages; that is the
  real signal, not a harvest failure.
- Full 20/20 assets: en, es, fr, it only.
- Zero phrases from all three sources (12 languages, no file written):
  ps, gn, ha, ilo, ku, ny, or, qu, sn, xh, yo, zu. These languages have
  no measurable autocomplete demand for price seeds at hl level, or the
  engines do not support the hl code. They are reported as unreachable,
  never backfilled with translations.
- 87 language×source pairs were skipped after 5 consecutive empty assets
  (recorded in `_coverage.json` stats.skippedLangSource).
- Bing note: osjson returns 204-empty without a bing.com Referer header
  (verified); harvester sends it. World languages have no primary-country
  mapping, so they were queried hl-only — no invented country.
