# Phase 8 — AI Search, GEO, AEO & LLM Discoverability (§8)

**Status:** executed in full + re-checked 2026-12-07. Branch `muse/seo-phase8`
from main `795c0570`, built and gated locally in `~/workspace/gp-wt-plan6`.
Push state: **STAGED-READY** (see the staging note in
`plan-exec/phase8-push/`); the delta is also committed locally on the branch.

**Delta (5 files):** `web/src/layouts/Base.astro` (Organization contactPoint) ·
`web/src/pages/llms.txt.ts` (full-catalogue language count) ·
`web/public/.well-known/ai.txt` (new) ·
`docs/seo/phase-8/AI-CRAWLER-POLICY.md` (new) · this report.

## Spent-hunk accounting (the staged ai_discovery package)

The Phase-2-staged patches in `plan-exec/phase8-staged/` bundle five elements.
Three were already spent by earlier phases and were **not** re-applied; this
phase verified each in place instead:

| Element | Spent by | Verified |
|---|---|---|
| Base.astro htmlLang hunks (staged patch, hunks 1–2) | Phase 1 §1.6, merged in #382 | Present on main |
| render.ts visible byline (staged `item5-render-llms.patch`, hunk 1) | Phase 4 §4.5 | Present in Phase 4's staged delta + Phase 6 dist (G-DATES/G-BYLINE addressed) |
| Base.astro MobileApplication node (staged patch, hunk 3, second element) | Phase 6 §6.2 | Present in Phase 6's staged delta (census 1,016 main / 1,029 world) |
| Base.astro Organization **contactPoint** (staged patch, hunk 3, first element) | **Phase 8 — this PR** | Dist-verified below |
| llms.txt.ts `ALL_LANGS` count (staged `item5-render-llms.patch`, hunk 2) | **Phase 8 — this PR** | Dist-verified below |
| `public/.well-known/ai.txt` (staged `ai.txt`) | **Phase 8 — this PR** | Dist-verified below |

## Per-item tally

- **§8.1 Target platforms — closed agent-side (instrumented).** The weekly
  AI-visibility panel (`gp-growth/AI-VISIBILITY-PANEL.md`) logs ChatGPT Search,
  Perplexity, Google AI Overviews, Gemini and Microsoft Copilot **per engine,
  never merged into one score** — the plan's "do not assume all platforms
  share the same index" is the panel's founding design (its protocol records
  each engine's different retrieval source). The weekly cron
  (`radar-price-ai-visibility-panel`, Mondays ~09:52 Riyadh) was verified
  enabled today. Not yet instrumented: Google AI Mode, Claude, Grok —
  recorded as panel-extension items for the first real reading
  (**2026-12-10, date-gated**) under Phase 13's measurement workstream
  (gap 4.4). No per-platform citation data exists yet to optimise against;
  that is a calendar fact, not a defect.
- **§8.2 AI-readable content — closed (re-verified).** On this phase's fresh
  build, the sampled asset page (`/en/eg/gold/`) carries the explicit asset
  name, price (static `data-price` HTML), unit, currency, market, Dataset
  with temporal/spatial coverage and update context, all without JS. Since
  the Phase 0 audit the surface strengthened further: Phase 5's 8-state
  data-status taxonomy now renders in the hero (the §8.2 "data status"
  element), and Phase 4 shipped the methodology page in 97 languages.
- **§8.3 Answer-focused content — closed (re-verified).** The same page
  carries FAQPage with live-price answers plus the direct answer card; the
  FAQs are data-backed. No artificial FAQ sections were created — the plan's
  caution is honored as written.
- **§8.4 Source-backed content — closed at the data layer, one named carry.**
  Phase 5's registry (`GET /api/sources` + `docs/seo/phase-5/SOURCE-REGISTRY.csv`)
  records the per-asset primary/backup provider, URL, licensing (incl. the
  P11 scrape risk) and transformations for all 157 assets; the methodology
  page documents the source classes publicly; every Dataset attributes its
  page to the Organization as creator. **Carry:** rendering the registry's
  per-asset primary source on each asset page is gated on Phase 5's merge —
  its `/api/overview` provider field is the vehicle, the field does not
  exist on main, and building on a staged delta is out of bounds; it also
  lands on the render.ts/AssetPage.astro stack, which collapses at merge.
  Same disposition Phase 6 recorded for the schema-side provider. Assigned:
  post-merge follow-up, §16 checklist.
- **§8.5 GEO / citation readiness — closed as far as truth allows.** Shipped
  here: Organization `contactPoint` (GEO brand_entity `has_contact_info`) and
  `/.well-known/ai.txt` (ai_discovery `has_well_known_ai`); shipped earlier
  and credited: visible byline + full date (G-DATES / G-BYLINE, Phase 4).
  **sameAs pillars:** Wikipedia, LinkedIn and Crunchbase profiles **do not
  exist** for this entity — the tranche's honesty constraint forbids citing
  profiles that don't exist; today's true pillar set (Telegram, WhatsApp,
  Wikidata) is what the schema carries. Creating the missing profiles is
  owner-side brand work; the code side adds each URL to the same `sameAs`
  array the day a profile exists. **GEO re-run blocked:** the vendored GEO
  Optimizer clone failed the sandbox execution-risk check in this session,
  so the tool was not executed; the after-state below is verified
  check-by-check against the tool's own baseline detail, and a live re-run
  on both hosts is a named post-deploy follow-up (Phase 14 wires the same
  tool as a CI gate, where the flag does not apply). **/ai/*.json trio
  deferred** — see the cap arithmetic.
- **§8.6 llms.txt — closed (defect fixed).** The audit's "counts differ
  between hosts" was live-proven this session: apex llms.txt claimed **50**
  languages, world claimed **48**, the catalogue is 97. Both builds now emit
  `ALL_LANGS` and state 97 (dist-verified: "215 countries and 97
  languages"). llms.txt stays in its plan-assigned place: optional, never
  above crawlability or data quality.
- **§8.7 AI crawler policy — closed agent-side, one owner-bound remainder.**
  The policy is now documented (`AI-CRAWLER-POLICY.md`): search retrieval,
  user-triggered retrieval and model training are each **Allow**, by name —
  matching robots.txt, re-verified live on both hosts today (12 named AI
  agents with explicit `Allow: /` groups; no `Disallow` for any AI agent;
  GEO baseline `bot_blocks: []`). The machine-readable policy surface
  `/.well-known/ai.txt` ships in this PR (live today: 404 on both hosts).
  Crawler verification is specified against **official IP ranges, never UA
  strings** (OpenAI's `gptbot.json` / `searchbot.json` / `chatgpt-user.json`
  and Google's `developers.google.com/static/crawling/ipranges/` all
  verified reachable today; procedure in the policy doc). **Remainder
  (owner-bound):** the first live log-verification pass needs request-log
  access — the Cloudflare token was deleted (API 401) — carried to the §16
  checklist with §1.3.

## GEO ai_discovery / brand_entity — static verification

The tool could not be re-run (above), so each baseline detail from
`tools/smoke-out/geo-apex-eg-gold.json` (2026-12-06, score 77, ai_discovery
0/3, brand_entity 5/12) is verdicted against this phase's built dist:

| Detail | Baseline | After Phase 8 |
|---|---|---|
| `has_well_known_ai` | false | **true** — file in dist, exact staged content |
| `has_summary` / `summary_valid` | false | false — /ai/summary.json deferred (cap) |
| `has_faq` / `faq_count` | false / 0 | false — /ai/faq.json deferred (cap). Pages carry real FAQPage schema; the check wants this file specifically |
| `has_service` | false | false — /ai/service.json deferred (cap) |
| `has_webmcp_declaration` | false | false — WebMCP is Phase 9's surface, not §8's |
| `has_markdown` | false | false — not addressed; llms.txt is the site-level markdown map |
| brand_entity `has_contact_info` | false | **true** — contactPoint dist-verified on sampled home pages in 6 languages (en/eg, ar/sa, es/mx, hi/in, ur/pk, pt/br), exactly once each, and absent from asset pages (emission scope unchanged) |
| brand_entity `kg_pillar_count` (asset page) | 0 | 0 — by design: the Organization node is home-scoped; asset pages attribute via Dataset `creator`. Not chased (see §8.5) |

## File-cap arithmetic (binding)

Main-only dist on this phase's build: **19,947 files** (the +1 is ai.txt;
the same-commit band is 19,546–19,946 depending on the live-overview state
at build fetch — Phase 3 census evidence). Combined staged tree (Phases
4–7): 19,996. **Phase 8 delta: +1 dist file → combined 19,997 / 20,000,
headroom 3.** The /ai/summary.json + /ai/faq.json + /ai/service.json trio
would take the combined tree to exactly 20,000 — zero headroom against a
count that fluctuates by hundreds with the data fetch, so a cadence build
at a fuller overview state would breach the cap and fail production
deploys. Per the §3.3 precedent the trio is **dispositioned, not shipped**:
revisit when headroom is structural (file-cap workstream), and note §8.6's
scepticism plus execution rule 13 (third-party GEO claims are experimental)
both argue against spending the last files of headroom on this surface.

## Gates (final tree)

- `npm run check` exit 0 — i18n 97/97 · check-seo OK · check-wiring OK
  (215 countries, 97 languages) · check-kw2 safety 11,332/56,770 unchanged ·
  retail/costs/datasets green.
- Main build `[build] Complete!` — 19,687 pages, dist **19,947** ≤ 20,000,
  check-card-domain + world-redirects OK, indexnow self-skipped.
- World build `[build] Complete!` — 18,567 pages, dist
  **18,821** ≤ 20,000 (Phase 6's world reference 18,820 → +1 = ai.txt),
  post-steps OK (check-card-domain OK; world-redirects stripped the /ka/*
  rule as designed); world dist carries ai.txt, the 97-language llms.txt
  header and contactPoint (sampled /en/om/ + /ka/ge/ homes, exactly one
  each).
- Main fresh-read at start and at staging: `795c0570`, PR #386 still open
  (untouched — zero overlap with its 4 docs files).

## Overlaps for the post-merge re-diff

- **`web/src/layouts/Base.astro` — flagged.** Phase 8's contactPoint sits in
  the same one-line home JSON-LD block as Phase 6's MobileApplication
  element; Phase 4 also touches Base.astro (footer region). Recommended
  order for this file: Phase 6 before Phase 8, after which Phase 8's hunk
  re-diffs as a one-property addition. The changes are semantically
  independent (different array element vs. a property on the first element)
  and provably coexist: both shipped together in the tranche-1 staged patch,
  which parse-verified with the Astro compiler.
- `web/src/pages/llms.txt.ts`, `web/public/.well-known/ai.txt`, `docs/seo/phase-8/*`:
  zero overlap — none appears in any Phase 4–7 manifest.

## Named carries out of Phase 8

1. §8.4 per-asset source line on asset pages → post-Phase-5-merge follow-up (§16 checklist).
2. §8.7 first live crawler IP-verification pass → owner (Cloudflare log access) (§16 checklist).
3. /ai/summary.json · /ai/faq.json · /ai/service.json → deferred on cap arithmetic; revisit with structural headroom.
4. GEO Optimizer live re-run (both hosts, home + asset samples) → post-deploy follow-up; Phase 14 CI gate.
5. §8.1 panel extension (AI Mode, Claude, Grok) + first reading 2026-12-10 → Phase 13 (gap 4.4).
6. sameAs pillar creation (Wikipedia / LinkedIn / Crunchbase / YouTube profiles) → owner brand work; one-line code follow-up per profile created.
