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

---

## Addendum (2026-12-06, later the same day) — §1.9 closure work

Owner's order: §1.9 does not stay "measured but not meeting standard" — it
is completed, then the whole phase is re-checked. This addendum is that
work. It also corrects one detail of the original report: the A/B isolation
blamed "the first `paint()`/chart cycle"; the LayoutShift traces below
show `paint()` itself moves nothing (its repaint is layout-neutral —
verified: hero geometry identical before/after the boot repaint). The two
real shift sources are the geo banner and the chart-box collapse, both
boot-path neighbours of `paint()`, which is why blocking the API hid them.

### LayoutShift trace findings (live CDP traces + local reproduction)

Harness: chrome-headless-shell 158, Moto-G emulation 412×915, 4× CPU
throttle, `layout-shift` PerformanceObserver with source rects, against
the live sites and against a locally served pre-fix build (identical
signatures both ways).

| # | Mechanism | Evidence |
|---|---|---|
| M1 | **Geo suggestion banner inserted in-flow.** `#geo` sits at the top of `<main>` in the asset/home template, `display:none` → `.show` (flex) once the `/cdn-cgi/trace` country lookup resolves. | Live apex gold: single shift of **0.1173 at 8,497 ms** — banner shown at 8,442 ms (97 px tall), hero/search/ticker pushed down ~111 px. Local pre-fix build: **0.1138 at 2,665 ms**, same sources. World home: **0.1071 at 9,673 ms**. This one mechanism ≈ the entire live CLS on apex gold (0.130) and most of it everywhere the banner fires. |
| M2 | **Chart box collapse on failed/empty chart data.** `#chart` has a reserved height (260 px; 240 px ≤900 px), but `hideChart()` set `display:none`, and `live.ts`'s first-poll failure path blanked the box the same way — withdrawing the reserved geometry after paint and pulling everything below it up by the full box height. | World home live trace: **0.0853 at 9,489 ms** — content above `aside#side` shrank ~242 px (chart could not draw after failed fetches). Local pre-fix build: **0.0403 at 2,767 ms** (aside + chart footer pulled into the viewport). The baseline's A/B control showed CLS 0 only because, with the API blocked, the main thread was free (TBT 260 ms) and both mechanisms happened to resolve before first paint — timing luck, not absence. |
| — | Ruled out by trace | The boot `paint()` repaint (0 shift — hero section height constant through it); the Telegram `.vslot` embed (below the fold, no shifts recorded in any trace); the `#pwa` bar (position:fixed); the ticker (single-line marquee, height constant). |

LCP anatomy (baseline): the LCP element is the server-rendered hero price
on every failing template. Its render delay (1.4–2.9 s) had two quantified
causes: the font stylesheet chain — `/fonts/fonts.css` whose only content
was an `@import` of the Google Fonts CSS (a two-hop render-blocking
dependency, ~780 ms in the render-blocking audit) — and the ungated boot
storm (overview+rates fetch → repaint → chart fetches + chart-library
init, from a 589 KB module bundle) competing with the hero's first paint.

### Fixes (follow-up PR to #382)

Delivery note: this work was prepared as added commits on `muse/seo-phase1`,
but PR #382 merged (2026-12-06 17:59Z) while the closure work was in
flight, so the fixes ship as a small follow-up PR branched from current
main. Before pushing, all 7 touched files were verified byte-identical
(git blob SHAs) between current main and this work's base, so the
follow-up PR's diff is exactly the fix and nothing else.

1. **Geo banner is now a fixed overlay** (`global.css`): same element,
   same text/buttons/localStorage behaviour, but `position:fixed` with a
   card shadow — it can appear at any moment with zero layout impact.
2. **The chart box never collapses** (`chart.ts`, `live.ts`): `hideChart()`
   no longer sets `display:none`, and the first-poll failure path no
   longer blanks the box. An undrawn chart leaves the reserved empty
   pane — exactly the state a no-JS visitor already gets; the plan's own
   rule is to reserve chart dimensions, not withdraw them after the fact.
3. **Boot refresh is gated on LCP** (`live.ts`): the first live load (and
   the start of the 60 s poll) waits until the largest paint has settled
   (LCP observer + 250 ms debounce; fallbacks: window load + 400 ms, and
   a 2.5 s absolute cap for browsers without the LCP API). Server-rendered
   prices are on screen meanwhile — they are the LCP.
4. **Font chain shortened** (`Base.astro`): the Google Fonts CSS is
   linked directly in `<head>` with preconnects; the `@import` hop is
   gone. `public/fonts/fonts.css` remains as a comment-only file (the
   connector cannot push a deletion; nothing links it any more).
5. **Chart code split out of the initial bundle** (`live.ts`): the
   Lightweight Charts renderer (~181 KB) loads by dynamic import on the
   first chart draw. The AssetPage module drops 589 KB → 409 KB, so the
   hero's first paint no longer waits on chart code to download or parse.

Live-price behaviour is unchanged: the 60 s poll runs from the first
(gated) load, prices come from the same endpoints, the displayed freshness
stamp stays data-derived from the API payload, and no ticks are invented.
On-demand loads (alerts, push test, category "more") still call `load()`
directly.

### Before / after

Live baseline (2026-12-06, this file's CSV) → local re-measurement of the
fixed build (same Lighthouse version/settings; local caveats and the full
rows are in the dated section appended to `CWV-BASELINE.csv`):

| Template | CLS before (live) | CLS after | LCP before (live) | LCP after |
|---|---|---|---|---|
| Home | 0.118 FAIL | **0.000** (LH + trace) | 1.9 PASS | 2.4 simulated PASS; observed hero paint 1,168 ms (trace) |
| Asset EN | 0.130 FAIL | **0.000** (LH + trace) | 3.0 FAIL | observed subparts TTFB ~15 ms + render delay 879 ms, hero paint 1,244 ms (trace); simulated 4.7–4.9 in the local harness — see honesty note |
| Asset AR | 0.140 FAIL | **0.000** | 3.2 FAIL | 2.3 simulated PASS |
| Currencies | 0.000 PASS | **0.000** | 1.9 PASS | 2.6 simulated locally (template untouched by the fixes except the shared font link; local-harness offset — live value stands until the re-sweep) |
| World home / asset / KA | 0.148–0.167 FAIL | same code ships in the world build (shared Base/global.css/live.ts/chart.ts); live re-sweep below covers it | 2.1–3.9 | — |

**CLS is closed**: 0.000 in every after measurement (8 Lighthouse runs +
4 CDP traces), and both mechanisms are removed structurally, not just
timed better — the banner is out of flow and the chart box cannot
collapse, so the shifts cannot recur at any network speed.

**LCP honesty note**: every *observed* (non-simulated) indicator meets
≤2.5 s with margin — render delay fell from 1.4–2.9 s to ~0.9 s, and the
hero price paints at 1.17–1.24 s in throttled traces. Lighthouse's
*simulated* LCP in the local harness agrees for home (2.4) and AR gold
(2.3) but reads 4.7–4.9 for EN gold across three runs while that page's
observed subparts and network timings are identical to its AR twin's —
a Lantern simulation artifact of the sandbox's chained proxy (the font
CSS fetch is modeled at ~780 ms through it). Per the standing rule, the
simulated EN-gold figure is recorded as **not yet shown met in
simulation**; the definitive check is the baseline's own live sweep
(`cwv-run.sh`, both hosts × the same 8 pages) re-run after this PR merges
and the batched cadence deploys it — that re-sweep is the one remaining
§1.9 action, and it belongs to the §16 technical sign-off checklist if
the merge/deploy lands after Phase 1 closes. TBT (a monitoring metric,
not a §1.9 threshold) fell to 0–530 ms in the final local sweep from
3,300–6,550 ms live. INP remains field-only → Phase 13 RUM, as recorded.

### Gates on the final tree

Full sequential Astro build complete — dist **19,946 files** (19,945
measured for the fixed code, +1 for the restored comment-only fonts.css;
net +1 vs the Phase 0 baseline of 19,945, under the 20,000 cap) ·
check-seo OK · check-wiring OK (215 countries, 97 languages) ·
check-kw2 OK · check-i18n 97/97 OK (50 main + 47 world, explicit args) ·
esbuild parse of the edited TypeScript OK. The follow-up PR's remote
diff = exactly 7 files: `web/src/layouts/Base.astro`,
`web/src/styles/global.css`, `web/src/scripts/live.ts`,
`web/src/scripts/chart.ts`, `web/public/fonts/fonts.css`, and this
report + `CWV-BASELINE.csv` (the dated after-fix section) — verified
against the PR's changed-files list after the push.
