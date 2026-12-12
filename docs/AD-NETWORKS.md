# Ad networks — verification status and owner next steps

Owner rule (binding): **no pop-up, no pop-under, no interstitial/fullscreen,
no push, no social bar, no smartlink, no bundled auto-tag loaders**
(Adcash Autotag, HilltopAds MultiTag). Manual banner/native zones only,
plugged into the `web/src/lib/ads.ts` rotation (max 3 networks per page,
one network per slot, kill switch per network). Sexual/adult categories
blocked in every network; betting/dating acceptable to the owner.
`web/scripts/check-ads.mjs` fails the build if a banned loader or format
appears, or if the verification metas below disappear.

## Installed 2026-12-11 (this PR) — ownership verification only

From the owner's dashboard screenshots. These metas load **no ads**;
they only prove domain ownership. Present in both
`web/src/layouts/Base.astro` (every page) and `web/src/pages/index.astro`
(root page, which does not use Base):

- **Clickadu** — `<meta name="clckd" content="60e0622655c1b0e69437a8ccbceceb6e" />`
- **HilltopAds** (site 935893, Mainstream channel) —
  `<meta name="b865b8ec38dfb7d76043f18cbe11c772ce4e7660" content="b865b8ec38dfb7d76043f18cbe11c772ce4e7660" />`

### Owner: after this PR merges AND the deployment is live

Do **not** press verify before the metas are live on radarprice.org —
verification against a page without the tag fails.

1. **Clickadu** (pub.clickadu.com): open the radarprice.org site →
   Meta-tag verification tab → **Prove ownership**. Review takes up to
   24h (72h over weekends). Note: the dashboard shows **two**
   radarprice.org entries — delete the duplicate so zones/reports do not
   split. After approval, create **Banner zones only** (no Popunder, no
   In-Page Push, no SKIM) in the slot sizes the site already uses:
   300x250, 160x600, 160x300, 728x90, 468x60, 320x50. Send each zone's
   full code as text + ask support in writing to block adult/sexual
   categories on the site; send their reply.
2. **HilltopAds**: Manage Traffic Source → radarprice.org (935893) →
   **Verify Website** (meta-tag method). Manual review may take up to
   24h. After approval, create **Banner / Native zones only — never
   MultiTag** (it bundles pop formats). Same sizes as above. Confirm in
   writing with support that the site stays on the **Mainstream** channel
   with adult categories excluded; send their reply and each zone code
   as text.

Once zone codes arrive they enter the rotation by configuration only
(`hilltopads`/`clickadu` entries in `AD_NETWORKS`, currently
`enabled: false, configured: false, weight: 0`) — no template changes.

## Adcash — Display zones ACTIVE 2026-12-11; Autotag still refused

Owner created manual **Display** zones (screenshots 2026-12-11) and they
are wired into the rotation (`ADCASH_ZONES` in `web/src/lib/ads.ts`,
kill switch `ADCASH_ENABLED`, weight 25 beside Adsterra's 25, AdSense
primary at 100 when its unit ids land):

| Size | Zone ID | Slots |
|---|---|---|
| 300x250 | 12549694 | side, afterData, mid, listing |
| 728x90 | 12549702 | mid, listing (wide contexts) |
| 250x250 | 12549710 | mobile/narrow fallback (square, owner's pick over 320x50) |

No skyscraper/native zone yet, so rail/bottom stay Adsterra. The loader
loads `https://acscdn.com/script/aclib.js` once and calls
`aclib.runBanner({zoneId})` inside the slot div — the documented
structure. Owner still owes: delete/disable the Autotag zone in the
panel, written adult/sexual exclusion per zone, daily creative
monitoring at first, any `ads.txt` line exactly as given.

## Adcash — Autotag deliberately NOT installed (history)

The owner registered radarprice.org (Website ID 1678328) and the
dashboard offered an **Autotag** zone. Its own description says it
rotates **Pop, Interstitial, In-Page Push and Video Slider** — every one
of those is banned by the owner rule above, and pop-unders also conflict
with AdSense on the same site. The Autotag snippet (`aclib.runAutoTag`)
was therefore **not** pasted anywhere, and `check-ads.mjs` now fails the
build if `aclib`/`runAutoTag`/`acscdn.com` ever appears in a template.

### Owner: manual Adcash zones instead (step by step)

1. In the Adcash publisher panel, open the radarprice.org website and
   **delete or disable the Autotag zone** (do not press Complete on the
   Autotag install screen). Screenshot the zone list showing no Autotag.
2. Create zones manually, one per size, format **Display (Banner)**
   only — and Native if offered. Never Pop, Interstitial or Push.
   Sizes matching the site slots: **300x250, 160x600, 160x300, 728x90,
   468x60, 320x50**.
3. For each zone send: zone name, format, size, Zone ID and the **full
   code copied as text** (library script + run line, in panel order).
4. Ask Adcash support in writing to exclude adult/sexual categories on
   every zone; send their reply. Betting/dating may stay.
5. Confirm the account currency is **USD** (it cannot be changed after
   registration) and send any `ads.txt` line exactly as given — never
   invent one.

That is exactly what happened the same evening: the three Display
zones above entered the rotation by configuration only.

## Already live

Adsterra banner/native (see `docs/ADSTERRA.md`), Adcash Display zones
(above), AdSense slots awaiting
unit IDs. Registration-only so far: Infolinks, Revcontent, Coinzilla,
Media.net — each enters the rotation the same way when its codes arrive.

## Infolinks — installed 2026-12-12, site approval pending

Owner supplied the 1-Minute Integration code (pid in `lib/ads.ts`,
wsid 0). Installed via `infolinksHtml()` in Base.astro with code gates:
https script only (the dashboard snippet's `http://` was upgraded),
never in the Capacitor app shell, lazy after load, and only on
text-heavy pages (>= 6 paragraphs, >= 2500 chars of paragraph text).
It is not a slot network and never enters the slot rotation/page cap.

**Owner action in Infolinks -> Customize (format toggles live there,
not in code): turn ON InText and InArticle only; turn OFF InScreen
(full-screen interstitial), InFold (sticky bottom bar), InTop
(sticky top bar), InFrame and InTag.** Those formats are banned on
this site. Until the site is approved Infolinks serves nothing, so
set Customize now, before approval lands. Kill switch if anything
intrusive ever appears: `INFOLINKS_ENABLED=false` in `lib/ads.ts`.
