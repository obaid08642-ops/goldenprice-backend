# Edge fresh-price injection (Phase 2 slice D)

## Problem
Baked HTML price is build-time; deploy gate ≤ every 150 min + HTML
`s-maxage=900` ⇒ crawler/AI-visible price up to ~3h old (audit 07 HIGH-1).

## Design
- Build time marks placeholders only: `data-edge-*` attributes on hero
  local/global price, updated chip, direct-answer + first FAQ paragraph,
  meta/OG/Twitter description, and JSON-LD scripts (Dataset/FAQ/WebPage).
  Attributes carry symbol/mode/currency/native/factor/language/template —
  the edge holds no catalog copy. Market-priced assets only;
  administered/benchmark lead figures are never edge-refreshed.
- `web/functions/_middleware.js` + `_lib/edge-fresh.js`: on asset, tail
  and country-home HTML only, load a snapshot and stream-rewrite the
  marked nodes with HTMLRewriter. Same content for bots and humans
  (no cloaking); the injected figure is the one live.ts polls in.
- Snapshot today: origin `/api/overview` + `/api/rates` through the
  Cloudflare cache (`cf.cacheTtl=30`) + 30s isolate memo, so origin
  egress is ~1 fetch/colo/30s, never per pageview. 800ms fetch budget,
  fail-open to baked HTML; last good snapshot kept in Cache API
  (stale-if-error, age declared by its own injected timestamps).
- Phase 4 swap: set `SNAPSHOT_URL` to the R2 pointer
  `https://snapshot.radarprice.org/snapshot/latest.json`; the loader
  follows its `key` to the immutable epoch document
  `{seq, updated, items, rates}` (Phase 13 slice 6).
- Injected responses: `s-maxage=60, stale-if-error=86400`, ETag dropped,
  `x-edge-fresh: 1` marker. Kill switch: env `EDGE_FRESH=off`.

## Budget honesty (free tier)
Pages Functions share the 100k/day Workers budget (audit 10). This
middleware only runs on asset/home/tail HTML, but without a zone cache
rule every such pageview is one invocation. Owner deploy steps below
make cache HITs bypass the Function; until then, watch the Workers
request count daily. If it threatens the budget, set `EDGE_FRESH=off`
(baked HTML + live polling keep working exactly as today).

## Owner deploy steps
1. Merge PR; Pages deploys Functions with the site (both hosts).
2. Cloudflare zone → Caching → Cache Rules: HTML paths
   (`/*/` and `/*.html`) eligible for cache, respect origin headers
   (the middleware sets s-maxage=60 on injected HTML). Verify with
   `curl -I https://radarprice.org/ar/eg/gold/` twice: second response
   `cf-cache-status: HIT`, body price minutes-fresh, `x-edge-fresh: 1`.
3. Watch Workers/Functions requests for 3 days against the 100k/day
   shared budget; kill switch above if needed.
4. Phase 4: create R2 snapshot, set `SNAPSHOT_URL=https://snapshot.radarprice.org/snapshot/latest.json` Pages env var
   (both projects), redeploy, re-verify step 2.
No secrets are needed for Phase 2. Rollback = `EDGE_FRESH=off` or revert.

## File budget (20,000 cap, ~190 headroom)
This slice adds **0 dist files** (Functions + attributes only).
Measured safe reductions available, none taken here:
- `public/icons3d/` 56 files → one sprite sheet would free 55, but it
  changes icon rendering (design surface, owner approval first).
- Duplicate-content pairs are intentional distinct URLs
  (`favicon.svg`=`logo.svg`, `ai.txt`=`.well-known/ai.txt`): removing
  either breaks a published URL — not safe.
- `boot/<lang>.json` 49 files/host and sitemap chunks (4) are already
  the merged forms; further merging trades cacheability for files.
- Real relief remains: tail×country / karat pages must wait for the
  Phase 4 hosting decision or a language move to the world host
  (ka precedent freed 119 files).
