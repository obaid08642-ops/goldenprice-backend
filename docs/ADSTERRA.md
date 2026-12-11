# Adsterra — stored tags, DISABLED

Owner registered 2026-12-11 (publisher id in `web/src/lib/ads.ts`).
Tags are stored in site config with `ADSTERRA_ENABLED = false` and are
**not wired into any template**: no Adsterra script loads anywhere.

## Why disabled
AdSense plan: install only after the AdSense reapplication
(3–4 weeks of growth + editorial layer complete). Registering now is fine;
rendering third-party performance-network ads before reapplication risks
reinforcing the "low value content" judgement.

## Formats verified (2026-12-11)
Supplied tags are iframe **banners only** — 160x300, 160x600, 300x250,
320x50, 468x60, 728x90 — plus one **native banner**. No Popunder,
Social Bar, Smartlink or Push tags were supplied or stored. None may be
added: owner ban on pop formats, and Google prohibits AdSense on sites
that launch pop-unders.

## Before enabling (owner-approved step)
1. In the Adsterra dashboard, confirm adult/sexual categories are blocked
   for radarprice.org (get it in writing from support if the toggle is
   not self-serve); betting/dating are owner-acceptable.
2. Re-verify the current tag-serving host — supplied snippets use
   `https://bauval.org`; Adsterra rotates domains. Update
   `ADSTERRA_TAG_HOST` if it changed.
3. CSP (`web/public/_headers`, currently report-only): add the tag host
   to `script-src` and `frame-src`. `img-src`/`connect-src` already
   allow `https:`.
4. Wire `adsterraBannerHtml` / `adsterraNativeHtml` into chosen slots
   only (density budget in ads.ts applies across networks), flip
   `ADSTERRA_ENABLED`, deploy, and monitor creatives daily at first.
