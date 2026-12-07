# Topic clusters — architecture map (§10.1, gap 2.4)

Status: executed 2026-12-07 (Phase 10). Method: every cluster node the
plan names was mapped to its live surface and verified in source or on
the live site. Radar Price's cluster architecture is the page-type
system itself — asset page as the hub node, tools and data pages as
spokes — not a separate article layer. Where a named node has no
surface, the gap is recorded with its disposition, not papered over.

## Gold cluster

| Plan node | Live surface | State |
|---|---|---|
| Gold price today | `/{lang}/{cc}/gold/` asset page (live local price, retail tables) | Live |
| Gold price history | History chart + daily series on the asset page; `/api/history/GOLD` | Live |
| Gold units | Units converter (gram / troy ounce / kilo / tola / lb) on the calculators page | Live |
| Gold purity | Karat tables on the asset page; purity selectors in the scrap + zakat calculators | Live |
| Gold price calculator | Gold calculator + zakat + tax & duty calculators (`/{lang}/{cc}/calculators/`) | Live |
| Gold versus silver | Comparison tool (default pair) — see the F11 decision record; per-pair pages dispositioned there | Tool live; pair pages deferred on cap arithmetic |
| Gold market methodology | Methodology & data-sources page (Phase 4, all 97 languages) + per-asset source registry (Phase 5) | Live |

## Oil cluster

| Plan node | Live surface | State |
|---|---|---|
| Brent price | `/{lang}/{cc}/brent-oil/` asset page | Live |
| WTI price | `/{lang}/{cc}/wti-oil/` asset page | Live |
| Oil benchmarks | Brent and WTI are themselves the benchmarks; each asset page carries its benchmark identity, venue and FAQ. A standalone benchmarks explainer article does not exist — dispositioned below | Partial |
| Barrel conversion | The catalogue's canonical oil unit is the barrel and the API/MCP `convert_units` surface converts it (Phase 9). The web units converter covers weight units only — extending it is a named carry (its file, `AssetPage.astro`, sits inside the staged Phase 5/6 deltas; re-diff window after those merge) | API live; web carry |
| Oil price history | History chart + series on both asset pages | Live |
| Oil market methodology | Methodology page + source registry (NYMEX/ICE venues recorded per asset) | Live |

## Currencies cluster

| Plan node | Live surface | State |
|---|---|---|
| Exchange rates | `/{lang}/{cc}/rates/` + `/{lang}/currencies/` (166 currencies, Dataset + ExchangeRateSpecification since Phase 6) | Live |
| Currency conversion | Converter on the rates page + the global currencies page | Live |
| Historical rates | Rate history via the currencies page data and `/api/rates` + history endpoints | Live |
| Central bank references | The FX basket is sourced from exchangerate.host, Frankfurter (the ECB's published reference-rate feed) and Alpha Vantage, recorded in the server's source map and the Phase 5 registry pattern. No page yet names the central-bank provenance in prose — dispositioned below | Partial |
| Market explanations | FAQ + methodology prose on the currencies and rates pages | Live |

## Dispositions (named, with reasons)

1. **Cluster-article layer (gap 2.4).** The plan's examples are
   discharged by the page-type system above; the residual is two prose
   explainers (oil benchmarks; central-bank reference rates). One
   article page costs one dist file per published language — 97 files
   at the project's full-parity standard, or 2 files as an EN/AR-only
   exception. The combined staged tree stands at 19,997 / 20,000
   (headroom 3) and the count fluctuates by hundreds between builds on
   live-data availability (Phase 3 census: −400 on one build), so even
   the 2-file exception is unsafe this phase (Phase 8's /ai-trio
   precedent). Both explainers are registered as the first candidates
   for the structural-headroom programme, sourced from the Phase 5
   source registry so every claim carries its provenance.
2. **No thin articles.** Per the plan's own rule ("do not create
   articles with no original value"), no explainer ships until it can
   carry data the platform uniquely holds (benchmark spread series,
   reference-rate provenance) — the registry and history data for both
   already exist server-side.
