# Phase 5 (§5.1) — the standard price data model

Every price the platform displays or serves is one stored entry
`{ price, unit, src, t }` in the backend cache, written only through the
validated gates (§5.4) and described by the field set below. The model
is implemented in `data-quality.js` (`priceModel`) and exposed on
`GET /api/overview` (per item) and `GET /api/freshness` (per symbol);
the OpenAPI document (`web/src/pages/openapi.json.ts`) describes the
same fields, so visible content, APIs and structured data agree (§5.5).

| Field | Meaning | Source of truth |
|---|---|---|
| Asset ID | Catalog symbol (e.g. `GOLD`) | `catalog.js` |
| Asset name | Catalog display name | `catalog.js` |
| Price | Stored value, unrounded, in the canonical unit | validated write gate |
| Currency | Quote currency: `USD` by default, the listing currency for native-currency stocks, `null` for indices (points) and FX rates | `catalog.js` |
| Unit | Canonical unit of the stored price (`usd`, `points`, `rate`, or the listing currency) | write gate |
| Market | Asset class (`precious`, `industrial`, `energy`, `agri`, `crypto`, `index`, `stock`, `forex`) | `catalog.js` |
| Benchmark | The feed instrument the price tracks (e.g. Yahoo ticker `GC=F`), `null` where none exists | `catalog.js` |
| Data provider | Provider part of the stored source string (before the first `:`) | stored entry |
| Source timestamp | When the source itself stamped the value. Only monthly series carry one (their data month); `null` elsewhere — never invented | stored entry |
| Received timestamp | When this server received the value (epoch ms) | stored entry `t` |
| Last validated timestamp | When the value passed the validation gate. Writes happen only through the gate, so this equals the received timestamp today; the fields are kept separate for the day a source timestamp exists | stored entry `t` |
| Update interval | Expected refresh cadence in seconds, by feed class (WebSocket 60 · crypto/scrape classes 300 · Yahoo classes 900 · industrial scrape 10,800 · monthly 2,592,000) | `data-quality.js` |
| Data status | The §5.2 taxonomy (below) | `classifyStatus` |
| Delay status | `none` · `delayed` · `periodic` · `not-applicable`, derived from the data status | `delayStatus` |
| Exchange status | `always-open` (crypto, spot FX) · `closed-weekend` (exchange classes on Sat/Sun UTC) · `not-applicable` (monthly) · `unknown` otherwise. The platform keeps no holiday calendar, so it never claims `open` | `exchangeStatus` |

## §5.2 data-status taxonomy

`real-time` (Binance WebSocket BTC/ETH) · `near-real-time` (fresh feed
values inside their staleness window) · `delayed` (stale values and
last-recorded closes) · `periodic` (monthly series) · `indicative`
(manual admin entries) · `derived` (values computed from the FX basket
cross) · `estimated` (estimate-basis figures, e.g. the global-median
retail estimates, which are labelled as estimates where they render) ·
`unavailable` (no value stored).

Classification order is specificity-first: a monthly, manual, history
or stale value can never classify as real-time or near-real-time.
Before this phase the web UI asserted a LIVE chip on every price; the
chip now follows this taxonomy (fresh feed value → LIVE; everything
else → Delayed, using the dict labels present in all 97 languages).
Indicative and estimated data are never described as an executable
market quote: the site footer and source notes state that prices are
indicative and may be delayed, and no page offers execution.

## Staleness windows

Monthly series: 45 days. Everything else: 3 days (data status). The
public `/status` page applies a stricter 15-minute "fresh" display
rule — a display rule, not part of the taxonomy. The §5.6 monitor
alerts on the admin status limits (manual 48 h, others 6 h), which are
tighter than the taxonomy window by design: operations wants to know
hours before a price is old enough to change its public label.
