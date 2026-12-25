# Weekly visibility measurement — indexing, AI citation, mentions

Tool: `web/scripts/weekly-visibility-measure.mjs` (Node ≥ 18, zero dependencies).
Tests: `node web/scripts/weekly-visibility-measure.test.mjs`.
Ledger: `docs/seo/weekly-visibility-readings.json` (seeded with the documented zero line).

## What it measures

| Lane | Source | Automated? |
|---|---|---|
| Sitemap URL counts, apex + world | Live `sitemap.xml` index + children, cross-checked against `sitemap-langs.json` `totalUrls` | Yes |
| Bing indexed URLs + % of sitemap, feed status, query impressions/clicks | Bing Webmaster API `GetCrawlStats` (`InIndex`), `GetFeeds`, `GetQueryStats` | Yes, when `BING_WM_API_KEY` is in the environment |
| AI citation / naming | Fixed 15-prompt × engine panel (102 cells), run by hand per the panel protocol, entered as JSON | No — validated and summarised only |
| Inbound links / referring domains / brand mentions | Manual read (Bing Webmaster backlinks screen, GSC Links report, brand search), entered in the same JSON with its source named | No |

## Honesty rules (enforced by validation + tests, not by convention)

- Every metric is `measured`, `unrun`, or `blocker`. Unrun/blocker values are
  `null` and render as the status plus reason — **never as 0**.
- A measured 0 is a finding (0 citations in 72 run cells). An unrun cell is not.
- Deltas vs baseline / previous reading are computed only when both sides are
  measured; otherwise `n/a`. `n/a` never means "no change".
- Panel rates use run cells only as denominators; per-engine rates are never
  merged into one AI score. An engine with 0 run cells shows `n/a (not run)`.
- A partial sitemap count (a child failed) is a blocker, not a total.
- Bing indexed % uses the same run's sitemap count as denominator; without it,
  the indexed count is reported and the percentage is a blocker.

## Zero-line baseline (comparison anchor)

- Panel, 2026-12-24 (third formal reading): cited **0/72**, named **0/10**.
- Bing indexed share: apex **~21.5%**, world **~0.95%** (approximate, recorded 2026-12-24/25).
- Sitemap sizes, live-verified 2026-12-25: apex **19,810**, world **13,240**.
- Inbound links: **0**. Referring domains / brand mentions were not separately
  measured at baseline, so their baseline is `null` — the first real reading
  sets the anchor, it is not back-filled by implication.

## Weekly run

Cadence: same weekday as the panel (Thursday; next reading 2026-12-31).

```bash
# 1. Start from the empty 102-cell template, fill it during the panel run.
node web/scripts/weekly-visibility-measure.mjs --panel-template --date=2026-12-31 > /tmp/panel-2026-12-31.json

# 2. Measure + compare vs baseline and the previous ledger reading.
BING_WM_API_KEY=... node web/scripts/weekly-visibility-measure.mjs \
  --date=2026-12-31 --panel=/tmp/panel-2026-12-31.json \
  --ledger=docs/seo/weekly-visibility-readings.json

# 3. When the reading is final, append it (refuses a duplicate date).
BING_WM_API_KEY=... node web/scripts/weekly-visibility-measure.mjs \
  --date=2026-12-31 --panel=/tmp/panel-2026-12-31.json \
  --ledger=docs/seo/weekly-visibility-readings.json --append-ledger
```

`--format=json` for machine consumption, `--out=FILE` to write the report,
`--strict` to exit 2 when anything is blocker/unrun (for CI alerting; by
default blockers are data and exit is 0). Invalid panel input exits 1 with
every validation error listed.

## Panel input format

```json
{
  "date": "2026-12-31",
  "cells": [
    { "prompt": 1, "engine": "ChatGPT", "status": "run", "cited": false,
      "named": null, "position": null, "ourUrl": null,
      "competitors": ["kitco.com"], "aioShown": null,
      "priceCheck": "correct", "blocker": null, "notes": "" },
    { "prompt": 1, "engine": "Copilot", "status": "unrun", "cited": null,
      "named": null, "competitors": [], "blocker": "Microsoft sign-in wall" }
  ],
  "mentions": { "inboundLinks": 0, "referringDomains": null,
                "brandMentions": null, "source": "Bing Webmaster backlinks screen",
                "asOf": "2026-12-31" }
}
```

Rules the validator enforces: prompts 1–15 on the fixed engine grid only, no
duplicate cells, unrun cells carry `cited: null` plus a blocker reason, run
cells carry a boolean `cited`, `named` is boolean on prompts 6/12 and `null`
elsewhere, a cited cell names `ourUrl`, competitors ≤ 3 domains,
`priceCheck` ∈ correct/stale/wrong/no price. `mentions` may be `null`
(= unrun) or partial per field, but a reported block must name its `source`.
A worked miniature is in `web/scripts/fixtures/weekly-visibility-panel.example.json`.

## Automation limits — explicit

1. **AI engines cannot be queried by this tool.** There is no API that returns
   who ChatGPT/Perplexity/AIO/Gemini/Copilot/Claude/Grok/AI Mode cited for a
   prompt; the panel is interactive sessions by design. Known recurring
   blockers are recorded per cell (Copilot sign-in wall, Grok sign-up wall,
   Perplexity free-search limit) — they shrink the denominator, they are
   never scored as zero citations.
2. **Bing needs the key in the environment.** `BING_WM_API_KEY` (same name as
   `kw-api-ingest.mjs`) must be supplied by the owner/CI as a secret; it is
   never committed, printed, or put in the ledger. The Muse Bing connector's
   credential is not readable by repo scripts, so a run without the env var
   reports Bing as an explicit blocker even though the connector exists.
3. **Google indexing is not wired.** GSC has no token in this tool's env
   contract yet; Google indexed counts remain an owner-console read until a
   service-account token is provisioned. Nothing Google-shaped is estimated.
4. **Mentions have no honest free API.** Inbound/brand counts are manual
   reads with a named source; absent input is `unrun`, not zero.
5. **Sitemap count ≠ indexed count, and Bing `InIndex` lags.** The percentage
   is a ratio of two moving numbers (denominator changes as pages are added);
   read the absolute indexed count alongside it.
6. **Scheduling is not installed by this slice.** The tool is one command;
   wiring it to a weekly cron/CI job (with the Bing secret) is a separate,
   owner-approved step. Until then a week with no run is simply absent from
   the ledger — the comparison then spans the gap and says so via dates.
