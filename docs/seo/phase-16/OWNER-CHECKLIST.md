# §16 checklist — every remaining item, exactly once (final consolidated list)

**Compiled:** 2026-12-07 by Phase 16, from Phase 15's
`ROLLOUT-BACKLOG.md` (its IDs are preserved verbatim so cross-references
hold), every "§16 checklist" carry named in Phases 4–15's reports, and
the standing owner list. **Rule:** each item appears exactly once,
with an owner and a gate/trigger; the schedule slot is Phase 15's
`ROLLOUT-90-DAY.md`. Items marked **†§16** were **missed by the Phase
15 backlog** and are added by this phase — 14 of them; nothing else
was added, and no backlog item was dropped or renamed.

**Owners:** **Owner** (Nayf) · **Reviewer** · **Agent** · **Data
lane** · **Cron** (installed automation).

---

## 0. The merge train (the rollout's spine)

Thirteen staged PRs — Phases **4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
15, 16** — packages at `~/workspace/gp-growth/plan-exec/phaseN-push/`,
pushed one per owner approval card, merged by the reviewer in the
order **4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12 → 13 → 14 → 15 → 16**
(constraints: 4 before 7 · 6 before 8 for Base.astro · 5 before 9 for
openapi.json.ts · 6 before 14 for web/package.json; Phase 5 is stacked
on Phase 4's render.ts / AssetPage.astro and is re-diffed after Phase
4 merges). After each merge, one cadence slot carries it live;
pushes/merges cost no builds. Current open-PR count: **0** (verified
2026-12-07) — the train is the whole queue.

**Owner pastes riding the train** (GitHub web UI — the connector
cannot write `.github/workflows/`; files + click-by-click in Phase
14's CI-WIRING.md): **Paste 1** `validate.yml` (also discharges Phase
6 carry #4 and widens PR CI to the full gate set) → **Paste 2**
`crawl-gate.yml` → **Paste 3** `geo-gate.yml`.

## Priority 1 — Critical foundation

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P1-a | Per-pattern indexation audit (0 externally indexed pages is the binding constraint) | Agent | GSC Pages owner read + Bing connector | **Wed 2026-12-16** |
| P1-b | §1.9 residual: **manual apex Pages deploy first** (3 cadence runs #22–#24 succeeded without landing on apex; verified 2026-12-07), then marker re-check + `plan-exec/cwv-run.sh` apex re-sweep → closes acceptance T9's deployment half | Owner → Agent | Cloudflare dashboard deploy | Day 0–1 |
| P1-c | Security-header follow-up: HSTS + X-Frame-Options into `_headers`; CSP Report-Only → enforcing decision | Agent (+ Owner for the CSP call) | After Phase 4 deploys (crawl-gate criticals burn down in one pass) | Week 2 |
| P1-d | Accessibility component fixes: header icon controls' aria-labels; calculator input labels (SiteOne Run B evidence: 442 unnamed icon controls + 102 unlabelled inputs) | Agent | Rides the P1-c follow-up | Week 2 |
| P1-e | GSC Dataset defect: exact error text from Search Console → Enhancements → Dataset → Invalid (open one example link, read the exact issue name), then the fix lands on the exact template (5 candidate emitters identified by code investigation 2026-12-07; none named culprit before the error text) | Owner → Agent | Owner console read | Week 1 |
| P1-f | Backfill button re-run (one time, owner-pending since #313) | Owner | — | Any morning |
| P1-g | §13.4 crawler-log metrics: first live pass (the standing procedure is written, Phase 13) | Owner → Agent | Cloudflare token re-issue (†§16 line below) | Month 2 |
| P1-h | check-cities chain wiring (one line — it is in no build/CI chain today) | Agent | Rides the next cities-layer change (Phase 14 residual) | Opportunistic |
| †§16 | **Cloudflare token re-issue** (the old token was deleted; API returns 401). One owner action that unblocks P1-g, the §8.7 pass below, and any future log access | Owner | — | Week 1 |
| †§16 | §8.7 first live AI-crawler IP-verification pass (verify crawler hits against official IP ranges, never UA strings; procedure in Phase 8's AI-CRAWLER-POLICY.md) | Agent | Cloudflare token re-issue (same gate as P1-g; a distinct pass — AI crawlers specifically) | Month 2 |
| †§16 | GSC world-sitemap submission retry (submit `https://world.radarprice.org/sitemap.xml` inside the radarprice.org Domain property — no new property; the owner's 2026-12-06 attempt errored) | Owner | — | Week 1 |
| †§16 | Yandex: add world.radarprice.org as a separate host + submit its sitemap (Bing's half is closed — both hosts verified, both sitemaps Success) | Owner | — | Week 1 |
| †§16 | GA4 data retention → 14 months (GA4 property "Radar Price", G-VHDQWFSFRM) | Owner | GA4 console | Week 1 |
| †§16 | check-pages / check-links first full-dist runs (Phase 14's new gates are fixture-verified; their first full-dist run is the Phase 14 PR's own CI after Paste 1, or the first post-flag local run; genuine findings get fixed on the branch) + SiteOne gate re-baseline on its first GitHub-hosted run (retires the 2 sandbox probe artifacts) | Agent | Paste 1 (and Paste 2 for the re-baseline) | Week 2 |
| †§16 | Owner phone confirmation of the merged #364 mobile header fix (acceptance T10/U5 remainder — the owner's phone is the final visual judge) | Owner | — | Any morning |

## Priority 2 — Coverage & the structural-headroom programme

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P2-a | Barrel conversion in the web units converter (AssetPage.astro sits inside Phase 5/6 deltas) | Agent | After Phases 5+6 merge | Post-train |
| P2-b | **Structural-headroom programme** (design first, Month 2; builds only on proven headroom). Queue in readiness order: (1) F11 per-pair static pages — 8-pair opening set, pattern registered in Phase 10 (arithmetic: 1 pair × 97 langs = +97 → breach; refused at headroom 2–3 against ±400 build fluctuation) · (2) §10.1's two prose explainers (oil benchmarks; central-bank reference rates — sourced from Phase 5's registry) · (3) Phase 8's /ai/*.json trio (would land the tree on exactly 20,000) | Agent | Combined tree at 19,998/20,000; design must show the mechanism (host-split deepening vs page-count relief) | Design: Month 2 |
| P2-c | Gap 2.2 — Syria (SY) local data | Data lane | Decision recorded in Phase 5: NO daily-refresh commitment until (i) the ÷100 redenominated-pound unit basis is documented AND (ii) an automated daily ingest exists. SY stays lite; gap stays OPEN as an opportunistic carry | Opportunistic |
| P2-d | F9 city expansion beyond 42 cities / 4 countries | Data lane | Primary-sourced figures only (the standing evidence rule); unserved cities stay GAP | Opportunistic |
| P2-e | F14 completeness: tick sizes + further contract sizes | Data lane | Record-evidence rule only (a size ships only where a kw record states it); F14 fundamentals stay GAP by design | Opportunistic |
| †§16 | A6 remainder: regional oil benchmarks (Dubai/Oman crude, Murban, Urals) — document/cover as the worked example A6 requires (the gallon-vs-litre half is closed) | Data lane | Primary sources only | Opportunistic |
| †§16 | Dataset measurementTechnique dict carry (Phase 6 §6.3: no existing string states a technique; EN text proposed in Phase 6's report — rides a dict change in all 97 dicts) | Agent | After Phase 4 merges (the dicts sit inside its staged delta) | Post-train |

## Priority 3 — Keyword intelligence

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P3-a | Remaining free-API keys (FREE-API-GUIDE order): Gemini → Google Ads chain (Cloud project + Ads account + Basic Access + OAuth) → YouTube Data API + **Search Console API activation** → Trends alpha application → Naver. Keys via the Secure Vault, never chat. Bing + Mangools are CONNECTED and verified | Owner | Each key activates its `kw-api-ingest.mjs` adapter; the Search Console API also unblocks §13.2's GSC slices | Month 2 |
| P3-b | GSC-driven keyword second wave (P8's deferred leg: expand from Search Console evidence) | Agent | Requires real indexation/impression data — impossible while indexed = 0 | Decision: Month 3 |

## Priority 4 — AI search readiness

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P4-a | Per-asset primary source rendered on asset pages (§8.4's page-level half; acceptance AI3's remainder) | Agent | Phase 5 merged (its `/api/sources` registry is the data source) | Week 2 |
| P4-b | MCP registry submission (`server.json` authored + valid in Phase 9) | Owner | GitHub-authenticated registry flow | Week 1 |
| P4-c | GEO Optimizer live re-run (acceptance follow-up; a run today would only re-print the pre-Phase-8 baselines 77/80) | Agent | Phase 8 deployed | Week 2 |
| P4-d | First AI-visibility panel reading on the extended 101-row grid (acceptance AI5's first evidence) | Cron | **Date-gated: Thu 2026-12-10**; weekly Mondays after; §16's Day-90 review confirms it ran | 2026-12-10 |
| P4-e | Hosted Schema Markup Validator + Rich Results runs (7 URLs recorded in Phase 6 §6.4; acceptance T8's remainder) | Agent | Phase 6 merged + a cadence deploy carrying the new schema types | Week 2 |
| P4-f | sameAs profile creation (Wikipedia/LinkedIn/Crunchbase do not exist) | Owner | Brand work; `sameAs` gains a profile only when it exists | Month 2–3 |
| P4-g | Developer-page MCP section + llms.txt MCP mention (files sit inside Phase 6/8 deltas) | Agent | After Phases 6+8 merge | Post-train |
| †§16 | MCP get_source / get_freshness deepening on Phase 5's `/api/sources` registry (Phase 9 carry — the extension path once the registry is on main) | Agent | Phase 5 merged | Post-train |

## Priority 5 — Authority & distribution

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P5-a | Weekly report build (brief.js 7-day extension; format specified in Phase 11) | Data lane | — | Month 2 |
| P5-b | Social account creation — YouTube first (handles: radarprice → radarpriceorg → getradarprice), then per Phase 11's launch order | Owner | Brand work; Phase 11 consumes each account as created | Month 2 |
| P5-c | UTM pass on the brief's outbound links (starts the Telegram/WhatsApp baseline clocks in MONITORING-RECORD §B) | Data lane | — | Month 2 |
| P5-d | 50-target outreach sends (programme prepared by class in Phase 10, no-paid-links guardrails) | Owner | External communications are the owner's sends | Month 2–3 |
| P5-e | Play listing pack v2 paste (both listings; all numbers corrected: 219→215 ×4, 164→157, 51→97, ~161→166, tax 176→198) + screenshot recapture on the post-#364 design | Owner | Pack is staged in Phase 12's delta | Week 1 |
| P5-f | Website → Play link: footer badge + Organization sameAs (no play.google.com link exists in server-rendered home HTML; /en/app/ = 404 — found in Phase 12) | Agent | Merge train (files sit inside Phase 6/8 deltas) | Post-train |
| P5-g | Android App Links (next-release recommendation; needs an AAB rebuild) | Owner | Release decision | Month 3 |
| P5-h | iOS launch decision (no iOS app exists; App Store limits recorded in Phase 12) | Owner | Decision only in this window | Day 90 review |
| P5-i | Wikidata Q142381375: delete the one wrong standalone statement (P10241 → Q35127) | Owner | — | Any morning |
| P5-j | Directory-blitz submissions (API/product directories; from Phase 10's target classes) | Owner | — | Month 2–3 |
| †§16 | Competitor proposals P2–P16 decision (Phase 10 §10.5: the research body is current — 8 dimensions × 8 competitors; P1 shipped as My Gold; P2–P16 await an owner decision, they are not a research gap) | Owner | — | Day 90 review |
| †§16 | Play preview video (none exists; optional owner asset) | Owner | Asset decision | Opportunistic |
| †§16 | **EU trader-status (DSA) declaration — declare as trader (advice on record)** | Owner | Play Console; **hard external deadline: before February 2027** | Month 3, first — not last |

## Priority 6 — Continuous optimization (the installed loop)

| ID | Item | Owner | Cadence / trigger |
|---|---|---|---|
| P6-a | Weekly search-performance pull + monthly review (Phase 13 system; MONITORING-RECORD §A) | Agent/Cron | Weekly; first monthly review early Jan 2027 |
| P6-b | AI panel weekly readings; first citation-stability figure at the second reading; first referral-visits line at the first monthly GA4 read | Cron/Agent | Weekly from 2026-12-10 |
| P6-c | Daily uptime sweep (8 surfaces; first run Tue 2026-12-08) | Cron | Daily 07:15 Riyadh |
| P6-d | Quarterly SEOnaut crawl | Agent | Quarterly (inside the window's final month) |
| P6-e | GA4 key-event marks (`alert_create`, `holding_add`) — optional console marks on Phase 13's shipped events | Owner | GA4 console |
| P6-f | CrUX / field CWV reads (owner PSI reads; lab TBT is never labelled INP) | Owner | Monthly review input |

## Cross-cutting — data licensing (P11)

| ID | Item | Owner | Gate / trigger | Slot |
|---|---|---|---|---|
| P-Data-1 | **Replacement roadmap R-0…R-6** (Phase 11 audit verdict: the audit is closed; the prescribed replacement is NOT in place — paid /v1 has been live since 2026-12-02 over restricted upstreams: Yahoo R1 incl. the permanent Postgres backfill, Trading Economics R1, five scrapes R2). R-0 = sight the keyed plan terms (metals.dev / Twelve Data / Alpha Vantage — no code) → R-1 gold/silver onto licensed legs → R-2 replace Yahoo spot legs → R-3 history policy → R-4 buy Trading Economics properly → R-5 defuse the dormant scrape map → R-6 crypto depth policy. Conditional note: if the R-decision changes the API offering, Phase 12's FOR DEVELOPERS listing paragraph gets its recorded re-check | Owner decision → Data lane | R-0 needs no code and gates the rest; **no live data flow changes before the owner's decision** | R-0: Weeks 3–4 |

## Cross-cutting — owner standing list (not phase work; collected for §16)

- **P10 human translation review** †§16 — commission native review of the top-20 pages in each main language, plus the two pending terminology decisions (hundredweight/bushel native terms; a Chichewa calque). Owner procurement; acceptance K8's remainder.
- ADMIN_TOKEN vault registration (`radarprice-admin`, host goldenprice-backend.onrender.com, header X-Admin-Token) — gates the daily video pipeline (and the YouTube/TikTok formats that inherit it). A previous submission never registered; on registration the video cron gets wired.
- Cloudflare account MFA (also advised for Google / Render / GitHub).
- AdSense: Auto Ads OFF confirmation · Funding Choices CMP · create the 7 Display unit IDs after acceptance. Media.net codes after its approval. Monetag (In-Page Push only) only after the AdSense verdict.
- Decisions pending: add `ar` to langsFor(US)? · refund-on-revocation flip (the exclusion draft shipped in #290 — one word flips it) · optional FRED_API_KEY on Render.
- Nayf's verdict on video v2 (delivered 2026-12-04 at `~/workspace/gp-growth/video-sample-v2/`) — pending his review.
- Reject admin probe client rows 3/4/8 (claude-verify*@test.local).
- Support/monitoring upgrade: minute-level external uptime monitor (Phase 13 named it the owner upgrade over the daily cron).

---

**Count:** 60 remainder lines (46 carried from Phase 15's backlog
unchanged + 14 added by §16) + the merge train (13 PRs + 3 owner
pastes). **Explicitly out of scope** (not silently dropped): the
reserve PRs #181–#202 — superseded by the world project and being
closed on the owner/reviewer side per the owner's 2026-12-06
settlement; not Muse's to touch, and not plan work.
