# Page eligibility policy (§3.1 / §3.2 / §3.5)

Status: adopted 2026-12-06 (Phase 3). This document states the §3.2
eligibility criteria as they are actually enforced in code, and the
measured evidence that the published corpus meets them. It is the gate
any new page type must pass (see also `FACETED-NAVIGATION-POLICY.md`).

## The enforcement mechanism

Indexability is decided in exactly one place: `pageExists`
(`web/src/lib/paths.ts`), from which both the static routes and the
sitemap generators derive. A combination that fails eligibility is never
generated — there is no generate-then-noindex path for structural cases.

- **No blind combination generation (§3.1).** Assets × countries ×
  languages × units × currencies × intents are never expanded as a
  cartesian product. A country page exists only in that country's own
  published languages (+ English where published); long-tail assets live
  on one global page per language (`/{lang}/p/{slug}/`), not per country.
- **Data-gated page types.** Costs pages exist only where cost data
  exists (`hasCosts`), coin pages only where coin data exists
  (`hasCoins`), city pages only where city data exists.
- **Lite restriction.** Countries flagged `lite` (no local retail depth)
  publish only the precious-metal set — home, gold, silver, platinum,
  palladium, rates, calculators (7 page types per published language).
  The 17 countries with no retail file at all (AF KH SY VE TG BI TD ER
  GW MH NR LC SS TM VA GL VG) are in this set; their bar premiums come
  from the disclosed global-median estimate basis, never presented as
  researched (see `web/src/data/retail.ts`, `GOLD_ESTIMATE_BASIS`).
- **Hosting cap as an eligibility bound.** Total output is capped by the
  20,000-file Cloudflare Pages limit (main build 19,946 files at Phase 3
  verification). Any expansion that would breach the cap fails
  eligibility until offset or the hosting tier changes.

## The §3.2 criteria, as checked

| Criterion | Enforcement / evidence |
|---|---|
| Real search intent | Page types map to the Phase 2 keyword registry's intent families; the keyword layer adds +0 routes |
| Distinct, useful purpose | One intent → one page (§2.9 registry); per-asset / per-market data differs on every page |
| Valid data | Pages render only for priced assets with a data snapshot; unavailable data removes the page, not the number |
| Relevant market / benchmark | Country pages are denominated in the local currency with local units and conventions (karat tables, tola where used) |
| Sufficient localized information | Full dictionary parity (97 languages, check-i18n mirror); localized FAQ with live local prices |
| Unique, meaningful presentation | Measured at full-corpus scale in `PHASE3-REPORT.md` (word counts, tables, schema per page class) |
| Clear source attribution | Dataset schema + on-page source lines; retail figures carry per-country source lists |
| Accurate metadata | Phase 4 owns metadata depth; titles/descriptions are per asset × market by construction |
| Appropriate internal links | Country home → category surfaces → asset pages; link-graph verified in Phase 3 |
| No substantial duplication | Full-corpus exact-duplicate scan = 0 groups (Phase 3); template similarity is boilerplate-bounded with a unique data layer per page (DUP-AUDIT §2) |

## Failure handling (§3.5)

A page that stops meeting the criteria (data withdrawn, combination
unsupported) is removed from generation — and therefore from the sitemap —
at the next build; it is not left indexed-but-empty. The full-corpus
verification in `PHASE3-REPORT.md` is the standing re-check: 0 genuinely
thin pages, 0 sitemap'd-but-noindex pages, 0 sitemap entries without a
built file.
