# Phase 8 indexing audit (2026-12-31, live both domains)

Domains: radarprice.org (49 langs) + world.radarprice.org (48 langs).
Sitemaps valid: apex 19,810 URLs / 4 children, world 7,673 / 4, host-clean,
robots.txt on both lists own sitemap, ~70 search/AI crawlers allowed,
llms.txt + ai.txt 200. Sampled canonicals self-referential, query variants
canonicalise clean, www/http/trailing-slash single-hop 301/308, cross-host
language routes 301 to owning host, internal-link sample 120/120 = 200,
JSON-LD present (4 blocks asset pages), security headers strong
(HSTS 2y, CSP enforced subset + report-only, nosniff, frame, referrer,
permissions). Asset HTML ~206-214KB (CWV watch; PageSpeed API quota-blocked
429 this run, securityheaders.com unreachable, SSL Labs API reachable,
W3C validator empty response — rerun PSI from owner account).

## GSC categories explained
- Redirect pages: EXPECTED — lang roots (/ar/ -> /ar/eg/), cross-host
  language ownership, www/http. Not errors; do not "fix" in GSC.
- Alternate page with proper canonical: EXPECTED — query/geo variants.
- Excluded by noindex: INTENTIONAL — non-primary lang/country pages,
  ka staged cluster (owner decision), 404 page, md twins. Audit found no
  accidental noindex in sitemap sample (all sampled sitemap URLs indexable).
- 404: uppercase paths 404'd and duplicate-slash served 200 duplicates —
  FIXED in middleware (single 301 to lowercase single-slash canonical).
  Breadcrumb structured data pointed at redirecting /{lang}/ roots — FIXED
  to site root. Remaining 404s are genuinely dead URLs; validate in GSC
  only after deploy, do not redirect dead URLs to home (soft-404 risk).
- Discovered/crawled not indexed + duplicate canonical chosen by Google:
  scale/quality signal, not a bug: 27,483 sitemap URLs, template families.
  Mitigations already shipped Phases 2/8 (unique facts, local terms, real
  harvested keywords, edge-fresh). Apex sitemap lastmod lagged world by
  4 days at audit (deploy cadence) — keep apex deploys current.
- lastmod honesty: oldest 2022-01-01 for genuinely stale assets; kept.

## Owner actions
GSC: submit both sitemaps (apex + world properties separately), validate
404 fix after deploy, check Page indexing counts per category monthly,
request indexing only for top money pages (quota), Bing Webmaster import
from GSC + IndexNow already live. Rerun PageSpeed with own quota.
