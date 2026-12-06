# Phase 1 — Technical SEO Foundation: execution report & sign-off

Spec: `MASTER-PLAN-FINAL-2026-12-06.md` §1 (§1.1–§1.9). Executed 2026-12-06 under the
owner's phase protocol (verify → develop/extend, never reduce → execute fully →
re-check → one consolidated PR). Phase 0 baseline: `docs/seo/phase-0/`.

## Per-item sign-off

| § | Item | Phase-0 verdict | Phase-1 result | Evidence |
|---|---|---|---|---|
| 1.1 | Crawlability & indexability | Verified working | **Verified (re-confirmed live)** | Fresh sweep both hosts (2026-12-06, `phase1-live-sweep.txt`): valid pages 200 across 13 template samples; nonexistent URLs return true 404 (1,319 B apex / 1,308 B world, no soft-404); no accidental noindex on any sampled page; no login/interaction gates on essential content |
| 1.2 | Rendering architecture | Verified working | **Verified (re-confirmed live)** | Raw HTML of every sampled page carries title, H1, price, currency, canonical, hreflang and 3–5 JSON-LD blocks; page price = API price (Phase 0 DEEP-AUDIT); no crawler/human content divergence |
| 1.3 | JavaScript & crawl testing | Partially working | **Partial — agent side complete, remainder owner-bound** | Done: curl, per-bot UA fetches, JS-disabled-equivalent raw-HTML tests across templates. Not doable by the agent: search-engine URL-inspection tools and real crawler-log analysis need the owner's GSC/Bing consoles and Cloudflare log access (token deleted by owner, API 401) — Phase 0 gap 1.15, owner-bound |
| 1.4 | URL architecture | Partially working | **Closed** | Slug registry created (this PR: `SLUG_REGISTRY.csv` — 157 asset slugs + 166 USD currency pairs, route patterns, host map). Duplicate-slug defect fixed at source: `catalog.js` deduped 164 → 157 unique entries (superset ranges kept — the copies the keyed lookups already resolved to) + an import-time uniqueness guard that fails the build on any future duplicate. Production pattern `/{lang}/{country}/{asset}/` differs from the plan's illustrative `/en/markets/gold/` — frozen by owner decision; documented, not migrated. Lowercase/hyphen/trailing-slash (308) conventions re-verified live |
| 1.5 | Canonical URLs | Verified working | **Verified (re-confirmed live)** | Sweep: apex pages self-canonical; world pages canonical to apex for shared languages and self for world-only languages (e.g. `/ka/ge/gold/` → world self); sitemap↔canonical agreement (Phase 0 DUP-AUDIT + spot re-checks) |
| 1.6 | Hreflang & international SEO | Partially working (41 alerts untriaged) | **Closed** | All 41 SEOnaut `ERROR_HREFLANG_MISMATCHING_LANG` alerts reproduced exactly (41 fires / 71 ok / 0 other patterns over the 112-URL sample) and traced to ONE root cause: `<html lang="en">` vs the page's self-referencing hreflang `en-EG`. Fix at template source: `Base.astro` now emits `<html lang>` = the page's self-referencing hreflang (language-only pages keep their bare tag, matching their language-only alternates). Dist-level after-check: 83/83 sampled pages have html lang == self-hreflang, 0 mismatches. `check-seo.mjs` guard updated to assert the new derivation. Clusters themselves were already reciprocal and correct (Phase 0) |
| 1.7 | Robots.txt | Verified working | **Verified (re-confirmed live)** | Both hosts: 21 named user-agents, 0 Disallow lines, sitemap declared. Training crawlers (GPTBot, ClaudeBot, CCBot, Google-Extended) are allowed — the separate business/licensing decision the plan asks for was taken by the owner (allow-all posture, Phase 0 §1.7) and is recorded here as decided |
| 1.8 | CDN, caching & performance | Partially working | **Closed (agent side)** | Cloudflare edge + HSTS (Phase 0). Deployment-cadence blocker resolved by events: PR #368 merged → the batched 2.5 h cadence is the live mechanism on BOTH hosts (world sitemap lastmod = today proves world builds land again). The four freshness intervals the plan requires distinguishing are now documented from source (below). On-page data-status taxonomy is §5.2 (Phase 5, gap 1.4) — cross-referenced, not absorbed |
| 1.9 | Core Web Vitals | **Missing** (never measured) | **Measured — baseline established; thresholds not yet met on home/asset templates (residual work order below)** | First Lighthouse measurement, both hosts × key templates: `CWV-BASELINE.csv`. TTFB excellent everywhere (130–420 ms). Currencies template passes fully (98, CLS 0). Home/asset templates fail CLS (0.118–0.167 vs ≤0.1) and asset LCP (2.9–3.9 s vs ≤2.5 s). INP is not lab-measurable; field data is a Phase 13 item |

### §1.8 freshness intervals (from source, 2026-12-06)

| Interval | Value | Source |
|---|---|---|
| Market update (backend) | Yahoo futures / metals-live every 15 min; energy 15 min; FX rates hourly; industrial 3 h; monthly series daily | `server.js` setInterval table |
| Page cache (static rebuild) | Batched deploy cadence, 2.5 h market-gated grid (PR #368) | `.github/workflows/rebuild.yml` |
| Displayed timestamp | Data-derived `updated` stamp baked at build; relative-age text maintained by the poll chip | `render.ts` renderHero / `live.ts` stampChip |
| Browser refresh | 60 s polling | `live.ts` `setInterval(load, 60_000)` |

Delayed data is never labelled real-time: stale state is carried explicitly
(backend `stale` flag; data-derived `dateModified`) — Phase 0 DEEP-AUDIT F3.

### §1.9 CWV — method, root-cause isolation, residual

- **Method:** Lighthouse (mobile form factor, simulated throttling) against the
  LIVE sites via chrome-headless-shell 158. Lab caveat: runs execute on the
  sandbox's shared CPU through its egress proxy, which inflates CPU-bound
  metrics (TBT) relative to real devices; treat figures as a comparable
  baseline, not field truth. Raw JSON retained by the executing lane.
- **A/B isolation (reproducible):** re-running the apex gold asset page with
  the backend API blocked (`--blocked-url-patterns`) moves CLS 0.130 → 0.000
  and TBT 6,160 ms → 260 ms (score 54 → 86). Blocking only chart data or only
  paint data does not remove the shift. Conclusion: the CLS and most of the
  lab TBT are produced by the **boot data-refresh path** (the first
  `paint()`/chart cycle after the API fetch), not by the SSR structure —
  SSR hero/ticker/ranges markup is byte-structurally identical to the client
  render, and the chart container's height is already reserved
  (`#chart{height:260px}`, 240 px mobile).
- **Residual work order (performance lane, before §16 Technical sign-off):**
  capture a live-browser LayoutShift trace (shift timestamps vs fetch
  completion) to name the exact sub-element; then either reserve its geometry
  or make the first paint update values in place for that region; re-run this
  sweep and record the delta. INP field measurement lands with Phase 13 RUM.

## Extensions (project-specific, additions only)

- **EXT-1 Two-host verification matrix:** every §1 check ran on apex AND world,
  including cross-host canonical/hreflang behaviour and the `/ka/*` 301 —
  the generic plan assumes one host.
- **EXT-2 Slug registry as a build-guarded artifact:** the registry is
  generated from the deduped catalog and protected by the import-time
  uniqueness guard, so it cannot silently drift again.
- **EXT-3 Cadence-aware crawl freshness:** with deployments batched, sitemap
  `lastmod` still rolls per rebuild (gap 1.13, §7.2 — Phase 7 owns the fix);
  recorded here so Phase 7 inherits the exact state.
- **EXT-4 Reusable CWV lab harness:** the sweep script + proxy-chained
  headless-shell setup is retained by the lane for identical re-measurement
  in Phases 13/14.

## Carried to their own phases (staged, not absorbed)

- ai_discovery close-out (gap 4.1, §8.5): staged by the tranche lane
  (Organization contactPoint, MobileApplication schema, visible byline,
  llms.txt 97-language statement, `/.well-known/ai.txt`) — Phase 8.
- Methodology / data-sources pages (gap 1.6, §4.6/§5.5): mechanism + EN/AR
  content staged; 95-dict translation rollout remains — Phase 4/5.
- Images-without-alt (gap 2.3, §4.5): CLOSED by the tranche lane with no code
  change — the flagged images are one generator's decorative `alt=""` icons
  adjacent to text names (WCAG-correct; crawler over-flagging).

## Local gates (this PR's tree)

Full Astro build complete — dist **19,945 files = Phase 0 baseline (+0)**, under
the 20,000 cap · check-seo OK (guard updated for the new html-lang derivation) ·
check-wiring OK · check-kw2 OK · check-i18n 97/97 OK · catalog import test
157/157/157 · hreflang after-mimic 83/83.
