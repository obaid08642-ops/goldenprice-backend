# Freshness: build cadence vs edge injection (Phase 11)

## Verdict on the claim
"AI/search only see updated prices after a redeploy/build" is **true for
the currently-live apex, false by design once Phase 2+ is deployed**:

- Live check 2026-12-31 02:21 UTC: `radarprice.org/ar/eg/gold/` as
  Googlebot = 200, `s-maxage=900`, **no `x-edge-fresh`, no `data-edge-*`
  placeholders**, baked timestamps 2026-12-26, sitemap lastmod
  2026-12-26 (world: 2026-12-30). So today crawlers/AI read build-time
  prices, days old on apex — deploy lag, not an architecture limit.
- In merged code, edge injection rewrites hero/capsule/FAQ/meta/JSON-LD
  at request time from a ≤30s snapshot, same for bots/humans, injected
  HTML `s-maxage=60` + `x-snapshot-age-sec` header (Phase 11). Once
  deployed + zone cache rule set, crawler-visible price is minutes old
  regardless of build cadence. Builds then matter for content/code/
  sitemap lastmod, not price freshness. API/MCP/.md twins are already
  live-data surfaces.
- Caveat: search/AI *indexes* still refresh on their own crawl schedule;
  no deploy forces reindexing. Fresh HTML + honest timestamps + IndexNow
  + sitemap lastmod are the levers we control.

## Build budget math (Cloudflare Pages free: 500 builds/mo account)
CME open ≈119h/week. Both projects deploy together (2 builds/fire).

| Window | builds/mo/project | both | verdict |
|---|---|---|---|
| 90m flat | 354 | 707 | breaks cap |
| 120m flat | 267 | 535 | breaks cap |
| 135m flat | 239 | 477 | inside, thin reserve |
| 150m flat (old) | 216 | 431 | safe |
| **Weighted: 90m peak ET 08–17 weekdays, 240m other open** | **211** | **421** | **chosen: peak freshness, 79 reserve** |

Owner's estimate (250/project ≈ every 2.5h) is right for flat cadence;
weighting buys 90-minute peak freshness inside the same budget.
Reserve covers manual dispatches/failures. Note workflow file changes
cannot cross the GitHub App channel, so until the owner applies it the
live workflow still runs the flat 150m window (431 builds/mo, safe but
not peak-weighted). The exact change is ready as a patch — apply with:

    git apply docs/ops/rebuild-weighted-window.patch

then commit/push `.github/workflows/rebuild.yml` directly (or it lands
with the next manual workflow sync). `tests/p11-freshness.test.mjs`
accepts exactly these two states and fails on anything else.

## Owner verification after deploy
`curl -sI -A Googlebot https://radarprice.org/ar/eg/gold/` twice:
expect `x-edge-fresh: 1`, `x-snapshot-age-sec` small, second
`cf-cache-status: HIT`, sitemap lastmod current. Until then the claim
remains practically true on apex.
