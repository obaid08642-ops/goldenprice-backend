# Phase 13 — User-behaviour monitoring suite (§13.5)

**Date:** 2026-12-07 · §13.5 requires monitoring **search-to-click
conversion · landing page engagement · calculator usage · currency
switching · unit switching · chart interactions · return visits ·
saved assets · alerts (if supported) · user feedback** — optimizing
for actual usefulness, not just page views.

**State before this phase (verified by grep over the whole web
tree):** GA4 collected pageviews only. `Base.astro` installs gtag +
Consent Mode v2 + the config call, and **no `gtag('event', …)` call
existed anywhere** — every interactive behaviour the plan names was
invisible to analytics (gap 6.2). This phase instruments them.

## 1. What shipped — the event layer

One new module, `web/src/scripts/analytics.ts`, is the only place
events are fired (`track()` / `trackOnce()`), called from the existing
handlers in `live.ts`, `chart.ts` and `mygold.ts`. No other file
changed; no markup, no dicts, no rendering.

| Event | §13.5 item | Trigger (existing handler) | Parameters |
|---|---|---|---|
| `unit_switch` | Unit switching | Unit button (`data-unit`) in live.ts | `unit`, `asset` |
| `currency_switch` | Currency switching | My Gold display-currency select (`mg-cur`) in mygold.ts | `currency`, `context: my_gold` |
| `converter_use` | Calculator usage | First input per page in the currency converter (`cv-*`) | `asset` (once per page) |
| `calculator_use` | Calculator usage | First input per page per calculator (`gc/zk/roi/un/sc/tx-*`) | `calculator` ∈ gold / zakat / roi / unit-converter / silver / tax, `asset` (once per page per tool) |
| `chart_range` | Chart interactions | Range button (`data-days`) | `range_days`, `asset` |
| `chart_type` | Chart interactions | Chart type toggle (`data-ctype`) | `chart_type`, `asset` |
| `chart_fullscreen` | Chart interactions | Fullscreen toggle in chart.ts | — |
| `compare_use` | (usefulness) | Compare-tool select change (`cmp-*`) | `asset` |
| `watchlist_add` / `watchlist_remove` | Saved assets | Watchlist star | `asset` |
| `holding_add` / `holding_edit` | Saved assets | My Gold holding form submit | `asset` |
| `alert_create` | Alerts (supported: email + push) | Alert form success / push form success | `method` ∈ email / push, `asset` |
| `share` | (distribution signal, §11) | Share button success (Web Share API or clipboard) | `method`, `asset` |
| `search` | Search-to-click (first half) | On-site search submit | `search_term` (GA4's standard search event) |

## 2. Rules the layer enforces

- **Product dimensions only.** Parameters carry asset slugs, units,
  currencies and tool names — never an email, a price target, a
  holding, or any other typed value. The single exception is GA4's
  own standard `search` event (`search_term` = the site's asset/
  country search box), the same contract GA4's built-in search
  reporting uses.
- **Usage, not keystrokes.** Input-driven tools fire once per page
  view (`trackOnce`) — the suite measures *that a tool was used*,
  never what was typed into it.
- **Success only.** `alert_create`, `share`, `holding_*` fire on the
  handler's success path, so the counts mean completed actions.
- **Consent is gtag's job.** Events flow through the same `gtag()`
  the config uses; Consent Mode v2 (Base.astro) governs storage, and
  inside the Capacitor shell (no config by design) events are inert —
  app behaviour is Play Console's domain (Phase 12).

## 3. The measures that need no code (definitions)

- **Landing page engagement** — GA4 engaged sessions / engagement
  rate by landing page; read in the monthly review, by page type
  (the URL taxonomy in SEARCH-PERFORMANCE-REPORT.md §1).
- **Return visits** — GA4 new vs returning users, overall and for
  the social-referred slice (Phase 11 framework §2.3 owns that cut).
- **Search-to-click conversion** — the honest join of the two
  systems: GSC clicks ÷ impressions (the search side) read next to
  GA4's engaged rate for the same landing pages (the usefulness
  side). Both are URL-keyed; the monthly review reads them together
  rather than inventing a single blended number.

## 4. Dispositions

- **User feedback — no in-product surface exists.** Grep-verified:
  no feedback feature exists in the web tree or the backend; the
  feedback channel today is `support@radarprice.org` (owner-read).
  A feedback widget is a product build, not monitoring
  instrumentation — recorded as a named gap with an owner/product
  disposition, and no metric is invented for it in the meantime.
- **Currency switching on asset pages** happens through the country
  switcher — a navigation, visible to GA4 as landing pages by
  country; the in-page currency interactions that do exist (the
  converter, My Gold) are instrumented above.
- **Activation:** events flow from the first deployment carrying
  this PR. In GA4 the owner may mark `alert_create` and
  `holding_add` as key events (console step, named here so it is
  not lost); custom dimensions for `calculator` / `asset` are
  registered in the same visit if per-tool breakdowns are wanted
  beyond the event list.
