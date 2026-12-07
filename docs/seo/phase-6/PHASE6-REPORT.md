# Phase 6 — Structured data / Schema.org (§6): execution report

Base: main `795c0570`. Branch: `muse/seo-phase6`. One consolidated PR.
File-cap arithmetic done before any page-adding work: the combined
Phase 4+5 staged tree is 19,996 of the 20,000 cap (4 files of headroom).
This phase's delta adds **0 dist files** — every change lives inside
existing pages, one script, and these docs — so the combined tree stays
19,996/20,000. The one page-adding candidate (a standalone data-catalog
page) was rejected on this arithmetic; the catalog rides the existing
developers page instead (§3.3 precedent).

## §6.1 General rules — CLOSED (re-verified at census scale)

A fresh full build of the phase tree was censused by the new gate
(§6.4): **70,097 JSON-LD blocks / 72,129 nodes across 19,688 pages —
100% parse, every top-level `@context` is schema.org, and the
fabrication guard found zero `review`/`aggregateRating` anywhere.**
Visible-content consistency is now enforced corpus-wide, not sampled:
12,729 FAQPage nodes have every question and answer present in the
page's visible text; 19,140 BreadcrumbLists end on their own page;
every WebPage name matches its `<title>`. Types remain page-scoped —
the gate holds a closed vocabulary (below), so a new type can only
appear by deliberate evaluation.

## §6.2 Recommended schema types — CLOSED (evaluation executed)

| Type | Verdict |
|---|---|
| Organization, WebSite, WebPage, BreadcrumbList, FAQPage, Dataset | Present before this phase; re-verified at census scale (counts in §6.1) |
| WebAPI | Already present on the developers page (beyond the plan's list; retained) |
| WebApplication | Already present on `/my-gold/` — the Phase 0 audit's "absent" was stale for this subtype |
| **DataCatalog** | **Shipped.** On the developers page — the site's data-access surface, whose visible content enumerates the catalogue by kind with counts. One node per language; `dataset` entries are the four published dataset families, each pointing at a live exemplar: asset prices (the gold asset page), exchange rates (the currencies Dataset), living costs (the costs Dataset), gold forecasts (the forecast Dataset). 50 nodes on the main build |
| **SoftwareApplication** | **Shipped as its subtype MobileApplication.** The Android app is live on Google Play but had no schema node. The Base.astro home block now carries a MobileApplication node with the real Play Store URL (`APP_LINKS.play` — the same URL the visible app buttons carry), a free Offer, and the Organization as publisher. 1,016 country-home pages on the main build. **This spends the MobileApplication element of the Phase-8-staged ai_discovery patch** (`plan-exec/phase8-staged/item5-plus-item1-baseastro.patch`): Phase 8 must drop that element on re-diff; the patch's `contactPoint` element remains Phase 8's |
| **ExchangeRateSpecification** | **Shipped.** Verified against Schema.org first: the type's own documented example is a central-bank mid-rate table, identical in shape to this page's visible "1 USD = X" cards. The currencies page gains an ItemList of ExchangeRateSpecification (`currency: USD`, `currentExchangeRate` = UnitPriceSpecification `{price, priceCurrency}`) over the same top-12 rows the Dataset already publishes — 600 nodes across 50 pages |
| Article | **Not applicable, by evaluation.** The site publishes no article pages; `/news/` is a market brief plus an externally-sourced headline list loaded client-side. Marking it up as Article would violate §6.1 accuracy. Revisit if an owned-article surface is ever built |
| Person | **Not applicable, by evaluation.** No person pages and no personal bylines exist; authorship is the Organization (the brand byline shipped in Phase 4) |
| FinancialProduct | **Correctly not used** (Phase 0 disposition stands). Commodity spot prices are not financial products the site offers; the only products are the API plans, already marked up as Product + Offer on the developers page |
| MonetaryAmount / PriceSpecification | **Not applicable as standalone markup.** No page sells a priced item outside the API plans, whose `Offer {price, priceCurrency}` is the semantically correct pattern and is already present. `UnitPriceSpecification` is now used where its documented meaning matches — inside ExchangeRateSpecification |

## §6.3 Dataset and data-source transparency — CLOSED with two named dispositions

- **distribution — shipped on all five Dataset templates** (it was absent
  on every one). Asset pages: a DataDownload (`application/json`) at the
  real per-symbol history endpoint `/api/history/{sym}`. Currencies:
  `/api/rates`. Forecast: `/api/forecasts`. Costs and cities: the
  dataset's own page (`text/html`) — no API serves those datasets; the
  page is the publication. Dist proof: DataDownload count equals
  Dataset count on the main build (17,572 of 17,572).
- Already present and re-verified: creator, license, dateModified
  (data-derived, the #367 standard), temporalCoverage, spatialCoverage,
  variableMeasured, isBasedOn (costs/cities).
- **measurementTechnique — named carry to the dict lane.** No existing
  dict string states a technique (the candidates state refresh cadence
  or source policy — a different claim), and an honest technique string
  needs one new ui key across 97 dicts, every one of which sits inside
  Phase 4's staged delta tonight. Proposed EN text, recorded for the
  dict lane: "Prices are collected automatically from public exchange
  and market-data feeds and converted at reference exchange rates;
  figures without a live feed are researched from the cited official
  source." (per-template variants for costs/cities).
- **provider — named disposition.** The page templates carry no
  per-item provider name (asset items expose price/since/t only), so
  naming one would be fabrication. Phase 5's `/api/sources` registry
  (staged) is the vehicle: wire `provider` from it after Phase 5 merges.
- datePublished: omitted — no truthful first-publication date exists
  per dataset; §6.3 admits only properties the data supports.

## §6.4 Validation — CLOSED agent-side, one external follow-up named

- **New automated gate: `web/scripts/check-schema.mjs`.** Full-dist
  JSON-LD validation plus visible-content consistency: parse validity,
  the closed type vocabulary of §6.2, per-type property contracts
  (including the #367 50-char Dataset-description standard and ISO date
  formats), FAQ text present in visible content, breadcrumb ends on
  the page itself, WebPage name equals `<title>`, and the §6.1
  fabrication guard. Wired into `npm run build` immediately after
  check-card-domain, so every production and cadence build now gates
  on schema validity. First runs: main build **OK** (census in §6.1);
  world build **OK** (census appended below).
- **Hosted validators — external follow-up, named.** A Schema Markup
  Validator call against the live gold page was attempted once; the
  sandbox egress approval card timed out unanswered (owner asleep) and
  the request was not retried, per protocol. The Rich Results Test has
  no API and needs interactive use. Both runs are due **after** this
  PR merges and a cadence deploy carries the new types live, against:
  `https://radarprice.org/en/eg/` · `/en/eg/gold/` · `/en/eg/costs/` ·
  `/en/currencies/` · `/en/developers/` · `/en/forecast/gold/` ·
  `/en/news/`.
- Standing note, per the plan: valid structured data does not guarantee
  rich results or higher ranking.
- A `validate.yml` step for check-schema is an owner-paste one-liner
  (the connector cannot write workflow files). It is belt-and-braces:
  the gate already runs inside `npm run build`, which the deployment
  cadence executes.

## Gates on the final tree

- `npm run check` exit 0 — retail · costs · datasets · i18n (97/97) ·
  seo · wiring (215 countries, 97 languages) · kw2 safety
  11,332/56,770 unchanged.
- Main build: `[build] Complete!` — 19,687 pages, **dist 19,946
  ≤ 20,000** (Phase 6 delta +0 files), check-card-domain OK,
  check-schema OK, world-redirects OK, indexnow self-skipped locally.
- World build: `[build] Complete!` — 18,567 pages, **dist 18,820
  ≤ 20,000**, check-schema OK (18,568 pages, 65,944 blocks, 68,002
  nodes — Dataset 16,378 including the world-only cities datasets,
  DataCatalog 48, MobileApplication 1,029; a sampled city Dataset,
  Adana, carries the new `distribution` verbatim).

## Overlaps with the staged Phase 4+5 deltas (for the post-merge re-diff)

- `web/src/layouts/Base.astro` — Phase 4 also touches it (footer
  region; this phase's hunk is the JSON-LD line only).
- `web/src/components/AssetPage.astro` — Phases 4 and 5 both touch it;
  this phase's hunks are the `API` import and the Dataset `distribution`
  property only.
- `web/src/pages/[lang]/[country]/costs.astro` — Phase 4's title hunk
  vs this phase's Dataset hunk (different regions).
- `web/src/pages/[lang]/forecast/gold.astro` — Phase 4's chips hunk vs
  this phase's api const + Dataset hunk.
- Clean against both deltas: developers.astro, currencies.astro,
  cities/[city].astro, check-schema.mjs, package.json, these docs.

## Named carries out of Phase 6

1. measurementTechnique strings (dict lane, EN text proposed in §6.3).
2. Dataset `provider` from Phase 5's source registry (post-merge).
3. Hosted Schema Markup Validator + Rich Results Test runs
   (post-deploy; URLs in §6.4).
4. `validate.yml` check-schema step (owner-paste one-liner; §6.4).
5. Phase 8 patch note: the MobileApplication element is spent (§6.2).
