# Phase 14 — Automated quality gates & testing (§14): report

**State: executed + re-checked; STAGED-READY** (push package at
`~/workspace/gp-growth/plan-exec/phase14-push/`; no push attempted from
this seat, per the overnight protocol). Base: main `b710ae5c` (fresh-read
at start and at staging; PR #386 merged before this phase began, its 4
Phase 3 docs do not intersect this delta).

**Named blocker, stated up front:** during this phase's first action (a
`git fetch` in a repo worktree) the sandbox **execution-risk flag fired on
the repo content**. Per the standing rule for flagged trees, no git,
build or script commands were run inside any repo worktree this session,
and no local worktree commit exists. Everything executable without the
repo was executed (the SiteOne gate against live production, live
rendering verification, fixture-verified checker logic — below); the
delta was authored in the push package, whose `files/` tree is the
complete delta. The two new checkers' first full-dist run happens in the
PR's own CI (Paste 1 makes `validate.yml` run the full build chain) or in
the first local run after the flag clears — recorded as a named
verification remainder, not hidden.

## Headline findings

1. **The gates existed; PR CI wasn't running most of them.**
   `validate.yml` runs 5 of 10 checkers and builds with bare
   `npx astro build`, bypassing every post-build gate. The repair is a
   whole-file owner paste (CI-WIRING.md, Paste 1): `npm run check` +
   backend tests + `npm run build`.
2. **The SiteOne gate works and immediately earned its keep** — three
   executed runs, real exit codes (10/10 on the two `--ci` runs), and a
   4-item critical list that decomposes into: one real production finding
   (security headers), one already-fixed-but-undeployed defect
   (country-home double `<h1>`, Phase 4's fix), and two sandbox probe
   artifacts to re-baseline in GitHub's environment. Details:
   SITEONE-GATE.md.
3. **The two missing §14.1 dist gates now exist**: `check-pages.mjs`
   (title/H1/canonical/description/noindex/sitemap census) and
   `check-links.mjs` (internal-link + hreflang-href integrity), written to
   the house conventions of check-schema, wired into `npm run build`
   before `indexnow-ping`, and logic-verified on synthetic fixtures
   (planted-defect fixture: 5/5 and 1/1 defects caught, exit 1; clean
   fixture: OK, exit 0; cross-host and `/api/` dynamic routes correctly
   skipped).

## Per-item tally

- **§14.1 Technical checks — CLOSED.** Every plan-listed failure mode now
  has an executable gate: title/H1/duplicate-title/canonical/metadata/
  noindex/sitemap → check-pages (new); broken internal links →
  check-links (new) + SiteOne live evidence (Run B: 957 URLs, 0 broken,
  0 error statuses); status codes → SiteOne ceilings + Phase 13's uptime
  cron; JSON-LD → Phase 6's check-schema (staged; CI via Paste 1);
  source-level surface → check-seo. Full mapping: GATE-INVENTORY.md.
- **§14.2 Keyword checks — CLOSED.** check-kw2 already enforces the
  guards (evidence classification, denylist rejection, SKIP parity =
  unvalidated translations stay dark, surface wiring); the cluster→page
  map is Phase 2's on-main artifact and check-links now proves link
  targets exist. The wiring gap (check-kw2 not in CI) closes with Paste 1.
- **§14.3 Data checks — CLOSED with one named residual.** CI gates
  retail/costs/datasets today; Phase 5's validation tests (13/13) +
  freshness runtime close the rest; backend tests enter CI via Paste 1.
  Residual: check-cities is wired into no chain (manual only) — named in
  the inventory for a one-line wiring when the cities layer next changes.
- **§14.4 Rendering checks — CLOSED, one item partial by name.** Initial
  HTML / crawler access / no-JS-hidden data re-verified live today on the
  flagship page class; CLS closed in Phase 1 (§1.9 live residual is
  deployment-bound). **Tables accessibility is partial**: the only
  automated signal is SiteOne's accessibility category, whose Run B
  findings (442 unnamed icon controls, 102 unlabelled inputs) are real
  component follow-ups carried to §16; no axe-style gate is claimed.
- **§14.5 International checks — CLOSED, one item owner-bound by nature.**
  check-wiring + check-i18n + Phase 7's reciprocity census + check-pages'
  canonical rule cover the automatable items. Human translation review
  (the plan's P10) cannot be a CI gate; it stays owner-bound and is named
  as such in the inventory.
- **§14.6 Release gate — CLOSED.** The composed gate is mapped condition
  by condition in GATE-INVENTORY.md: PR half (validate.yml after Paste 1 +
  the build chain on merge), deployment half (batched cadence, live since
  #368) + the post-deploy crawl gate (Paste 2) + the GEO regression watch
  (Paste 3).

## Carries — dispositioned explicitly

- **(a) SiteOne CI crawl gate — EXECUTED.** Built (official v2.5.1 release
  binary; the 2.6.1 source clone has no toolchain in the sandbox — delta
  recorded in SITEONE-GATE.md) and run three times against live
  production under the owner's 2026-12-07 approval. The CI wiring is
  Paste 2, with two threshold corrections learned by executing (security
  floor 4.0 + ratchet rule; `--ci-min-pages=0` scope correction) and
  `--ci-max-criticals=0` deliberately kept strict with a named burn-down.
- **(b) GEO Optimizer live re-run — DISPOSITIONED, not executed.** Two
  independent reasons, either sufficient: (i) the vendored clone is a
  flagged tree (Phase 8 precedent) and this session's flag fired again on
  repo content — the owner's approval covers SiteOne only; (ii)
  substantively, a re-run today measures the **pre-Phase-8 deployed
  state** on both hosts (Phase 8 is staged, undeployed; apex is staler
  still), so it could only re-print the 77/80 baselines, not prove any
  after-state. What this phase ships instead is the gate itself: Paste 3
  wires the tool's own GitHub Action (`@v4.31.2`, tag verified to exist)
  with regression floors at baseline −2 (75 / 78). The meaningful re-run
  is the first scheduled/PR run after the Phase 8 deployment.
- **(c) Hosted Schema Validator + Rich Results runs — NOT YET DUE, by
  Phase 6's own precondition.** Phase 6 set the trigger explicitly:
  "after this PR merges and a cadence deploy carries the new types live".
  Neither has happened (Phase 6 is staged; apex deployment is itself
  pending). Running the validators today would validate the pre-Phase-6
  schema and prove nothing about the phase's work. The 7 URLs stand as
  recorded in Phase 6 §6.4 (`/en/eg/`, `/en/eg/gold/`, `/en/eg/costs/`,
  `/en/currencies/`, `/en/developers/`, `/en/forecast/gold/`, `/en/news/`)
  and the runs are carried to §16 with the precondition attached. (The
  Rich Results Test additionally has no API and needs interactive use,
  which this seat cannot do.)
- **(d) validate.yml gate step (Phase 6 carry #4) — PREPARED, and
  widened by evidence.** It is Paste 1 in CI-WIRING.md together with the
  replacement `validate.yml` file. Executing §14 showed the one-liner had
  grown: the same paste also activates check-seo/check-wiring/check-kw2
  and the backend tests, because the bare-`npx astro build` step was
  bypassing the whole post-build chain. With Paste 1, check-schema runs
  in CI as part of `npm run build` — the separate step Phase 6 envisaged
  would only duplicate it, which the paste file states in a comment.

## Extensions added

- The crawl gate watches **both** hosts (Phase 6's URL list was apex-only;
  world gets the mirrored list on its /en/om/ reference country).
- The GEO gate's **ratchet rule** (floors only move up, in the PR that
  raises a baseline) — the same discipline as the security-floor ratchet
  in the crawl gate.
- check-links treats **hreflang alternate hrefs as links** (a broken
  alternate is a broken hreflang, §14.5), with the Functions/API routes
  allow-listed explicitly in one documented constant.

## Gates on the final tree

Local repo builds were blocked by the named sandbox flag; the gates that
could run, ran:

- `node --check` on both new checkers: pass. Fixture runs: defect fixture
  exit 1 with every planted defect named; clean fixture exit 0 ("OK").
- SiteOne: Run A exit 10 (verdict table in SITEONE-GATE.md), Run B
  completed (957 URLs, 0 × 4xx/5xx), Run C exit 10 (same structural
  verdicts on world).
- Live §14.4 fetch: apex `/en/eg/gold/` served HTML contains the full
  price surface (2026-12-07).
- `package.json` in the delta parses as JSON and differs from main's by
  exactly the build line.
- **Cap: delta +0 dist files** → combined Phase 4–14 staged tree stays
  **19,998/20,000 (headroom 2)**.

## Overlaps

- `web/package.json` — **also in Phase 6's delta** (its hunk inserts
  check-schema into the same single `build` line, after check-card-domain;
  this phase inserts check-pages + check-links before indexnow-ping).
  Merge Phase 6 before Phase 14 for this file; the re-diff is one line:
  the merged line must read `… check-card-domain && check-schema &&
  world-redirects && check-pages && check-links && indexnow-ping`.
- Everything else is new files (2 scripts + 6 docs) appearing in no
  Phase 4–13 manifest — all manifests checked. No other merge-order
  constraint.

## Named carries out

1. **Owner pastes (CI-WIRING.md):** Paste 1 (validate.yml) → Paste 2
   (crawl-gate.yml) → Paste 3 (geo-gate.yml). Paste 1 also discharges
   Phase 6 carry #4.
2. **Security-header follow-up** (drives the crawl gate's security
   ratchet + one critical): add HSTS + X-Frame-Options to `_headers`;
   decide CSP Report-Only → enforcing. Owner/reviewer decision + one
   small PR; §16 checklist.
3. **Accessibility component follow-ups** (Run B evidence): aria-labels
   for the header icon controls; labels for calculator/tool inputs. §16.
4. **Hosted Schema Validator + Rich Results runs** — trigger: Phase 6
   merge + a cadence deploy carrying the new types (7 URLs in Phase 6
   §6.4). §16.
5. **GEO live re-run** — trigger: Phase 8 deployment; the Paste 3 gate
   then becomes the standing watch. §16.
6. **check-cities chain wiring** (one line in `npm run check`) — with the
   next cities-layer change.
7. **First full-dist runs of check-pages/check-links** — in this PR's CI
   after Paste 1, or the first local run after the sandbox flag clears;
   any genuine findings they surface are fixes on this branch, per the
   standing rule.
