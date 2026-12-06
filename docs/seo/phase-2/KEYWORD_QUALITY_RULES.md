# KEYWORD QUALITY RULES — Master Plan Phase 2, §2.10

Every rule below names its **enforcement point**. A rule without an enforcement
point is a wish; this programme's rules are enforced by the denylist, the
record format, or `web/scripts/check-kw2.mjs` (sections cited as §-check).

## The governing rule

**Satisfiability.** A phrase is admitted only if the page it lands on visibly
answers it — price, unit table, grade ladder, history range, conversion,
official-reference note. Every phrase in the research database carries a
`satisfiable_by` field naming that surface, or `DENIED: <reason>` /
`GAP: <reason>`. Phrases failing the rule are recorded with their reason,
never silently dropped and never rendered. (Standards §1.2; this is also what
keeps the Popular Searches block outside Google's keyword-stuffing definition:
each phrase is a link to a page that answers it, in a browseable hierarchy.)

## Rejection classes (§2.10 → enforcement)

| Plan rejection class | Enforcement |
|---|---|
| Repeated phrases with no distinct intent | Record format: variants must differ in intent/market/unit; composer dedupes by normalized form at render (`kw2.ts`) |
| Irrelevant asset combinations | Per-asset `collisions[]` in every record (asset-specific: Nickelodeon hotels, Nigella, nickel-allergy/coin intent…) + universal denylist classes |
| Unsupported local prices | F13/F9 phrases stay `GAP` until the data exists (ID HMA wired where published; per-city prices not served → F9 held) |
| Machine-generated translations without validation | Local forms enter `local-forms.json` **only with a citation** (§-check 9 fails on a bare form); composed phrases are built from the language's own verified dictionary vocabulary, never machine-translated lists; inflected languages (ru, uk, pl, cs, el) stay dark in both keyword layers until native review (SKIP parity, §-check 2) |
| Competitor brand stuffing | Denylist brand class (Bloomberg, TradingView, MoneyControl, retailer brands per market) — §-check 7a fails if a required universal pattern is removed |
| Unnatural phrase lists | Surfaces are capped (12 per block), phrases guide content blocks (related / popular / FAQ / placeholder / llms digest) and are **never published as visible keyword lists** (§2.10) |
| Misleading live-price terms | Forecast/prediction/price-target class denied for every asset without a forecast surface (§-check 7a + §8); the single exception is gold, scoped in the engine (Phase 2, §-check 10) |
| Combinations with no meaningful page value | Satisfiability gate (above) + per-asset record dispositions F1–F14 (covered / denied / gap-with-reason) |
| Search-volume claims without a reliable source | **No volume figure exists anywhere in the programme.** Volumes arrive only via the API staging layer with a mandatory `volume_kind`; Ads figures are ranged by construction (see `KEYWORD_DATA_MODEL.md`) |

## Engine-level rules (kw2.ts)

1. **Denylist semantics are one predicate everywhere.** Runtime (`kw2.ts`
   `isDenied`) and checker (`check-kw2.mjs`) share the exact normalization
   (lowercase, collapse whitespace, trim — both sides). Patterns are stored in
   normalized form (§-check 10a fails otherwise). *Phase 2 fix:* the checker
   previously normalized less than the engine and under-reported the §7 safety
   metric (10,024 → **11,332** of 56,770 harvested tops dropped — the engine
   always dropped them; the metric now tells the truth).
2. **Asset-scoped exceptions are explicit and guarded.** The forecast class
   (`denylist.json._f7f`, 106 patterns / 96 language keys, derived from the
   records and hand-reviewed) is skipped **only** for gold-scoped checks
   (§-check 10b/10c: index integrity + no leakage to other assets).
3. **Per-asset intent exclusions are record-anchored.** Uranium never composes
   a scrap phrase (no legal retail scrap market; its record dispositions F6 as
   never-render) — `ASSET_INTENT_EXCLUDE` in `kw2.ts`, §-check 10d.
4. **Record ↔ engine consistency.** Every phrase a record marks DENIED is
   denylist-dropped for its language (§-check 8); every local form a record
   declares is cited and wired (§-check 9).
5. **Doorway prohibition.** City multiplication is spam (Google doorway
   examples): F9 stays at the level of cities genuinely served with distinct
   data — never district-level multiplication, however well it ranks elsewhere.
6. **Unpublished languages.** Keyword blocks in languages we do not publish,
   hreflang annotations pointing them at English pages, and language-detect
   redirects are all **prohibited** (stuffing / false hreflang signals). The
   legitimate capture route is publishing the language (the world host exists
   for exactly this). Standards §4 carries the full sourced verdict.

## Refresh & audit

Records carry `mined_at` per phrase and `refresh_due` per record (quarterly,
or on market-structure events). Batch reports must state the §7 rendered-top
drop count; a fall batch-over-batch without explanation fails the batch
(standards §3.5). The full rule provenance: `KEYWORD-SAFETY-COVERAGE` (Lane 1)
+ `KEYWORD-MASTERY-STANDARDS` (Phase 0 programme standards), both in
`~/workspace/gp-growth/`.
