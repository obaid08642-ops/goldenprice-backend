# Rollout — the dated 90-day schedule (§15 deliverable; closes gap 6.6 / P5)

**Window:** Mon **2026-12-07** → Sun **2027-03-07** (90 days).
**Sequencing rule:** §15's priority order governs — foundation first
(P1), then coverage (P2/P3), AI readiness (P4), authority (P5), and the
optimization loop (P6) deciding on evidence as it arrives. Expectation
yardstick = the owner's A10 timelines: **AI visibility in weeks ·
organic search in 2–4 months · authority in 12–24 months** — the
Day-90 review judges the programme against those horizons, not against
instant results.

**How to read this schedule:** every item names its owner —
**Owner** (Nayf: approvals, pastes, console actions, brand work) ·
**Reviewer** (merges) · **Agent** (Muse follow-up work) · **Data lane**
(backend/data programmes) · **Cron** (already-scheduled automation).
Items gated on a merge or a deployment say so; nothing here assumes a
gate has passed before it has.

---

## Day 0–1 — Mon 2026-12-07 → Tue 2026-12-08: unblock deployment, start the merge train

1. **Manual apex deploy (Owner, Cloudflare dashboard).** Three
   consecutive successful cadence runs (#22 02:37, #23 04:49, #24 06:50
   Riyadh) left apex serving the pre-#384 build while world deployed.
   Redeploy the apex Pages project (or re-trigger its deploy hook).
   *Then, Agent:* re-check the 4 markers (fonts.css comment-only ·
   Google Fonts link + preconnects · `.geo` position:fixed · AssetPage
   ≈409 KB) and re-run `plan-exec/cwv-run.sh` for apex → **§1.9 closes**
   if the sweep passes on both hosts, else it escalates with the new
   evidence. (Backlog P1-b.)
2. **Merge train — approval cards in order (Owner approves, Reviewer
   merges).** Eleven staged PRs, pushed one per approval, merged in
   this order (constraints: Phase 4 before 7 · Phase 6 before 8 ·
   Phase 5 before 9 · Phase 6 before 14):
   **Phase 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14**, then
   **Phase 15** (this rollout) and **Phase 16** last.
   After each merge, the next phase's package is re-diffed where a
   shared file is named (Phase 5 is stacked on Phase 4's render.ts /
   AssetPage.astro; the four constraints above). One cadence slot after
   each merge carries it live; pushes/merges themselves cost no builds.
3. **Uptime cron first run — Tue 2026-12-08 (Cron).**
   `radar-price-uptime-daily` (daily 07:15 Riyadh) starts logging to
   MONITORING-RECORD; the daily series begins, honestly, from this date.

## Week 1 — Dec 7–13: owner pastes + console items (≈30 minutes of owner time, any morning)

4. **CI pastes (Owner, GitHub web UI — the connector cannot write
   `.github/workflows/`):** Paste 1 `validate.yml` → Paste 2
   `crawl-gate.yml` → Paste 3 `geo-gate.yml` (files + click-by-click in
   Phase 14's CI-WIRING.md). Paste 1 also discharges Phase 6 carry #4
   (check-schema enters CI via `npm run build`).
5. **Play Console (Owner):** paste **listing pack v2** (Phase 12 —
   corrects all stale numbers on both live listings: 219→215 ×4,
   164→157, 51→97, ~161→166, tax 176→198) and confirm the **Dataset**
   error text from Search Console → Enhancements → Dataset → Invalid
   (one example link; the fix then lands on the exact template).
6. **MCP registry submission (Owner):** publish Phase 9's
   `server.json` through the GitHub-authenticated registry flow.
7. **Search consoles (Owner):** retry the GSC world-sitemap submission
   inside the Domain property; add world as a Yandex host + submit its
   sitemap. GA4 data retention → 14 months. (Bing is closed — both
   hosts verified, both sitemaps Success, via the connector.)
8. **Thu 2026-12-10 — first AI-visibility panel reading (Cron/Agent).**
   The extended grid (101 rows/week: ChatGPT Search, Perplexity, AI
   Overviews, Gemini, Copilot + Claude + Grok + AI Mode) produces its
   first real reading on the panel programme's date; weekly Mondays
   thereafter. This is the P4/P6 series' day one — no reading is
   claimed before it exists.

## Week 2 — Dec 14–20: first verification wave (deployment-gated)

9. **Wed 2026-12-16 — per-pattern indexation audit (Agent).** The
   programme's binding-constraint check: indexation by URL pattern from
   the GSC Pages report (owner read) + Bing connector stats, against
   the Phase 3 architecture (which patterns earn indexing first, which
   are queued, which are refused). Output feeds the P6 decision loop.
10. **Post-merge verifications, as the train lands (Agent):**
    - Hosted Schema Markup Validator + Rich Results Test on Phase 6's
      7 recorded URLs — trigger: Phase 6 merged **and** a cadence
      deploy carries the new types.
    - GEO Optimizer live re-run — trigger: Phase 8 deployed (expected
      movement: ai_discovery's two verified sub-items now true).
    - §8.4 per-asset source render on asset pages — trigger: Phase 5
      merged (small follow-up PR on the merged tree).
    - check-pages / check-links first full-dist runs — in PR CI after
      Paste 1; genuine findings fixed on the branch.
    - SiteOne gate re-baseline on its first GitHub-hosted run (after
      Paste 2) — the two sandbox probe artifacts (TLS/DNS) retire there.
11. **Security-header follow-up PR (Agent)** — HSTS +
    X-Frame-Options into `_headers`, CSP enforcing decision prepared
    for the owner. Sequenced **after Phase 4 deploys**, so the crawl
    gate's criticals (443 double-H1 pages + headers) burn down in one
    pass. Accessibility component fixes (aria-labels, form labels) ride
    the same follow-up.

## Weeks 3–4 — Dec 21 – Jan 3: consolidation

12. **Merge train completes; §16 pre-check (Agent).** With all phase
    PRs merged and deployed, walk the ROLLOUT-BACKLOG once: every item
    is either closed with evidence, running on its cadence, or carried
    into §16 with its gate named. No item silently drops.
13. **Data-lane starts (Owner decision → Data lane):** R-0 of the P11
    roadmap — sight the keyed plan terms (metals.dev / Twelve Data /
    Alpha Vantage) in writing. This is the only no-code step; R-1/R-2
    sequencing is decided from what R-0 returns.
14. **ADMIN_TOKEN vault registration (Owner)** — registers the
    `radarprice-admin` connector and unblocks the daily video pipeline
    (and the YouTube/TikTok formats that inherit it in Month 2–3).

## Month 2 — January 2027: first measured month

15. **First monthly monitoring review (Agent, early January)** —
    MONITORING-RECORD §§A–D read whole: first AI referral-visits line
    (monthly GA4 read), second panel reading → first citation-stability
    figure, social series state. P6's first evidence-based answers go
    on record (which technical issues limit discovery; which sources
    need reliability).
16. **UTM pass + weekly brief (Data lane).** The brief's outbound links
    gain the `<platform>/social/<format>` UTM triple — the Telegram/
    WhatsApp baseline clocks start the day it lands. The weekly-report
    format (specified in Phase 11) is built as the brief.js 7-day
    extension.
17. **Structural-headroom programme — design first (Agent).** The cap
    (19,998/20,000 staged; fluctuating by hundreds per build) is the
    constraint, so Month 2 produces the **design + arithmetic**, not
    pages: the mechanism (host-split deepening vs page-count relief),
    then the queue in readiness order — (1) F11 per-pair pages (8-pair
    opening set, generation pattern registered in Phase 10), (2)
    §10.1's two explainers (oil benchmarks; central-bank reference
    rates, sourced from Phase 5's registry), (3) Phase 8's /ai/*.json
    trio. Builds start only when the design shows real headroom.
18. **Social account creation (Owner, brand work)** — YouTube first
    (handle order: radarprice → radarpriceorg → getradarprice);
    `sameAs` gains each profile as it exists, never before. Phase 11's
    launch order governs what starts posting, and in what order.
19. **Remaining API keys (Owner, vault — FREE-API-GUIDE order):**
    Gemini → Google Ads chain → YouTube Data API + Search Console API
    activation → Trends alpha application → Naver. Each key that lands
    activates its `kw-api-ingest.mjs` adapter; the Search Console API
    specifically unblocks §13.2's GSC slices and §13.4's log metrics
    path (with a re-issued Cloudflare token).

## Month 3 — February 2027: deadlines + the second-wave decision

20. **EU trader-status (DSA) declaration — before February 2027
    (Owner, Play Console).** Declare as trader (advice on record);
    hard external deadline, scheduled first in the month, not last.
21. **AdSense follow-through (Owner, on Google's verdict):** create
    the 7 Display unit IDs after acceptance, confirm Auto Ads stays
    OFF, Funding Choices CMP; Media.net codes after its approval;
    Monetag (In-Page Push only) only after the AdSense decision.
22. **GSC-driven keyword second wave — decision point (Agent, P6).**
    IF the indexation audit + GSC data show real impressions by now,
    Priority 3's deferred leg runs: expand from Search Console evidence
    (queries the market actually asks), per P8's prescribed shape. If
    indexation is still zero, the decision is recorded as deferred
    with the evidence — not forced.
23. **Second monthly review (Agent)** — trend vs January: panel
    stability series, referral lines, uptime record, indexation trend
    against the A10 yardstick (search: month 2 of a 2–4-month horizon).

## Day 90 — Sun 2027-03-07: programme review → §16 sign-off

24. **Programme review against this schedule (Agent + Owner).** Every
    dated item above: done / running / deferred-with-evidence. The A10
    expectations are checked honestly (AI: weekly readings exist ·
    search: 2–4-month horizon, trend readable · authority: 12–24
    months — explicitly **not** due).
25. **Phase 16 acceptance pass.** The five acceptance groups
    (Technical · Keyword · Data · AI · User) are signed off group by
    group against evidence, using ROLLOUT-BACKLOG as the checklist.
    Anything that cannot be signed is named with its missing evidence
    and its next date — the plan's rule is that the project is complete
    only when acceptance can be *demonstrated*.

---

**Standing cadences inside the window (already installed):** batched
deployments ≈10 slots/day on the CME-gated grid (~460 builds/month vs
the 500 cap) · daily Telegram brief (one combined AR+EN message,
08:00–12:00 Riyadh) · daily uptime sweep 07:15 · weekly AI panel
(Mondays) · weekly search-performance pull · 15-minute freshness
monitor (backend, Phase 5) · quarterly SEOnaut crawl (next due in the
window's final month).
