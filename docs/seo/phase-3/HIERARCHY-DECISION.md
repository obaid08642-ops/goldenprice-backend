# Page hierarchy — decision record (§3.3, gap 2.1)

Status: decided 2026-12-06 (Phase 3). Question put by the Phase 0 audit:
the plan's Level-1 is *global category hubs* ("Precious metals prices",
"Energy prices", …); Radar Price's hierarchy is country-first. Build the
global hubs, or document the deviation?

## Decision: document the deviation — country-first hierarchy is the design

The plan's four levels map onto the live site as follows:

| Plan level | Live surface |
|---|---|
| L1 category hub | Per-country **all-prices / markets surface** (`/{lang}/{cc}/` country home + its markets view): every category (precious, industrial, energy, agriculture, crypto, forex, indices, stocks) listed with live prices in the visitor's market and currency |
| L2 asset page | `/{lang}/{cc}/{asset}/` for priced core assets; long-tail assets on the global page `/{lang}/p/{asset}/` |
| L3 localized page | The L2 page itself is the localized page (local currency, units, karat/weight tables, local terminology, localized FAQ with live local prices — §3.4) |
| L4 tools & support | Calculators (`/{lang}/{cc}/calculators/`, incl. the gold tax & duty calculator), currency converter / rates (`/{lang}/{cc}/rates/`, `/{lang}/currencies/`), historical charts (on every asset page), My Gold, forecast, compare |

## Why not standalone global category hubs

1. **Cap arithmetic.** 8 category hubs × 97 languages ≈ +776 files against
   a measured headroom of 54 files on the main build (19,946 / 20,000) —
   infeasible without evicting existing eligible pages, and an English-only
   hub set would break the project's full-language-parity standard.
2. **Intent.** Category demand is market-denominated ("gold price in
   Egypt", "أسعار الذهب في السعودية"): a global, currency-less category
   page would be a thinner answer to the same intent than the country
   surface, and would compete with it — the §2.9 one-intent-one-page rule
   and the §3.5 duplication rule both cut against it.
3. **Function is discharged.** The L1 job — discoverable category entry
   points with live prices — is performed by the country home/markets
   surface in every published language × country combination, which the
   Phase 3 link-graph verification confirms is the crawl entry to every L2
   page.

## Registered L4 slot: asset-pair comparison pages (F11)

§3.3's L4 examples include an asset-pair comparison ("Brent versus WTI").
No such surface exists today (`/compare/` is competitor-editorial, not
asset-pair). This decision registers the comparison page type as an L4
slot in the hierarchy; its **build is owned by Phase 10** (content
authority) under Phase 4 metadata standards, and the F11 comparison
keyword clusters (Phase 2) stay held — not published, not mapped — until
that surface exists and passes the §3.2 eligibility gate. Nothing in
Phase 3 publishes or maps F11 phrases.
