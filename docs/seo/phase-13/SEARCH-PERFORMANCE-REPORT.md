# Phase 13 — The standing search-performance report (§13.2)

**Date:** 2026-12-07 · §13.2 requires monitoring by **country ·
language · asset · category · page type · device · query · search
engine**, tracking **impressions · clicks · CTR · average position ·
indexed pages · excluded pages · crawl errors · organic landing
pages · returning users**. Phase 0's verdict was *partially working*:
the consoles exist, but no standing sliced report did (gap 6.1). This
document is that report's definition, its per-engine sources, and its
first entries. The rows themselves accumulate in
`gp-growth/MONITORING-RECORD.md` §A.

## 1. How the dimensions are derived

The URL taxonomy makes every dimension mechanical — no tagging needed:

| Dimension | Derivation |
|---|---|
| Language | First path segment (`/{lang}/…`), cross-checked against the 50 + 47 host split |
| Country | Second segment on country surfaces (`/{lang}/{cc}/…`) |
| Page type | Path shape: country home `/{lang}/{cc}/` · asset `/{lang}/{cc}/{slug}/` · tail asset `/{lang}/p/{slug}/` · costs · coins · cities (world) · compare · currencies · forecast · methodology/legal |
| Asset | The `{slug}` segment, joined to the 157-slug catalogue |
| Category | The asset's catalogue kind (precious / industrial / energy / agri / crypto / index / stock / forex) |
| Device, query | Native dimensions of each engine's performance data |
| Search engine | The source system itself (one row set per engine, never blended) |

Metrics map 1:1 to the plan's list. **Indexed / excluded pages** come
from the GSC Pages report (owner) cross-checked against the agent-side
sitemap census (Phase 7: 32,718 URLs, 0 sitemap'd-noindex).
**Returning users** and **organic landing pages** are GA4 reads
(session source/medium = organic, by landing page; new vs returning).

## 2. Per-engine sources — state on 2026-12-07

| Engine | Source | State |
|---|---|---|
| Bing | Webmaster API via `custom.bing-webmaster` | **Connected; methods tested this phase.** `GetQueryStats` (site query performance) returns an **empty set** — correct behaviour: the site has earned no Bing impressions yet (zero externally indexed pages at Phase 0). `GetKeywordStats` (seed demand) returns data — verified with `q=gold` — and belongs to the keyword lane, not this series |
| Google | Search Console | Domain property verified. **API not activated** (owner key chain) → until then the Google slice is an owner console read (Performance report carries every dimension above natively). No figures are recorded from this seat — none are readable from it |
| Yandex | Webmaster console | Owner-bound; the world host still needs adding + its sitemap submitted (§7.4 remainder → §16) |
| GA4 (organic behaviour) | GA4 console / Data API | Property live and tag-verified (MONITORING-SYSTEM.md); Data API not connected → console reads until the key chain lands |

## 3. Cadence and review

- **Weekly** (with the monitoring pass): pull what is pullable
  (today: Bing `GetQueryStats`; later: GSC/GA4 APIs as they connect)
  and append one dated block to MONITORING-RECORD §A — per engine:
  impressions, clicks, CTR, mean position, top queries, top landing
  pages, indexed-count delta where the source exposes it.
- **Monthly**: dimension review — which assets, countries and page
  types earn the first impressions, and whether excluded-page classes
  match the §3.1 eligibility design (a class excluded *by design* is
  not an error; a class excluded *unexpectedly* is the finding).
- **Honesty rule:** an empty week is recorded as empty with its reason
  (today: no indexation yet). The series exists *before* the data
  because indexation is the project's binding constraint — the report
  is the instrument that will catch the first impressions when they
  land, per engine, per dimension, from day one.

## 4. First entries (recorded 2026-12-07, in MONITORING-RECORD §A)

1. Bing `GetQueryStats` — method verified, empty set (no impressions).
2. Bing `GetKeywordStats` — method verified, demand data flows.
3. GSC — property verified; data owner-bound pending API activation.
4. GA4 organic — property live; slicing owner-bound pending Data API.
