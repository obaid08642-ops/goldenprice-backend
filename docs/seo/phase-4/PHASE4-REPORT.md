# Phase 4 — Page content, metadata & user experience (§4) — execution report

Executed 2026-12-07 (overnight chain, dispatch 1 of Phase 4) on branch
`muse/seo-phase4` from main `795c0570` (merge of PR #385). PR #386 (Phase 3)
was open throughout; its four files under `docs/seo/phase-3/` are untouched
and there is zero file overlap with this phase's delta.

Phase 0 verdicts for §4 were: 4.1 Partially working · 4.2 Verified · 4.3
Verified · 4.4 Verified · 4.5 Partially working · 4.6 Partially working.
This phase closes the three partial items and re-verifies the three verified
ones on the final build; it also executes the four carries assigned to it by
Phases 2–3 (F14 spec block, gold forecast keyword surfaces, steel-hrc dict
names, uniform market-hours surfacing) and the methodology half of the
Phase 4/5 shared item (gap 1.6), whose mechanism + EN/AR content were staged
in the Phase 1 tranche.

## Per-item tally

| § | Item | Phase 0 verdict | Phase 4 result |
|---|---|---|---|
| 4.1 | Metadata system | Partially working (gap 1.16) | **Closed.** Title collision verified GONE on current templates (see below); the long-title templates fixed; the rest of the metadata system re-verified complete (canonical, hreflang, OG, Twitter cards, viewport, charset, theme-color all emitted by Base.astro; meta robots correct — noindex only on non-primary language variants by design, census-proven 0 sitemap'd-noindex in Phase 3) |
| 4.2 | Page headings | Verified working | **Re-verified + one defect found and fixed**: the final-build census caught country-home pages rendering TWO H1s (the sr-only page-title H1 plus the hero asset-name H1); renderHero now emits the hero name as a plain div on the home view (the hero H1 remains the single H1 on asset views, incl. the live.ts re-render, which shares the code). Re-verified on the rebuilt dist: exactly one H1 on every sampled page class; H2/H3 hierarchy intact, spec block adds one H2 + row-header `<th scope="row">` |
| 4.3 | Asset page structure | Verified working | **Re-verified + extended**: all 15 prescribed elements present; element 10 (market information) gains the new Market & contract specifications block (see F14 carry) |
| 4.4 | Tables | Verified working | **Re-verified**; the new spec block uses a semantic table with `<th scope="row">` row headers |
| 4.5 | UX and conversion | Partially working (gap 2.3) | **Closed.** Image-alt half was already closed by evidence in the Phase 1 tranche (decorative `alt=""` pattern, WCAG-correct). The visible date/byline half is now shipped: the hero carries a publisher byline + full publication date (see below) |
| 4.6 | Trust and transparency | Partially working (gap 1.6) | **Closed.** The standalone Methodology & data sources page ships in all 97 languages (see below); about/contact/terms/privacy/disclaimer/cookies/developers were already live; the methodology text itself carries the data-sources, pricing-methodology, update-frequency, editorial-policy and corrections-policy content §4.6 lists |

## §4.1 / gap 1.16 — titles

- **Collision: closed by verification, no code change.** A full title census
  of the Phase 3 build corpus (5,609 EN pages) finds **zero duplicate
  titles**. The pair the audits flagged now reads: `/en/currencies/` =
  "Live Exchange Rates — All 166 Currencies vs USD – Radar Price"
  (`curr_title`) vs `/en/us/rates/` = "Currency exchange rates and converter
  in United States" (`rates_page_title`). The dedicated `curr_*` keys were
  added in the currencies-page round after the 2026-12-05 DUP audit was
  written; the Phase 0 audit's open note was stale against current code.
  The census re-runs on this phase's final build (below).
- **Long titles: fixed.** The three longest EN title templates in the
  `/en/eg/` crawl scope were: costs (75 chars), TASI index (67), TSX index
  (64). Fixes: `costs.astro` and `coins.astro` no longer append the
  ` | Radar Price` brand suffix (asset-page titles carry no suffix either);
  EN `title_idx` shortens from "{a} index today | live value and chart" to
  "{a} index today | live chart". Measured on the final build: costs title
  renders at 61 chars, coins at 49, TASI index at 64, TSX index at 55 —
  all within limits, and the final title census finds **zero duplicate
  titles in EN (5,618 pages) and zero in AR (1,521 pages)**. Other
  languages' strings are their own editorial text and are untouched; the
  checker only mirrors structure.

## §4.5 / gap 2.3 — visible byline + date

`renderHero` (web/src/lib/render.ts) now appends a byline line under the
hero chips: publisher brand name (brandName — "Radar Price" / «رادار
الأسعار») + "Updated <full localized date>" from the data snapshot's own
timestamp. This is the render.ts hunk of the Phase-8-staged ai_discovery
patch (tranche item 5), executed here because §4.5 owns the gap; **the
hunk is spent — Phase 8 must not re-apply it** (the rest of item 5 —
Organization contactPoint, MobileApplication node, ai.txt, llms.txt counts —
remains staged for Phase 8 untouched).

## §4.6 / gap 1.6 — Methodology & data sources page

- Mechanism credited from the Phase 1 tranche (branch
  `staged/plan1-item4-methodology-en-ar`, commit f7feb518): "methodology"
  added to the legal PAGES list, a footer link after About in Base.astro,
  and EN/AR dict content. The mechanism is applied here as a diff onto
  current main (the resulting en.json blob is byte-identical to the staged
  commit's).
- The 95-dict rollout is executed in this phase: every remaining dict
  (48 main-set + 47 world-set) gains `ui.methodology` and the 7-paragraph
  `legal.methodology`, translated in-language with the `{site}` placeholder,
  all figures and the support address preserved. check-i18n passes for all
  97 codes in both directories.
- The page covers §4.6's list on one page titled "Methodology & data
  sources": data sources per asset class, FRED/Pink Sheet history,
  conversion method (incl. the exact troy-ounce constant), researched vs
  median-estimate labelling, update frequency and the never-fabricate rule,
  corrections route and editorial policy (incl. "no predictions as facts").
- File-cap arithmetic: +50 files on the main build set (one legal page per
  language) and +47 on world. Measured on the final build below.

## Carry (a) — F14 contract/spec facts block (from Phase 2)

Phase 2's disposition: "F14 contract-spec phrases (232 phrases): no
specification block exists on asset pages to satisfy them; phrases stay GAP
in the records with the venue facts already mined → Phase 4."

- **Built**: a "Market & contract specifications" section on every asset
  page (AssetPage.astro, after the stats/about block): a semantic table
  with Exchange & venue (always), Contract size (only where stated),
  Trading hours (venue class session). Labels are new dict keys
  (`ui.spec_title/spec_venue/spec_size/spec_hours`) in all 97 dicts.
- **Data**: `web/src/data/specs.ts`, generated by
  `web/scripts/gen-specs.mjs` from the keyword records themselves: venue
  strings are the records' mined `venues[]` facts, shortened mechanically
  (315 record slugs covered; every catalog asset resolves). Contract sizes
  exist ONLY where the asset's own record states the figure — nickel
  6 t (LME), zinc 25 t, coffee 37,500 lb (ICE arabica), natural gas
  10,000 MMBtu (NYMEX Henry Hub), heating oil 42,000 gallons (NYMEX ULSD) —
  five assets; no size was inferred for any other asset. Lumber was
  deliberately left without a size row (its unit label already reads
  "1,000 board feet"; a numeric size would duplicate it on the page).
- **Honest remainder**: the rest of the F14 phrases (fundamentals like
  market cap / P/E for stocks and indices, supply facts for spot crypto)
  are a different data class the site does not carry; their records keep
  the GAP disposition — the block satisfies the venue/contract-spec class
  (the class the Phase 2 report assigned here), not every F14 sub-class.
  Tick size has no record-stated values anywhere and is not rendered;
  extending sizes/ticks is data-lane work on the generator's override
  table, with the same record-evidence rule.

## Carry (b) — gold forecast-page keyword surfaces (from Phase 2)

Phase 2 shipped the engine exception (asset-scoped `isDenied`) and assigned
the page-template wiring here. `web/scripts/gen-forecast-phrases.mjs`
projects the gold record's 11 F7f phrases into
`web/src/data/kw2/forecast-phrases.json` (bg 1, en 5, ja 2, pl 1, ru 1,
zh 1); `forecast/gold.astro` now renders them as a Popular-searches chips
section, filtered at render time through `isDenied(lang, phrase, "gold")`
— scoped, so the phrases pass on this page only; unscoped calls and every
other asset keep the universal denial byte-for-byte. pl/ru stay dark under
the kw2 SKIP set (kw2Enabled), as designed. The denylist remains the single
authority: a future denial removes a chip without a data change.

## Carry (c) — steel-hrc dict names (from Phase 2, dict lane)

Phase 2 verified that NO dict carried `assets.steel-hrc`, so assetLabel
fell back to the English catalog name in all 97 languages and all 644
composed phrases were English-headed. All 97 dicts now carry the name,
following the EN pattern the Phase 2 report prescribed ("Steel (HRC)" /
hot-rolled coil): the market's standard hot-rolled-steel term + "(HRC)"
(e.g. es "Acero laminado en caliente (HRC)", de "Warmgewalzter Stahl
(HRC)", tr "Sıcak haddelenmiş çelik (HRC)", zh "热轧卷钢 (HRC)"). These
are the dict lane's researched UI names — the same translation standard as
every other asset name in the dicts — not keyword-layer inventions; the
kw2 SKIP languages (ru, uk, pl, cs, el) still compose no phrases, their
names serve the UI only.

## Carry (d) — uniform market-hours surfacing (from Phase 3 §3.4)

Phase 3 closed §3.4 with: "Tax/fee context present where verified (gold
tax & duty calculator, L4); uniform market-hours surfacing is content work
→ Phase 4." Market hours are now surfaced uniformly as the spec block's
Trading-hours row on every asset page: 314 of 315 record slugs resolve to
a venue class with its published regular session (CME Globex, LMEselect,
ICE, MCX, SHFE day+night, NYSE/Nasdaq, Tadawul, Euronext/Xetra, LSE, SIX,
JPX, HKEX, KRX, NSE/BSE, B3, ASX, TSX, EGX, BIST, SSE; crypto 24/7; spot
FX 24h Mon–Fri; Pink Sheet benchmarks labelled "Monthly assessed
benchmark"). Sessions are stated without holiday calendars — indicative
market information, the framing the site already uses for its prices.
iron-ore is the one slug with a venue row but no hours class (its record
mixes an assessment benchmark with two futures venues; no single session
is stated rather than a wrong one). Tax/fee context needed no work: the
gold tax & duty calculator and the retail tables' tax-inclusive researched
prices were verified present by Phase 3.

## Also verified in this phase (no change needed)

- **Gasoline benchmark note** (Phase 2 record disposition): the required
  benchmark-vs-retail distinction is already stated on the page —
  content.gasoline.about (EN): "Gasoline futures track wholesale petrol
  prices in US dollars per gallon."
- **§4.5 remainder**: currency/unit switching, searchable directory,
  calculators, historical data, delayed-data labelling (`source_note`,
  stale-state chips) — verified present in Phase 0 and unchanged since;
  the alt-text half of gap 2.3 stays closed by the Phase 1 tranche's
  evidence (decorative `alt=""` icons adjacent to text names, WCAG-correct).

## Gates (final tree)

- **check-i18n: 97/97 OK** — all 50 main-set codes and all 47 world-set
  codes (`--dir=src/i18n/lang-world`), run explicitly per code.
- **`npm run check`: exit 0** — check-retail, check-costs, check-datasets,
  check-i18n, check-seo, check-wiring (215 countries, 97 languages, 936
  keyword files, 372 ui keys — exactly +5 over the previous 367:
  methodology + 4 spec labels) and check-kw2 (safety metric unchanged at
  11,332/56,770 denylist-dropped tops; the gold-scoped F7f exception
  intact) all green.
- **Full build: `[build] Complete!`** — 19,737 pages; post-build
  check-card-domain OK; world-redirects OK; IndexNow ping skipped
  (non-production build). **dist = 19,996 files < 20,000 cap** (19,946
  structural + 50 methodology pages, as forecast). A second full build
  after the §4.2 H1 fix reproduced the same totals.
- **Dist census (final build)**: methodology page renders in 50/50
  main-set languages (the 47 world dicts carry the same keys and the same
  `[legal].astro` mechanism serves the world build); footer methodology
  link present; spec block sampled — nickel (venue + 6 t size + LME hours),
  zinc (25 t), coffee (37,500 lb), gold (venue + CME hours, no size),
  iron-ore (venue only, by design), EGX 30 (venue + EGX hours); forecast
  chips render en 5/5, bg 1/1, ja 2/2, zh 1/1 and none on pl/ru; byline
  renders EN ("Radar Price · Updated December 7, 2026") and AR
  («رادار الأسعار · تم التحديث 7 ديسمبر 2026») on asset and home heroes;
  titles: 0 duplicates EN + AR; H1 count = 1 on asset, home, forecast,
  methodology, costs and index pages; steel-hrc renders localized
  (es "Acero laminado en caliente (HRC)", de "Warmgewalzter Stahl (HRC)").

## Named carries out of Phase 4

- Tick sizes + further contract sizes: data-lane extension of
  gen-specs.mjs's override table under the record-evidence rule.
- F14 fundamentals class (market cap / P/E / supply): records keep GAP;
  any future surface is a data-product decision, not a content fix.
- Phase 8's staged ai_discovery patch: its render.ts byline hunk is spent
  (executed here); Phase 8 drops that hunk when it applies the patch.
- §1.9 live CWV re-sweep and §1.3 owner-console minutes: unchanged,
  already carried on the §16 checklist / Phase 1 report.
