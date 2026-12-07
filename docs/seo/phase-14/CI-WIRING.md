# Phase 14 — CI wiring: owner-paste pack (§14.1, §14.6 + Phase 6 carries)

The GitHub connector cannot write `.github/workflows/` files (403), so —
exactly as with `rebuild.yml` — the workflow changes below are **paste-ready
files the owner applies through the GitHub web UI**. Everything else in
Phase 14 (the two new dist checkers and their `package.json` wiring) ships
in the Phase 14 PR itself and needs no paste.

Three pastes, in this order. Each is a whole-file paste onto the branch the
owner uses for workflow edits, then merged like any other change.

---

## Paste 1 — `validate.yml` (replaces `.github/workflows/validate.yml`)

**File:** `docs/seo/phase-14/workflows/validate.yml` (in this PR).
**Route:** github.com/obaid08642-ops/goldenprice-backend →
`.github/workflows/validate.yml` → edit → replace the whole content with
the file from this PR → commit.

What changes vs the current file (everything else is byte-identical):

1. **New step "Full check chain (seo, wiring, keywords)"** — `npm run check`.
   Today CI runs only 5 of the 10 checkers (i18n, retail, costs, datasets,
   icons). The plan's §14.1/§14.2/§14.5 gates that exist but do **not** run
   in CI — check-seo, check-wiring, check-kw2 — start gating PRs with this
   one step.
2. **New step "Backend tests"** — `node --test tests/` (§14.3). Today no
   backend test runs in CI at all. It covers `tests/mygold-math.test.mjs`
   now, and Phase 5's `data-quality` tests + Phase 9's `mcp-tools` tests
   automatically once those PRs merge.
3. **Build step: `npx astro build` → `npm run build`.** The bare astro
   invocation silently bypassed every post-build gate: check-card-domain
   and world-redirects never ran in CI, and neither will check-schema
   (Phase 6), check-pages or check-links (Phase 14). The npm chain is the
   gate chain. Safe for CI: `indexnow-ping` arms only when `CF_PAGES=1` or
   `INDEXNOW_PING=1`, so PR builds skip it (its own header comment says
   "Local and CI validate builds skip it").

This paste also discharges **Phase 6 carry #4** (the `validate.yml`
check-schema step): with `npm run build` in CI, check-schema runs as part
of the build — a separate step would only duplicate it.

## Paste 2 — `crawl-gate.yml` (new file `.github/workflows/crawl-gate.yml`)

**File:** `docs/seo/phase-14/workflows/crawl-gate.yml` (in this PR).
**Route:** GitHub web UI → Add file → Create new file →
`.github/workflows/crawl-gate.yml` → paste → commit.

The §14.6 release gate's deployment half: a post-deploy SiteOne crawl gate
over both live hosts (representative URL lists, depth 1), on manual dispatch
+ a Monday schedule. Thresholds are the tool defaults except
`--ci-min-security=4.0`, with the ratchet rule written into the file (raise
to 5.0 in the same PR that ships the header follow-up — HSTS,
X-Frame-Options, CSP enforcement decision; see SITEONE-GATE.md). SiteOne
exits **10** on a failed threshold, which fails the job.

## Paste 3 — `geo-gate.yml` (new file `.github/workflows/geo-gate.yml`)

**File:** `docs/seo/phase-14/workflows/geo-gate.yml` (in this PR).
**Route:** same as Paste 2.

The Annex-1 GEO Optimizer pre-merge gate, using the tool's own published
action (`Auriti-Labs/geo-optimizer-skill@v4.31.2` — tag verified to exist
2026-12-07). It audits the two live reference pages with floors 2 points
under their 2026-12-06 baselines (apex gold 77 → floor 75; world Oman
80 → floor 78). Honest scope note, also written in the file: the action
audits live URLs, so on a PR it is a **regression watch on the deployed
site**, not a test of the PR's build.

---

## What is NOT paste-dependent

- `check-pages.mjs` + `check-links.mjs` (this PR) join the `npm run build`
  chain via this PR's `package.json` hunk — they gate every production and
  cadence build the moment this PR merges, and gate PRs as soon as Paste 1
  lands.
- The 20,000-file cap already gates in `validate.yml` and stays.
- The batched deployment cadence (PR #368) is the release mechanism the
  crawl gate watches; §14.6's checklist mapping is in GATE-INVENTORY.md.
