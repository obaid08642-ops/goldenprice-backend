# Competitor research — state, rules verification & refresh method (§10.5, gap 5.4)

Status: executed 2026-12-07 (Phase 10). The research body exists and
is current to 2026-12-06; this phase verified the plan's two hard
rules in the live codebase, recorded the research-to-product pipeline
state, and fixed the refresh method. No competitor content was copied
at any point in the programme.

## The research body

`~/workspace/gp-growth/COMPETITOR-FEATURE-PROPOSALS-2026-12-06.md`
(2026-12-06, live search + page fetches, every competitor claim
cited): per-competitor findings for GoldPrice.org, Kitco,
LivePriceOfGold, GoldRate24, XE.com, BullionVault, GoldAPI.io and the
platform-class threats (TradingView, CoinMarketCap, local GCC/Egypt
gold sites), each competitor's page structure, search topics, data
coverage, source transparency, tools, gaps, UX and citation surface —
the plan's eight research dimensions — plus 16 numbered feature
proposals (P1–P16).

Headline findings, still the operative picture: Radar Price is
broader than every pure-gold competitor (asset classes, languages,
countries, API, app) and shallower in personalisation, chart depth
and editorial narrative. The niche gold sites are programmatic SEO
shells we already beat on design and breadth; the real threats are
Kitco (trust/news), TradingView (embedded widgets) and deep local
single-market sites.

## Pipeline state (research → product)

- **P1 (holdings tracker) SHIPPED** as My Gold (PR #362) — the
  research's biggest single gap, closed before the plan was adopted.
- **P2–P16 remain owner-undecided** (gap 5.4). They are feature
  decisions with build cost, not research gaps; the research side of
  §10.5 is complete. The morning list carries the decision.
- The honest-comparison pages (`/compare/radar-price-vs-*`, EN/AR)
  are the research's public face: factor-by-factor, sources linked,
  competitor strengths stated — under the owner's approved
  honest-comparison rules, re-verified this phase (the comparison
  data file and pages are the only places competitor names appear,
  see below).

## Rules verification (executed this phase)

1. **No competitor brand names in hidden metadata or keyword lists.**
   Repo-wide grep over `web/src` for all seven compared competitors
   (GoldPrice.org, Kitco, LivePriceOfGold, GoldRate24, XE.com,
   BullionVault, GoldAPI.io): zero hits outside
   `web/src/data/comparisons.ts` and the visible compare pages
   themselves. No meta-keywords element exists in the layout to stuff.
   **Rule holds.**
2. **No copied content.** The comparison pages are written from each
   service's own published facts with sources linked and a checked
   date; the research doc cites every claim. **Rule holds.**

## Refresh method (standing)

- Quarterly re-check of the comparison pages (their own stated
  cadence): re-open both services, update only what actually changed,
  and only then move the checked date.
- Research refresh triggers: a competitor launching a price API, a
  local single-market site entering a top-3 market of ours, or a P2–P16
  decision being taken (re-verify that proposal's premises first).
- New findings land as an addendum to the 2026-12-06 document, never
  as silent edits to its dated claims.
