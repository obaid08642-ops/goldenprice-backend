# Phase 15 — Implementation priority & rollout (§15): execution report

**Executed:** 2026-12-07 (overnight chain, after Phases 0–14).
**State:** executed in full + re-checked; **STAGED-READY** (package-authored
delta — see "Method & named deviation"). Base: main `b710ae5c` (fresh-read at
start and at staging; PR #386 merged, open-PR count = **0**).

## What §15 is — and what this phase therefore does

§15 contains no new feature build. It is the plan's rollout constitution:
six priorities (P1 critical foundation → P6 continuous optimization) that
order everything else, plus the standing instruction *"do not attempt to
publish every possible page immediately."* The Phase 0 audit verdicted all
six priorities "Partially working" and named the phase's one undelivered
artefact (gap 6.6 / problems-table P5): **a dated 90-day schedule is not
yet a delivered artefact.**

Phase 15 therefore executes three things:

1. **Re-verification** — every §15 priority item re-walked against the
   post-execution state (Phases 1–14 changed nearly every Phase 0 verdict),
   with fresh evidence gathered today where a claim needed it.
2. **The dated 90-day rollout schedule** — `ROLLOUT-90-DAY.md` in this
   delta (Mon 2026-12-07 → Sun 2027-03-07), sequenced strictly by §15's
   priority order. This closes gap 6.6 / P5 as an artefact.
3. **The priority-ordered rollout backlog** — `ROLLOUT-BACKLOG.md` in this
   delta: every remaining item from Phases 1–14 and the owner list, each
   with owner, gate/dependency and schedule slot. It is Phase 16's working
   input; the sign-off itself remains Phase 16's.

## Fresh evidence gathered today (2026-12-07, ~08:05–08:10 Riyadh)

- **Main** = `b710ae5c` ("Merge PR #386: SEO Phase 3…", 2026-12-07T04:29Z),
  read via the public REST API. **Open PRs: 0** — the queue is empty; the
  eleven staged phase PRs (4–14) are the entire forward queue.
- **Cadence run #24 fired** (id 47745161901, created 2026-12-07T03:50:55Z
  = 06:50 Riyadh, head `795c0570`, status completed / **success**) — and
  **apex is STILL pre-fix on every marker** (re-verified by direct fetch):
  `fonts.css` = 790 B ending in the functional
  `@import url('https://fonts.googleapis.com/…')`; `/en/eg/gold/` links
  only `/fonts/fonts.css` (no Google Fonts link, no preconnects); served
  CSS still hash `DsCXYDLv`; AssetPage bundle still `CTuS0kJT`
  (589,821 B). World re-verified post-fix in the same pass
  (`fonts.css` 1,100 B, 0 functional `@import`). **Three consecutive
  successful cadence runs (#22, #23, #24) have now failed to land on
  apex** while world deployed after #22 — the apex-side verdict (silent
  hook-POST failure under the workflow's continue-on-failure path, or an
  apex build stuck Queued) stands, and the manual apex deploy is the
  rollout's Day-0 action, not a "wait for the next slot" item. Recorded
  in the overnight report's cadence watch log.
- **Monitoring crons verified enabled** (scheduler list, this session):
  `radar-price-ai-visibility-panel` (weekly, Mon ~09:52 Riyadh) and
  `radar-price-uptime-daily` (daily 07:15 Riyadh; first run Tue
  2026-12-08) — Phase 13's §13.1/§13.3 installations are real, not
  merely documented.
- **Staged-package inventory verified**: all eleven packages
  `plan-exec/phase4-push/` … `phase14-push/` present with manifests
  (`intended-paths.json` + chunk lists; Phases 5–14 also carry
  `files/` + `STAGING-NOTE.md`; Phase 4's report rides inside its delta).
- **MONITORING-RECORD.md verified** at `~/workspace/gp-growth/` with its
  honesty rule intact (series read "no data — reason", never zero-filled);
  §A already carries the live-tested Bing rows (GetQueryStats empty set;
  GetKeywordStats demand data).

## Per-priority tally

### Priority 1 — Critical foundation (9 items)

| # | §15 item | State today | Evidence / owner of the residual |
|---|---|---|---|
| 1 | Complete project audit | **Done** | Phase 0: 114/114 items verdicted; deep audit 2026-12-06 |
| 2 | Verify current routes and pages | **Done** | Phase 3 census (19,287 pages, 0 missing); Phase 14 SiteOne discovery crawl: 957 URLs — 956×200, 1 designed 301, 0 broken |
| 3 | Correct rendering issues | **Done + staged** | §1.9 shift mechanisms removed (#384 merged); country-home double-H1 fix staged in Phase 4 (SiteOne caught it at crawl scale: 443 pages) |
| 4 | Correct indexing issues | **Done agent-side** | IndexNow diff-based (#365); Phase 7 lastmod honesty staged. Residual is external: **0 externally indexed pages** — per-pattern audit due **Wed 2026-12-16** (backlog P1-a) |
| 5 | Fix canonical and hreflang | **Done** | Phase 1 hreflang fix merged (#382); Phase 7 two-host reciprocity census: 0 failures over 32,718 URLs (staged) |
| 6 | Fix robots and sitemap | **Done** | robots allow-all re-verified live on both hosts (Phase 7/8); sitemap census 32,718 URLs, 0 missing, 0 sitemap'd-noindex (staged) |
| 7 | Data freshness & source transparency | **Done + staged** | Phase 5 complete: 8-state taxonomy, `/api/sources` registry (157 assets), 15-min freshness monitor, LIVE-chip defect fixed — all in the staged Phase 5 delta |
| 8 | Verify Core Web Vitals | **Measured; one named residual** | CLS closed with proof (0.000 in after-runs; live on world). Residual: **apex live re-sweep**, gated on the apex deployment anomaly (fresh evidence above) → backlog P1-b, schedule Day 0–1 |
| 9 | Install monitoring | **Done** | Phase 13 system + the two crons verified enabled today; MONITORING-RECORD opened |

**P1 verdict: complete agent-side; two named residuals** — (i) §1.9 apex
re-sweep (deployment-gated; owner manual deploy), (ii) indexation itself
is engine-side (audit 2026-12-16). Neither is an unexecuted agent item.

### Priority 2 — High-value search coverage (8 items)

| # | §15 item | State today |
|---|---|---|
| 1 | Identify the most valuable assets | **Done** — catalogue deduplicated 164 → **157** unique slugs (Phase 1 guard); prioritisation per the keyword programme (nickel template) |
| 2 | Research actual keywords | **Done** — 323 records (157 assets + 166 USD pairs), ~110K phrases mined under the satisfiability standard; no volume invented |
| 3 | Select priority countries and languages | **Done** — 215 countries; 97 languages (50 main + 47 world, split resolved); LANGUAGE_MARKET_MATRIX (704 rows, Phase 2) |
| 4 | Build global category pages | **Done by decision** — Phase 3 §3.3 chose the country-first hierarchy and **rejected global category hubs on cap arithmetic**; a recorded decision, not an omission |
| 5 | Build core asset pages | **Done** — census-verified; **0 pages under 300 words** corpus-wide |
| 6 | Build high-value localized pages | **Done** — 97 languages across two hosts; F9 city layer verified (447 figures / 42 cities / 4 countries, every figure primary-sourced; world-build-only by cap arithmetic) |
| 7 | Publish useful calculators and converters | **Done** — live; Phase 13 instruments their use. One named follow-up: barrel conversion in the web units converter (backlog P2-a; file sits inside Phase 5/6 deltas) |
| 8 | Add relevant internal links | **Done + gated** — Phase 10 hub pair section staged; Phase 14's check-links gate (staged) makes link integrity a build gate |

**P2 verdict: complete.** Further expansion runs only through the
structural-headroom programme (cap-gated by design — §15's own "do not
publish every possible page immediately" applied to ourselves).

### Priority 3 — Keyword intelligence expansion

- The programme is **complete**: all batches B0–B10 merged (consolidated
  #383; Phase 2 #385); 323 records; mining unit = asset × language with
  per-phrase market tags (the ~32K-pair model, not a cartesian of API
  calls).
- The ingest pipeline (`kw-api-ingest.mjs`, Phase 2) activates per key:
  **Bing Webmaster and Mangools connectors are CONNECTED and verified
  working** (2026-12-07, real account data returned). Remaining keys are
  owner-bound in the FREE-API-GUIDE order (Gemini → Google Ads chain →
  YouTube/GSC activation → Trends alpha → Naver) — backlog P3-a.
- §15's own prioritisation rule ("start with high-demand categories, then
  scale on evidence"; problems-table P8: *the rest from Search Console
  after launch*) is dispositioned honestly: the GSC-driven second wave
  **cannot run while externally indexed pages = 0**. It is scheduled as
  a Month-3 evidence decision (backlog P3-b), not listed as missing work.

**P3 verdict: complete as a programme; the evidence-driven second wave is
scheduled, gated on indexation data that does not exist yet.**

### Priority 4 — AI search readiness (7 items)

| # | §15 item | State today |
|---|---|---|
| 1 | Verify AI crawler accessibility | **Done** — 12 UAs × 3 pages all 200, byte-identical; robots names 21 AI agents; Phase 8 AI-CRAWLER-POLICY (staged) |
| 2 | Improve initial HTML | **Done** — prices server-rendered in initial HTML; Phase 14 §14.4 re-verified live on the apex gold page |
| 3 | Improve source attribution | **Done + staged** — Phase 4 byline; Phase 8 contactPoint; Phase 5 `/api/sources`. Named follow-up: per-asset source rendered on asset pages, post-Phase-5-merge (backlog P4-a) |
| 4 | Add suitable structured data | **Done + staged** — Phase 6 census: 70,097 JSON-LD blocks, 100% parse, zero review/aggregateRating; new types + check-schema gate staged |
| 5 | Improve answer clarity | **Done** — answer card + FAQPage verified (Phase 8 §8.3); no manufactured FAQ |
| 6 | Build AI citation monitoring | **Done; first reading date-gated** — panel extended to 101 rows/week (Claude + Grok + AI Mode; structured price-check field); cron verified enabled today. **First real reading due Thu 2026-12-10** — nothing fabricated before that date |
| 7 | Evaluate public API and MCP | **Done + staged** — Phase 9: `/v1/price/:sym` + unit conversion shipped to the delta; MCP completed to 11 read-only tools; `server.json` authored. Registry submission is owner-bound (backlog P4-b) |

**P4 verdict: complete agent-side.** Remainders are date-gated
(2026-12-10 reading), deployment-gated (GEO live re-run — backlog P4-c)
or owner actions (registry submission).

### Priority 5 — Authority and distribution (6 items)

| # | §15 item | State today |
|---|---|---|
| 1 | Publish original research | **Partial by design** — Phase 10 §10.2: all 8 plan content classes are produced from our own data; daily briefs live. The **weekly report** is a specified build item (brief.js 7-day extension), data-lane owned — backlog P5-a |
| 2 | Develop external references | **Prepared; sends owner-bound** — Phase 10's 50-target programme by class, under the no-paid-links guardrails; Phase 14's GEO gate ships as an owner paste |
| 3 | Build brand presence | **Partial, owner-bound by nature** — Telegram channel + WhatsApp channel live and posting; **no YouTube/X/LinkedIn/Facebook/Instagram/TikTok/Reddit account exists** (verified Phase 11); creation is owner brand work — backlog P5-b |
| 4 | Publish useful social content | **Live on owned channels** — one combined AR+EN brief per Riyadh day; Phase 11 strategy + measurement framework staged; UTM pass is the data-lane item that starts the baseline clocks — backlog P5-c |
| 5 | Create genuine comparison resources | **Done** — the asset-pair compare tool is live in every language; Phase 10 hub section staged; per-pair static pages cap-deferred to the headroom programme (arithmetic in Phase 10's report) |
| 6 | Improve repeat-user value | **Done** — My Gold flagship (#362), watchlist/alerts; Phase 13's behaviour events (15 call sites) instrument the loop (staged) |

**P5 verdict: agent-side complete; the open half is owner-bound by
nature** (account creation, outreach sends) and is scheduled with owners
in the 90-day plan — not disguised as agent work.

### Priority 6 — Continuous optimization (6 decision rules)

§15-P6 is a decision loop ("use measured performance to decide: which
assets deserve more pages · which languages need expansion · which
markets deserve localization · which content needs improvement · which
technical issues limit discovery · which sources need reliability").

- **The loop is installed**: weekly AI panel (Mon, extended grid), weekly
  search-performance pull + monthly review (Phase 13 system), daily
  uptime sweep (first run 2026-12-08), quarterly SEOnaut crawl, Phase
  14's post-deploy gates (SiteOne + GEO pastes), MONITORING-RECORD as
  the standing ledger.
- **There is no measured series to optimise from yet** — stated plainly:
  Bing `GetQueryStats` returns an empty set (live-tested, Phase 13);
  GSC slices are owner-bound until the Search Console API activates;
  the first panel reading is 2026-12-10. Any "optimisation decision"
  taken today would be invented data, which the plan's execution rules
  forbid.
- **§15's contribution**: the 90-day schedule fixes the review points at
  which each P6 question gets its first evidence-based answer — the
  2026-12-16 indexation audit (discovery limits), the January monthly
  review (first referral + stability lines), the Month-3 review
  (expansion/localisation/second-wave decisions), and the Day-90
  programme review feeding §16.

**P6 verdict: system installed; first decisions scheduled.** This is the
honest terminal state for §15 — the loop runs on the schedule, not on
claims.

## Context carries — dispositioned by name (per the phase brief)

- **Structural-headroom queue** (F11 per-pair pages · §10.1's two prose
  explainers — oil benchmarks, central-bank reference rates · Phase 8's
  /ai/*.json trio): **not §15 build work** (§15's text assigns no page
  builds; its own first principle forbids publishing everything at
  once). All three are registered in the backlog (P2-b) in their
  readiness order, and the 90-day schedule gives the programme a
  **design-first slot in Month 2** — headroom arithmetic and the chosen
  mechanism (e.g. host split deepening vs page-count relief) are
  decided there, before any page is built.
- **Phase 14 security-header follow-up** (HSTS + X-Frame-Options into
  `_headers`; CSP Report-Only → enforcing decision) and **accessibility
  component fixes** (header icon aria-labels, calculator input labels):
  **§16 items**, as the brief states — registered in the backlog
  (P1-c, P1-d) with their triggers (the header PR lands after Phase 4
  deploys, so the crawl gate's criticals burn down in one pass).
- **P11 replacement roadmap R-0…R-6**: owner decision + data-lane
  programme, **§16 checklist** — registered in the backlog (P-Data-1)
  with R-0 (sight the keyed plan terms) as the only no-code first step,
  scheduled Month 2. §15 changes no live data flow.

## Cap arithmetic

Delta = **3 new documentation files** under `docs/seo/phase-15/`
(docs are not built into dist — the same +0 pattern as Phases 11/12).
**Phase 15 delta = +0 dist files → combined Phase 4–15 staged tree stays
19,998/20,000 (headroom 2).** No page-adding work exists in §15; the
headroom programme is scheduled design-first precisely so nothing is
ever sized silently against the cap.

## Gates run this phase

- Fresh main read (REST API): `b710ae5c` at start and at staging;
  open-PR count 0.
- Live fetches: apex + world `fonts.css` and apex `/en/eg/gold/`
  (marker table above); workflow runs list (run #24 recorded).
- Scheduler list: both Phase 13 crons enabled.
- Package inventory: all 11 staged packages + manifests present.
- Overlap grep: `docs/seo/phase-15/` appears in **no** Phase 4–14
  manifest (all `intended-paths.json` checked) — **zero overlap, no
  merge-order constraint**.
- Full build: **not run** — docs-only delta (+0 dist by construction,
  the Phases 11/12 precedent); a build would exercise no changed code
  path. Stated plainly rather than implied.

## Method & named deviation

As in Phase 14, this delta was **authored directly into the push
package** (`plan-exec/phase15-push/files/`) rather than committed in a
worktree: the sandbox execution-risk flag has fired on repo content in
three separate phase seats (Phases 5, 8, 14), and §15's delta is three
new files whose correctness does not depend on worktree state — each
was verified against current main by the checks above (main tip read,
zero-overlap grep, no existing `docs/seo/phase-15/` on main — the path
is new). The push, when the owner's card is approved, is:
`create_branch muse/seo-phase15` from current main → one push-files
snapshot (one chunk, 3 files) → one PR. No push was attempted from this
seat, per the overnight protocol.

## Re-check outcome

§15 re-walked after execution: all six priorities tallied above against
fresh or phase-record evidence; the phase's one missing artefact
(dated 90-day schedule) now exists; every carry named in the brief is
dispositioned; every named remainder from Phases 1–14 appears exactly
once in `ROLLOUT-BACKLOG.md` with an owner and a schedule slot. Nothing
in §15 remains unexamined. **Phase 16** owns the acceptance sign-off
against this backlog + the §16 checklist the earlier phases recorded.
