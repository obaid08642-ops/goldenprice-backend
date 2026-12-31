# Phase 9 — External analyzer sweep (2026-12-31)

Domains: radarprice.org + world.radarprice.org. Only tools accessible without
signup/API key were run; blocked tools are listed honestly, not scored.

## Results that returned data

| Tool | radarprice.org | world.radarprice.org |
|---|---|---|
| SSL Labs (Qualys API, cached) | **A+** all 4 endpoints | scan in DNS stage, no grade yet (same Cloudflare edge/cert as apex) |
| W3C Nu validator (JSON) | 0 messages | 0 messages |
| Schema.org validator | 0 error groups | 0 error groups |
| Sucuri SiteCheck | "No malware" | "No malware" |
| YellowLab Tools | POST timed out | **global 84/100**; weak: DOMelementsCount 2,333 (44), unusedUnicodeRanges (38) |
| Bing `site:` | indexed, results returned | indexed, results returned |
| Google DNS-over-HTTPS | A/AAAA Cloudflare, MX Cloudflare, SPF `~all`, CAA present, DS/DNSSEC present, DMARC `p=none` | A/AAAA same edge; no MX/TXT/CAA/DS at subdomain (normal) |
| urlscan.io search | 0 prior scans | 0 prior scans |
| crt.sh | 502 from crt.sh | 0 certs returned (wildcard/edge cert) |
| Wayback CDX | connection closed | no captures returned |
| Safe Browsing transparency page | reachable (JS app, no verdict extractable without browser) | same |
| Hardenize | report shell only (JS) | report shell only (JS) |
| Local probe (curl) | home 200, 0.90s, 30KB; robots/sitemap/llms/ai/security.txt all 200 | home 200, 0.98s, 30KB; same files 200 |

## Blocked / not runnable without owner account, key, captcha or browser

PageSpeed Insights API **429 quota** (shared no-key quota; rerun with owner
key/console), GTmetrix (login), Pingdom (JS form), WebPageTest (403/key),
SEOptimer (403), Neil Patel (JS app), Ahrefs free (login), Semrush free
(login), Moz free (403), SEOquake (captcha/extension), SmallSEOTools
(captcha), Sitechecker (404/captcha), WooRank (404/captcha), KeyCDN perf
(login), ImmuniWeb (closed/403), securityheaders.com (connection closed),
Mozilla Observatory API (404/502 on both v1/v2 endpoints), WebsiteCarbon
API (401 key), Common Crawl index (timeout), Brave search (429 captcha),
Yandex (captcha), DuckDuckGo html (202, 0 parsed), UpCity/Varvy
(connection closed), Google Rich Results + mobile-friendly + GSC/Bing
Webmaster (owner login + JS).

## Findings

1. **Apex deploy lag**: apex sitemap lastmod 2026-12-26 vs world
   2026-12-30 — apex build is older; redeploy apex (owner/CI), then
   resubmit sitemap in GSC.
2. **Asset page weight**: /en/eg/gold/ 214KB HTML, 2.9s cold, DOM 2,333
   elements (YellowLab). Icons already lazy/async with dimensions;
   further DOM/HTML trimming is a design-safe follow-up, not a bug.
3. **Email auth**: DMARC still `p=none`, SPF softfail `~all` — tighten
   after Resend DKIM verified (Phase 6 owner DNS steps).
4. Security headers strong (HSTS 2y, CSP enforced subset + report-only
   full, nosniff, frame/referrer/permissions, COOP/CORP). HSTS `preload`
   not added: preload-list submission is an owner decision.
5. llms.txt large (50KB apex / 65KB world) — acceptable, monitor.
6. No code defect found by external tools this sweep; W3C/schema/Sucuri/
   SSL all clean. Fixes from Phase 8 (canonical 301, breadcrumbs) stand.
