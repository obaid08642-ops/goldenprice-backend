# Original content — corpus verification (§10.2, gap 5.3)

Status: verified 2026-12-07 (Phase 10). The plan prioritizes content
only this platform can produce, and prohibits unsupported predictions.
Each named class was checked against the live product; the corpus is
a running programme (the audit's wording), and this document records
what demonstrably runs today.

| Plan class | Producing surface | Evidence |
|---|---|---|
| Global price comparisons | The asset-pair comparison tool (live ratio + relative performance for any two priced assets, in the visitor's market currency) + the honest competitor-comparison pages | Tool live (Phase 10 F11 record); compare pages live EN/AR |
| Historical comparisons | Per-asset history (daily series back years, chart ranges to full history) + the comparison tool's 5y / all-history relative performance | Asset pages; `/api/history/{sym}` |
| Country-level comparisons | The same asset priced in 215 countries in local currency, with local retail datasets for 198 of them — the country-first architecture itself is the comparison corpus | Phase 3 census (19,285 URLs, 215 countries) |
| Currency-adjusted analysis | Every price rendered per country-currency from the 166-currency FX basket; the currencies Dataset + converter | Rates/currencies pages (Phase 6 schema) |
| Asset performance | Range performance on every asset page (30d → all), biggest-movers computation in the daily brief | brief.js mover ranking over the whole catalogue |
| Price movement summaries | The daily market brief: headline levels with last daily change, top gainers/losers across the catalogue, gold's distance below its 1-year high — computed **only from our own price data, no editorial text invented** (`brief.js` header, verified in source this phase); published daily to the Telegram channel (owner-confirmed 2026-12-05 and 2026-12-06) and rendered on the web | brief.js + telegram.js |
| Methodology explanations | Methodology & data-sources page in all 97 languages (Phase 4) + per-asset source registry (Phase 5) | Phase 4/5 reports |
| Original charts and datasets | Live charts on every asset page; Dataset JSON-LD on 17,572 pages with downloadable distributions (Phase 6 census) | Phase 6 report |

## Rules check

- **No unsupported predictions.** The one predictive surface, the
  gold forecast page, is a model output presented as such; no page
  publishes editorial price predictions. The brief invents no text —
  its numbers are computed from stored series only.
- **Uniqueness.** Every class above is generated from data the
  platform itself collects and stores (including the FRED series held
  permanently in our own Postgres and the official-source retail
  datasets); none is republished third-party editorial content.

Gap 5.3's residual is cadence, not existence: the corpus grows via
the brief (daily), the retail harvest (per source), and the
structural-headroom content queue (F11 pair pages, §10.1 explainers).
No new build was required for §10.2 in this phase.
