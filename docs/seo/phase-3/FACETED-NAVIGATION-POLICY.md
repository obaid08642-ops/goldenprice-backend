# Faceted-navigation & URL-parameter policy (§3.6)

Status: adopted 2026-12-06 (Phase 3). This is the written policy whose absence
was recorded as gap 2.5 in the Phase 0 audit; the behaviour it describes was
already the implemented behaviour and is now verified at full-corpus scale
(Phase 3 verification report, `PHASE3-REPORT.md`).

## Rules

1. **All navigation is path-based.** Country, language, asset, unit and
   currency selection resolve to canonical path URLs (`/{lang}/{cc}/{slug}/`).
   Selectors never mint a new URL for a sort order, a filter state or a
   unit/currency toggle that has no dedicated path page.
2. **Query strings never create indexable variants.** Canonical URLs are
   built from the path only (`web/src/lib/paths.ts`), so tracking parameters
   (`utm_*`, `fbclid`, …) can never mint a second canonical URL. Verified
   live (DUP-AUDIT §3d/§5): a query-string variant returns 200 with the
   canonical unchanged.
3. **No session URLs, no infinite spaces.** There are no session identifiers
   in URLs, no calendar/facet cross-products, and no paginated filter
   combinations. The complete indexable URL set is exactly the set emitted
   by the sitemap generators, which is derived from `pageExists`
   (`web/src/lib/paths.ts`) — if a URL is not in the sitemap, it is not a
   crawlable navigation state.
4. **Interactive states stay interactive.** Unit/currency switching,
   calculator inputs, chart ranges and table sorting are client-side states
   of an existing page (the Phase 3 §3.2 fallback: "interactive state,
   filter, parameterized UI") and are never promoted to URLs unless a
   dedicated, eligibility-passing page type is added through the Phase 3
   eligibility gate.
5. **Trailing-slash and scheme variants** 308/301 to the canonical URL
   (DUP-AUDIT §3d); AMP/print variants do not exist (DUP-AUDIT §5).

## Adding a filter or facet — the gate

A new crawlable filter combination may be introduced only if the resulting
page type passes the §3.2 eligibility criteria in
`PAGE-ELIGIBILITY-POLICY.md` (distinct intent, valid data, unique value, no
substantial duplication) **and** the 20,000-file hosting cap still holds for
both build sets. Absent that, the feature ships as an interactive state
under rule 4.
