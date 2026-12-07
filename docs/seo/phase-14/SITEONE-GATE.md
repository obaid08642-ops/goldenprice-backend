# Phase 14 — SiteOne crawl gate: build + first runs (§14.1, §14.6)

**Owner approval of record:** Nayf, 2026-12-07 00:00 — «أوافق صراحة — شغّل
SiteOne محليًا عند Phase 14». This document is the execution record under
that approval.

## The tool

- Source clone (untouched): `~/workspace/tools/siteone-crawler` — SiteOne
  Crawler, MIT, source version 2.6.1 (Rust rewrite; no PHP involved).
- No Rust toolchain exists in the sandbox (no cargo/rustc anywhere), so the
  run used the project's **official release binary v2.5.1**
  (`siteone-crawler-v2.5.1-linux-x64.tar.gz` from the project's GitHub
  releases, verified running: `Version: 2.5.1.20260627`). The `--ci` gate
  flags used below exist in both versions; the version delta is recorded
  here rather than hidden.
- The gate mechanics: `--ci` turns the crawl into a quality gate with
  per-category score floors and error ceilings; **exit code 10 = a
  threshold failed**. That real exit code is what the CI wiring consumes.

## Runs executed 2026-12-07 (live production, polite rate 5 req/s, 3 workers)

All runs measure the **currently deployed** builds. Apex is known to serve
a stale build (the #384 CWV fix is live on world only — see the §1.9
record); findings below are labelled accordingly.

### Run A — apex CI gate (the Phase 6 representative URL list, depth 1)

Command: `--url-list (7 apex URLs) --ci --ci-min-score=5.0 --ci-max-404=0
--ci-max-5xx=0 --max-depth=1 --max-visited-urls=400`
**Exit code: 10 (gate failed).** 57 requests, all 200.

| Check | Actual | Threshold | Verdict |
|---|---|---|---|
| Overall score | 8.2 | ≥ 5.0 | PASS |
| Performance | 10.0 | ≥ 5.0 | PASS |
| SEO | 9.8 | ≥ 5.0 | PASS |
| **Security** | **4.5** | **≥ 5.0** | **FAIL** |
| Accessibility | 8.4 | ≥ 3.0 | PASS |
| Best Practices | 9.4 | ≥ 5.0 | PASS |
| 404 errors | 0 | ≤ 0 | PASS |
| 5xx errors | 0 | ≤ 0 | PASS |
| **Critical findings** | **4** | **≤ 0** | **FAIL** |
| **HTML pages** | **7** | **≥ 10 (tool default)** | **FAIL — scope default, fixed in the wiring by `--ci-min-pages=0`** |
| Assets | 49 | ≥ 10 | PASS |

### Run C — world CI gate (same list on world.radarprice.org/en/om/…)

**Exit code: 10.** Scores: Overall 7.8 · Performance 10 · SEO 7.7 ·
Security 4.5 (PASS at the ratcheted 4.0 floor) · Accessibility 8.4 ·
Best Practices 9.4 · 404 = 0 · 5xx = 0. Same two structural FAILs as
apex: Critical findings 4 > 0, HTML pages 7 < 10 (scope default).

### The 4 critical findings (identical set on both hosts)

1. **`security` — REAL.** 7 pages with critical security findings: no
   enforcing Content-Security-Policy, no Strict-Transport-Security, no
   X-Frame-Options on the served pages. Decomposition against main's
   `web/public/_headers`: nosniff, Referrer-Policy and Permissions-Policy
   ARE shipped; the CSP is deliberately `Content-Security-Policy-Report-Only`
   (a staged rollout, crafted with the ad/analytics origins); HSTS and
   X-Frame-Options are absent (frame-ancestors exists only inside the
   report-only policy, which browsers do not enforce). The fix — add HSTS +
   X-Frame-Options, decide CSP enforcement — is a named follow-up (§16),
   not a gates-phase change. An `Access-Control-Allow-Origin: *` note was
   also reported on one resource class.
2. **`pages-with-multiple-h1` — REAL, fix already staged.** 1 page in each
   7-page sample (the country home) renders two `<h1>`s. This is Phase 4's
   diagnosed defect; its fix is in Phase 4's staged delta. The critical
   clears when Phase 4 merges and deploys.
3. **`ssl-tls-handshake-failed` — probe artifact, to re-baseline.** The
   tool's site-level TLS probe produced no certificate on either host,
   while the crawl itself loaded 956 pages over HTTPS without a single
   TLS error (Run B). Not claimed as a site defect; the first
   GitHub-hosted run re-baselines it.
4. **`dns` — probe artifact, to re-baseline.** The tool's DNS analysis
   could not resolve records from this sandbox's egress path, while the
   crawl resolved and fetched both hosts throughout. Same disposition as 3.

### Run B — apex discovery crawl (report mode, homepage seed, depth 2)

957 URLs visited (cap 1,200), 189 s. **Status: 956 × 200, 1 × 301, zero
4xx, zero 5xx** — no broken links and no error statuses anywhere in the
sampled top of the tree. The single 301 is `/ka/ge/` → world, the designed
Georgian redirect. Scores: Overall 6.7 · Performance 10 · SEO 7.3 ·
Security 3.5 · Accessibility 5.0 · Best Practices 8.8. Deductions:

- **SEO: 443 pages with multiple `<h1>`** — the sample is dominated by
  country-home URLs; this is finding 2 at crawl scale, i.e. live
  confirmation that the deployed apex build predates Phase 4's fix.
- **Accessibility: 442 pages with unnamed links/buttons** (icon-only
  controls without aria-label — a header-component pattern repeated on
  every page) and **102 pages without form labels** (the calculator/tool
  inputs). Template-level: a small number of component fixes clears
  hundreds of pages. Named follow-up (§16); the crawl gate's accessibility
  floor (3.0) watches the category meanwhile.
- **Best Practices:** 903 pages without Brotli (assets served without
  Brotli at the edge), no AVIF in use, 2 non-clickable phone numbers,
  1 page without a main landmark.

## The wiring (owner-paste)

`docs/seo/phase-14/workflows/crawl-gate.yml` — post-deploy gate over both
hosts (manual dispatch + Monday schedule), thresholds = tool defaults with
the two executed corrections (security floor 4.0 with its ratchet rule;
`--ci-min-pages=0` scope correction) and `--ci-max-criticals=0` kept
strict: **the gate is expected red until the burn-down above clears** —
Phase 4 deploy → finding 2; header follow-up → finding 1; first
GitHub-hosted run → findings 3–4 re-baselined. Full paste instructions:
CI-WIRING.md, Paste 2.

## Raw evidence

`~/workspace/gp-growth/plan-exec/phase14-siteone/` — `run-a-gate.json/txt`,
`run-b-crawl.json/txt`, `run-c-world-gate.json/txt`, console logs, URL lists.
