# Phase 11 — Upstream data-licensing audit (owner problem P11)

**Date:** 2026-12-07 · **Scope:** every upstream source the production backend
(`server.js`, `sources.js`, `monthly.js`, `local-data.js`, `news.js` on main
`795c0570`) reads, what it feeds, how long we keep it, and what its published
terms allow. **Method:** code-level inventory (file + function for every leg),
cross-checked against the Phase 5 source registry
(`docs/seo/phase-5/SOURCE-REGISTRY.csv`, staged) and each provider's published
terms where the position turns on them. This is a licensing-risk audit, not
legal advice; the dispositions are engineering/owner decisions.

## The P11 verdict

The Phase 0 audit recorded P11 as **Missing**: "the per-source licensing audit
has NOT been done, so no Yahoo/scraped series has yet been identified-and-
replaced under this fix." The prescribed fix was to **replace Yahoo/scraped
series with licensed sources before API sales or ads**.

- **The audit now exists** (this document) — every upstream leg is identified,
  classified and dispositioned below.
- **The replacement has NOT happened, and the gate it was meant to precede is
  already passed:** paid API plans (`/v1`, PayPal + NOWPayments) have been
  live since 2026-12-02, and AdSense is in review. A material share of what
  `/v1` serves and what the site displays originates from sources whose terms
  do not grant this use (classes R1–R2 below). This is now a **named owner
  decision with a costed replacement roadmap** (§4), not an undiscovered risk.
- Nothing in this phase changes live data flow. Changing sources is a
  data-lane programme with its own verification burden; doing it silently
  inside a documentation phase would trade a licensing risk for a data-
  quality incident.

## 1. Exposure model

Each leg is scored on three axes:

- **Use** — display on our own pages only, or **resale** (served through the
  paid `/v1` API / MCP tools), or **stored** (written to our Postgres history
  and republished indefinitely — the strongest form of republication).
- **Class** — L = licensed/keyed service or openly licensed data · F = free
  public API/page whose terms permit use with attribution or are silent ·
  R = restricted: the provider's terms prohibit the automated collection,
  the commercial use, or the redistribution we perform.
- **Blast radius** — how many of the 157 catalogue assets / 166 currencies
  depend on the leg.

## 2. Inventory (every upstream leg in the code)

| # | Source (code location) | Feeds | Stored? | Class | Position |
|---|---|---|---|---|---|
| 1 | **Yahoo Finance chart API** — `server.js fromYahoo()` (query1/query2, browser UA), rotation in `SITES` + `sites.json`; `backfillSymbol()` for history | Live spot for gold (rotation), energy (WTI/Brent/natgas — sole source), aluminium/copper/platinum/palladium fallbacks, most futures/agri tickers in `catalog.js` (30 `yahoo:` entries); **the entire daily history backfill** | **Yes** — history rows are permanent in Postgres (`backfill:yahoo`) | **R1 — highest** | Yahoo's Terms of Service bar automated collection "using any automated means … for any purpose without our express, prior permission" and bar using its data "to create any database, archive, mobile application, data feed, widget or any other aggregated data source" that substitutes for its services. Our use is the named case: an undocumented endpoint, a stored database, a competing data feed sold via `/v1`. |
| 2 | **Trading Economics public pages** — `sources.js fetchTradingEconomics()` (spoofed browser UA, regex over page prose) | Live spot for nickel, zinc, lead, tin, cobalt, lithium, uranium, iron ore, steel (9 industrial symbols) via `updateIndustrial()` every 3 h | Latest values in cache; monthly history comes from FRED/Pink Sheet, not TE | **R1** | A commercial data vendor whose product is this data; scraping its public pages with a browser UA is the pattern its terms and robots posture exist to stop. The codebase itself concedes the position in the `sources.js` header: "A paid feed is the clean long-term replacement." |
| 3 | **Kitco pages** — `fromKitco()` scrape | Gold/silver rotation leg | No (spot only) | **R2** | Public reference pages scraped for a commercial display + resale feed. Display-use at best per the Phase 5 registry's own string. |
| 4 | **TheStreet quote page** — `fromTheStreetGold()` scrape | Gold rotation leg | No | **R2** | Same pattern as Kitco. |
| 5 | **Metalary** — `fromMetalFallback()` generic scrape | Metal fallback | No | **R2** | Same pattern. |
| 6 | **SaudiGoldPrice** — `fromSaudiGoldSilver()` scrape | Silver's *preferred* leg in `sites.json` | No | **R2** | A third-party price site's own compiled silver price, scraped and resold. The Phase 5 registry already flags it: "Scraped public page — see the scrape licensing note." |
| 7 | **Westmetall (LME cash)** — `sources.js fetchWestmetall()` scrape | Cross-check + fallback for copper, tin, lead, zinc, aluminium, nickel | No (spot only) | **R2** | Republication of LME official prices — LME data is licensed data whoever republishes it; Westmetall's page is a display surface, not a redistribution grant. |
| 8 | **Generic scrape map** — `fromScrapeSite()` (TradingView, Investing, Bloomberg, MarketWatch, DailyForex, FxNewsToday, Arincen, GoldMaker search/quote pages) | Only reachable if a `scrape:` entry is configured in `sites.json`; the shipped `sites.json` configures **none** of them today | No | **R2 (dormant)** | Dormant capability, not a live leg. Disposition: remove or gate (see §4) so a config edit cannot silently activate Bloomberg/Investing scrapes. |
| 9 | **metals.dev** — `fromMetalsDevWithKey()`, three keyed env slots | Primary for 13 metals (zinc, aluminium, copper, lead, nickel, platinum, palladium, cobalt, lithium, uranium, tin, iron, steel) | Spot only | **L** | A keyed commercial API bought for this purpose. Redistribution rights ride on the subscribed plan's terms — the one verification the owner/reviewer should sight when renewing (see §4, item R-0). |
| 10 | **Twelve Data** — `fromTwelveData()` keyed API | Gold rotation primary | Spot only | **L** | Keyed service; same plan-terms caveat as metals.dev. |
| 11 | **Alpha Vantage** — `fromAlphaFX()` keyed API | USD/EGP FX rotation leg | Spot only | **L** | Keyed service; free/premium tiers differ on commercial use — plan-terms caveat. |
| 12 | **Binance public WebSocket** — `startBinanceWS()` | BTC/ETH live (crypto primary) | Spot only | **L/F** | An exchange-published market-data API offered for programmatic use; the cleanest crypto leg. |
| 13 | **CoinGecko free API** — `fromCoinGecko()` (no key) | Top-10 crypto rotation leg | Spot only | **F→R for resale** | Free tier is an evaluation/personal tier with attribution; commercial redistribution is what its paid plans sell. Fine as a fallback display leg; should not be a depth source for the paid API until its plan position is confirmed. |
| 14 | **CoinCap** — `fromCoinCap()` public API | Crypto rotation leg (BTC/ETH + top-10 in `sites.json`) | Spot only | **F** | Public API; attribution posture. Same resale caveat as CoinGecko, weaker documentation. |
| 15 | **DexScreener / GeckoTerminal** public APIs | SLX token price (the operator's own token) | Spot only | **F** | Public DEX data about a token the operator itself issues; the lowest-risk scrape-adjacent leg in the system. |
| 16 | **Frankfurter** — `fromFrankfurter()` | USD/EGP rotation leg | Spot only | **L** | Free API serving ECB reference rates; ECB data is reusable with attribution. Clean. |
| 17 | **open.er-api.com + api.exchangerate-api.com (free endpoints)** — `updateRates()` | The full 166-currency basket (hourly), cross-rates for every conversion on the site | Spot only (basket itself is the product surface) | **F** | Free tiers published for programmatic use with attribution (Phase 5 registry records "attribution required" for the basket). The basket's ultimate origin is the same public reference-rate ecosystem as Frankfurter. Keep attribution visible (methodology page already names sources). |
| 18 | **exchangerate.host** — `fromExchangeRateHost()` via `EXR_HOST` | USD/EGP rotation leg | Spot only | **F** | Free API tier; same class as the basket legs. |
| 19 | **FRED** (Federal Reserve Bank of St. Louis) — `sources.js fetchFred()` (public CSV graph endpoint; optional keyed API) | Monthly IMF series for nickel, zinc, lead, tin, uranium, iron ore (history) | **Yes** — monthly closes stored permanently | **L** | FRED distributes with attribution under its terms; the underlying series are IMF commodity prices. The clean history leg. (Per-series source terms ride along with FRED's own per-series notes; the IMF set is the standard redistributed one.) |
| 20 | **World Bank Pink Sheet** — `scripts/fetch-pinksheet.py` (monthly XLSX from the World Bank) + `monthly.js` | Monthly history + latest values for 22 monthly symbols (agri, energy-adjacent, metals, fertilisers, food) | **Yes** — stored permanently, served as `worldbank-pinksheet` | **L** | World Bank data is openly licensed (CC BY 4.0 family) with attribution; our surfaces attribute it by name. The model citizen of the inventory — and the template for what a replacement source looks like. |
| 21 | **Retail / costs / cities datasets** — `web/src/data/retail/*.json`, costs and cities data (`local-data.js` reads them server-side) | Per-country gold/silver tax, duty, making charges, bar premiums; fuel and city prices | Yes (they are the dataset) | **L (first-party)** | Our own compilations researched from official sources, with verbatim evidence quotes retained server-side and stripped before serving (`local-data.js stripEvidence`). Facts (tax rates, duties, notified prices) compiled with named sourcing — the methodology page's promise. No upstream licence restricts republication of the facts; the compilation is ours. |
| 22 | **News headlines** — `news.js` RSS from World Gold Council, LBMA, Silver Institute | Headline + link + date pointers on news surfaces | Headlines cached 30 min | **L (by design)** | Headlines-and-links only, bodies never copied, every item links to the publisher — the aggregation model the code documents and the standard attributed-pointer posture. |
| 23 | **Manual admin entry** — operator-entered prices | Metals without a feed (per `catalog.js manual:true`) | Yes | **L (operator)** | Provenance is the operator's named source on the methodology page; no feed licence applies. The audit trail is the admin log, not a licence. |
| 24 | **Resend** (transactional email), **Telegram Bot API**, **PayPal / NOWPayments** | Not price data — service providers under their own accounts/terms | n/a | **L** | Listed for completeness: commercial services used under the operator's own accounts; no data-licensing exposure. |

## 3. What the exposure actually is

- **Resale concentrates the risk.** Display-only use of a scraped price is
  one posture; `/v1` sells programmatic access to the same numbers, and the
  MCP tools (Phase 9) redistribute them to agents. Yahoo-derived and
  scrape-derived symbols are inside that product today.
- **Storage compounds it.** The Yahoo backfill is not a transient cache: it
  is the permanent daily history in our own Postgres, republished on every
  chart. Deleting a source later does not un-store its history — the
  replacement roadmap therefore treats history separately from spot.
- **The flagship is the most exposed.** Gold's rotation includes two scrapes
  (Kitco, TheStreet) and Yahoo; energy is Yahoo-only; silver's *preferred*
  leg is a scrape. The replacement order in §4 follows the flagship-first
  logic the product itself uses.
- **What is NOT exposed:** the monthly complex (FRED + Pink Sheet), the FX
  basket's reference-rate legs, the first-party retail/costs/cities
  datasets, and the keyed APIs (subject to sighting their plan terms). A
  majority of the catalogue's *history* and the entire local-price layer —
  the parts competitors cannot copy — already sit on clean foundations.

## 4. Replacement roadmap (the prescribed fix, made executable)

Ordered by exposure. Each step names the clean target class; specific vendor
selection is a data-lane task with price/quality verification per step —
this audit fixes the order and the acceptance rule, it does not pick vendors
blind.

- **R-0 (immediate, no code): sight the keyed plans.** Confirm in writing
  that the metals.dev and Twelve Data plans on file permit (a) public
  display and (b) API redistribution of spot values. If either does not,
  that leg drops a class and joins the replacement queue. Owner/reviewer
  action (the accounts are theirs).
- **R-1: gold + silver spot onto keyed/licensed legs only.** Twelve Data
  (already keyed) and metals.dev (already keyed) both carry gold/silver;
  retire the Kitco, TheStreet and SaudiGoldPrice scrapes from the rotation
  once the keyed legs prove stable at the flagship's freshness standard
  (Phase 5's taxonomy + monitor is the judge). Yahoo stays in gold's
  rotation only until R-2 lands.
- **R-2: replace the Yahoo spot legs** (energy first — it has no other
  source; then futures/agri) with keyed APIs whose plans permit display +
  redistribution (the Twelve Data / Alpha Vantage class, expanded, or an
  exchange-licensed feed). Acceptance: no production spot price carries
  `src=yahoo` for any symbol sold through `/v1`.
- **R-3: history policy.** Freeze new Yahoo backfills (the auto-backfill
  only fires for symbols under 60 rows, so the exposure is bounded and
  known); for any *new* asset, history comes from FRED/Pink Sheet-class
  sources or a licensed feed. The stored Yahoo history is dispositioned by
  the owner with advice: it is the chart corpus for most futures assets —
  replacing it wholesale means re-backfilling from a licensed source at
  R-2's completion, and the audit recommends exactly that as R-2's closing
  step rather than a separate project.
- **R-4: industrial metals.** Trading Economics is the vendor to *buy*, not
  scrape — its API is the same data with a licence; alternatively extend
  metals.dev (already keyed, already primary for these symbols' spot via
  `SITES.metals`) and retire the TE/Westmetall legs to cross-check-only,
  then off. The `INDUSTRIAL_SCRAPE=0` switch the code already carries makes
  this a configuration change once the keyed legs prove out.
- **R-5: defuse the dormant scrape map.** Remove the `fromScrapeSite()`
  entries for Bloomberg, Investing, TradingView and MarketWatch from the
  code (not merely from config), so no future `sites.json` edit can
  activate them. Small backend PR, data-lane or Phase 14 hardening.
- **R-6: crypto depth.** Keep Binance WS primary; treat CoinGecko/CoinCap
  as display fallbacks until a paid/confirmed plan covers redistribution,
  or accept them as fallbacks whose values the paid API may serve only
  when the primary is dark (documented in the API reference's licensing
  section when Phase 5 + 9 merge — a post-merge follow-up for the §16
  checklist).

**Definition of P11-closed:** no R1/R2 leg feeds (a) any price sold through
`/v1`/MCP or (b) any stored history, and the keyed plans' redistribution
rights are on file. Until then P11's status is: **audit complete,
replacement open** — carried on the §16 sign-off checklist with R-0 as the
first owner action.

## 5. Cross-references

- Phase 5's `/api/sources` registry (staged, post-merge) already publishes
  the per-asset primary/backup sources with licensing strings — this audit
  is the upstream companion it pointed at ("the P11 scrape risk recorded in
  the registry").
- Phase 9's API reference records the customer-facing licensing position and
  explicitly left this audit to Phase 11; §4 item R-6 returns the one
  follow-up that document needs.
- The methodology page (Phase 4, all 97 languages) names sources publicly;
  no wording change is required by this audit — the named sources remain
  true, and the roadmap changes legs behind the same names only where the
  provider itself changes (R-2/R-4 completions update the registry, which
  is generated, not hand-written).
