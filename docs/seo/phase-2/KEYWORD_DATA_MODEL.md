# KEYWORD DATA MODEL — Master Plan Phase 2, §2.1

Radar Price runs **one central keyword model**, not per-country lists. It has
three layers with distinct roles; nothing is duplicated between them:

| Layer | Artefact | Role |
|---|---|---|
| **Research database** (audit artefact) | `web/src/data/kw2/records/*.json` — 315 files / 323 records (8 currency paths carry the fuller B6 forex record over the reduced B7 currency record) | One record per asset (157) or USD currency pair (166). Every phrase carries source, evidence, intent, markets and a satisfiability disposition. This is where a phrase's *right to exist* is decided and audited. Catalogue: `KEYWORD_RESEARCH_DATABASE/` in this folder. |
| **Runtime tables** (what pages render) | `web/src/data/kw2/{denylist,local-forms,cities,questions}.json` + `kw2/intents.ts`, composed at build time by `web/src/data/kw2.ts` | Combo-independent tables distilled from the records. Composition is data-only: +0 routes, +0 dist files. Guarded by `web/scripts/check-kw2.mjs` §1–§10. |
| **API staging** (evidence enrichment, prepared Phase 2) | `web/scripts/kw-api-ingest.mjs` → JSONL under `kw-api-out/` (never written into `src/data` by the script) | Volume/impression enrichment from official APIs once the owner's keys land. Promotion from staging into the model is a reviewed step. |

## §2.1 dimension → model field mapping

| Plan dimension | Where it lives |
|---|---|
| Asset | record `slug` + `catalog_ref` (pointer into `catalog.js`) |
| Asset category | record `kind` (precious / industrial / energy / agri / crypto / forex / stock / index / currency) |
| Search language | phrase `lang` (97 languages; native scripts preserved, §2.6) |
| Country or market | phrase `markets[]` (ISO codes; a phrase may serve several markets) |
| Search intent | phrase `intent` (F1–F14 taxonomy, crosswalk below) + record `intents{}` dispositions |
| Unit | record `units_by_market` (per-asset, per-market unit sets — §2.5) |
| Currency | `markets[]` + the country's currency in `LANGUAGE_MARKET_MATRIX.csv`; pair records are `usd-<code>` |
| Product form | record `forms_grades[]` (karats, fineness, bars ladder, scrap forms, exchange product taxonomies — each `verified` / `candidate` / `rejected` with citation) |
| Benchmark | record `venues[]` (LME, SHFE, MCX, Brent/WTI, ESDM-HMA…) + F13/F14 families |
| Query variant | phrase `text` (verbatim mined form; spelling variants are separate phrases, never normalized away in the record) |
| Target URL | `KEYWORD_TO_URL_MAP.csv` (cluster-level registry, §2.9) |
| Research source | phrase `source` (S1–S8 programme sources, registry in `KEYWORD_SOURCE_REGISTRY.json`) |
| Evidence | phrase `evidence` (verbatim quote or harvest position) |
| Collection date | phrase `mined_at`; record `status.refresh_due` |
| Search volume | **Absent by design today** — no reliable free source exists and none is invented (programme honesty rule). Lands via API staging as `volume` + `volume_kind` (`actual-monthly` / `impressions` / `modelled-range`) + `collected_at`. Google Ads figures are **ranged**, never point values. |
| Competition / difficulty | Same staging path (`competition` from Ads/Naver). Absent until then. |
| Confidence score | Derived, not stored per phrase today: evidence class (below) + satisfiability state. Staging rows carry `confidence` once API data exists. |
| Localization status | record `status.localised` + `local_forms[]` (each form carries a mandatory `citation`; guard §9) |
| Page eligibility status | phrase `satisfiable_by` — the named surface that answers the phrase, or `DENIED: <reason>` / `GAP: <reason>`. This field is the satisfiability gate (§1.2 of the standards): a phrase with no answering surface is never rendered. |

Record totals at Phase 2 sign-off (generated, see `KEYWORD_RESEARCH_DATABASE/INDEX.csv`):
**109,412 phrases — 101,072 admitted, 6,390 DENIED with reasons, 1,950 GAP with
named reasons; 97 phrase languages; 1,250 cited local forms in 50 combos.**

## §2.3 evidence classification — crosswalk

Plan classes ↔ programme sources. The classes are never mixed in a record:
each phrase's `source` fixes its class.

| Plan §2.3 class | Programme source |
|---|---|
| 1. Observed search query | API-GSC / API-BING (once keys land); today: none claimed |
| 2. Autocomplete suggestion | S1 / S5 (Layer A harvest + fresh delta harvests) |
| 3. Related search | S4 (PAA / related searches) |
| 4. Keyword-tool estimate | API-ADS / API-NAVER (once keys land); S6 Trends = relative index only |
| 5. Search Console query | API-GSC (once keys land) |
| 6. Competitor-derived topic | S2 / S3 |
| 7. Human-researched local expression | S7 / S8 + cited `local_forms[]` |
| 8. Machine-generated candidate awaiting validation | Layer C composed phrases (generated at build from verified dictionary vocabulary + catalog dimensions; tagged by construction, never mixed into harvested arrays, admitted only through the satisfiability + denylist screen) and API-GEMINI output. **Never published as proven demand.** |

## §2.4 intent taxonomy — crosswalk

The plan's 20 intents map onto the implemented F-families; families are applied
per asset only where relevant (record `intents{}` dispositions prove it —
e.g. uranium's F6 scrap is dispositioned *never-render* by policy):

| Plan intent | Family | Answering surface |
|---|---|---|
| Current / Live / Today price | F1 / F2 / F10 | asset page hero + per-unit table |
| Historical price · Price chart | F7 | chart + history range on the asset page |
| Price change | F7 (+ daily brief) | day-change figures on page + news surface |
| Price comparison | F11 | **held** — no asset-pair comparison surface exists (Phase 3/10) |
| Local market price | F6 / F13 | retail tables, scrap surface, official-reference notes |
| Global benchmark | F7 / F14 | benchmark prices + venue facts |
| Currency conversion | F8 | converter + currencies page |
| Unit conversion | F3 | per-unit table (the table *is* the answer, not a phrase list) |
| Buy / sell research | F6 | retail/scrap surfaces where a real market exists; denied where none does |
| Market explanation · Definition | F12 / FAQ stems | news/brief surface (F12 never lands on the price page); FAQ blocks |
| Calculator | F6/tool surfaces | scrap, zakat, converter tools on the pages |
| Forecast or analysis | F7f | **gold only** (`/{lang}/forecast/gold/`); denied for all other assets |
| News and events | F7-news / F12 | news surface |
| Market hours · Trading / contract specifications | F14 | **held** — no specification block on asset pages yet (Phase 4) |

## §2.5 units & product dimensions

Units are **per-asset, per-market data** (`units_by_market`), never a global
template: gold carries gram/ounce/kg + tola markets + the 1 g–1 kg bar ladder +
karats 24/22/21/18/14; oil carries barrel/litre/gallon/tonne + Brent/WTI/Dubai
benchmarks; agri carries tonne/kg/bushel + documented regional units (mandi,
saca); currencies carry base/quote + conversion amounts; industrial metals
carry tonne/kg/lb + grade/specification forms. No unit or conversion exists in
the model unless the corresponding page renders it (satisfiability again).

## API staging schema (prepared, activates with owner keys)

One JSONL row per enriched phrase: `slug, phrase, lang, markets, source,
evidence_class, volume, volume_kind, competition, collected_at, confidence`.
`volume_kind` is mandatory — a figure without its kind (actual vs impressions
vs modelled range) is treated as no figure. See `KEYWORD_SOURCE_REGISTRY.json`
for per-source yields and `KEYWORD_PRIORITY_REPORT.md` for the activation
checklist.
