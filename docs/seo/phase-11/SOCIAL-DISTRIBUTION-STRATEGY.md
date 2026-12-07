# Phase 11 — Social discovery & distribution strategy (§11)

**Date:** 2026-12-07 · **Rule of the phase:** distribution is built only from
assets the platform already produces truthfully (the daily brief, the share
cards, the charts, the compare tool, the datasets). No format in this
strategy requires inventing content, and no channel is promised an audience
we cannot evidence. Account creation is owner brand work (§3); everything
that can be prepared before the accounts exist is prepared here.

## 1. Verified starting position (2026-12-07, live)

| Surface | State | Evidence |
|---|---|---|
| Telegram channel | **Live** — «رادار الأسعار \| Radar Price», daily briefs posting (combined Arabic+English, photo card, site buttons) | t.me/RadarPrice page read 2026-12-07; briefs confirmed 2026-12-05 and 2026-12-06; `telegram.js` + `brief.js` on main |
| Telegram bot | **Live** — @RadarPriceGoldBot (price queries for users) | Phase 0 audit §11 |
| WhatsApp Channel | **Live** — owner-created; no official posting API exists, so distribution is a manual copy of the Telegram brief | Live `sameAs` on radarprice.org (read 2026-12-07): `whatsapp.com/channel/0029VbEldZWGE56fMVIpWL1S` |
| Organization `sameAs` | Exactly three entries: Telegram, WhatsApp, Wikidata Q142381375 | Live homepage JSON-LD read 2026-12-07 |
| YouTube / X / LinkedIn / Facebook / Instagram / TikTok / Reddit | **Do not exist** | Same read: no other profile is linked anywhere on the live site; Phase 10 §10.4 recorded the same set |

The two live channels already prove the production line: `brief.js`
computes the brief **only from our stored series** (headline levels, biggest
movers, gold vs its one-year high — no invented editorial), and the Telegram
layer renders it as a photo card with a bilingual caption and site buttons.
Every format below is a re-cut of machinery at this standard.

## 2. Channel strategy (the plan's eight, in launch order)

Launch order follows audience fit and production cost, not platform fame.
Each channel lists: the audience job, the formats it takes (from §3), the
cadence, and its entry condition.

1. **Telegram (live — deepen).** The flagship channel and the template.
   Job: the daily habit. Cadence: the morning brief (Riyadh 08:00–12:00
   window, the durable-dedupe rule already in code) + the evening close
   post the channel description already promises. Extension prepared here:
   a **weekly report** post every Friday (the week's movers + gold's week
   range, computed by the same brief machinery over 7 days) — the first
   format the plan names that we do not yet ship; it is a `brief.js`
   extension, data-lane sized, not a new system.
2. **WhatsApp Channel (live — mirror).** Job: the Gulf/Egypt mainstream
   reach Telegram misses. Cadence: manual copy of the morning brief +
   weekly report, same day. No automation exists or is faked; the cost is
   minutes and is the owner's/operator's standing routine.
3. **YouTube (first new account).** Job: search + Shorts discovery — the
   only platform whose content compounds in search, which is this plan's
   home ground. Formats: Shorts (30–60 s market explainers and the daily
   "gold today in your country" cut) + one weekly long-form market
   explainer. Production route: the video lane already built for the
   Telegram channel (`sendChannelVideo` exists in `telegram.js`); the
   daily video pipeline's one missing piece is the ADMIN_TOKEN vault
   registration (owner item, already on the morning list) — YouTube
   inherits the same pipeline, it does not need a second one.
4. **TikTok + Instagram Reels (one production, two outlets).** Job: the
   short-video discovery surface in our core markets (EG/SA/Gulf).
   Formats: the same Shorts cuts as YouTube, captioned per market
   (Arabic-first for EG/SA, English for global), plus the share-card
   stills as carousel posts (Instagram) — the cards already render in the
   page's own language across all 97 languages (PR #375's fix), which is
   a catalogue no competitor in this niche matches. Cadence: 3–5 shorts a
   week from the brief's own movers; never a daily quota that forces
   filler.
5. **X.** Job: the market-hours conversation and the journalist/developer
   audience the API product sells to. Formats: the morning brief as a
   chart-image post (the brief card is already a designed PNG), one
   data-visualisation thread a week (a comparison the compare tool
   computes — e.g. gold in 10 currencies), and release notes for the API/
   widget. Cadence: brief daily, thread weekly.
6. **Facebook.** Job: the Egyptian/Gulf mainstream audience and the Page
   as a support/discovery surface. Formats: the brief + the weekly
   report, cross-posted from the Instagram production. One Page, no
   groups strategy at this scale.
7. **LinkedIn.** Job: the API/developer product's credibility surface, not
   a price audience. Formats: the weekly report reframed as a data post,
   methodology/dataset releases (the Pink Sheet/FRED-class open data
   work), and hiring-free company updates at most twice a month. Lowest
   cadence by design — a thin, accurate presence beats a noisy one.
8. **Reddit & communities (last, and by hand).** Job: genuine presence in
   r/Gold, r/Silverbugs, r/Commodities and country finance communities.
   Rule (the plan's own, adopted verbatim as policy): **no spam, no
   automated posting, no repetitive low-value posts.** Participation is a
   named human answering questions with our data and linking a source page
   only when it is the answer. This channel starts only when a person owns
   it; it is never delegated to a bot or a schedule.
9. **Regional platforms.** Telegram + WhatsApp already are the regional
   answer for the Arab markets. No additional regional platform is adopted
   speculatively; if the Phase 13 measurement shows a referral source
   emerging organically, it is evaluated then, with evidence.

## 3. Format matrix (the plan's seven formats → our production assets)

| Plan format | Our asset (exists today unless marked) | Channels |
|---|---|---|
| Daily market summaries | The daily brief (`brief.js` → Telegram photo card, AR+EN) | Telegram, WhatsApp, X, Facebook |
| Price charts | The brief card PNG; per-asset chart pages; share cards in 97 languages | All |
| Global comparisons | The compare tool (`/{lang}/{cc}/compare/`, live in all languages) + its hub pair section (Phase 10) | X threads, YouTube explainers, Reddit answers |
| Short educational videos | The video lane (Telegram channel videos; daily pipeline pending ADMIN_TOKEN registration) | YouTube Shorts, TikTok, Reels |
| Market explainers | Methodology pages (97 languages, Phase 4) + the weekly explainer | YouTube, LinkedIn |
| Data visualizations | Dataset pages + the `/api/sources` registry (Phase 5, post-merge); My Gold | X, LinkedIn, YouTube |
| Weekly reports | **New:** the Friday weekly brief (extension of `brief.js`, §2.1) | Telegram, WhatsApp, LinkedIn, Facebook |

## 4. Linking rules (every post, every channel)

- Every post links the **relevant source page**, not the homepage: the
  asset page for a price post, the compare page for a comparison, the
  methodology page for an explainer. Deep links are the strategy — the
  site's per-language, per-country pages are the catalogue being
  distributed.
- All off-site links carry the UTM convention in
  `MEASUREMENT-FRAMEWORK.md` (`utm_source=<platform>`, `utm_medium=social`,
  `utm_campaign=<format>`); Telegram/WhatsApp posts use the same convention
  on their buttons/links so the two live channels are measured from the
  same day the framework lands, not from account creation.
- Prices in posts are always the brief's own computed values with their
  as-of time; a post never carries a price the site does not show.

## 5. Anti-spam & quality policy (the plan's constraint, operationalised)

- No automated posting to any community platform; no cross-posting bot
  beyond our own channels' mirror (WhatsApp copy of our own brief).
- No post exists to fill a cadence: if the brief has no real mover, the
  short-video channels skip the day. The cadence figures in §2 are
  ceilings, not quotas.
- One combined Arabic+English message per brief (the owner's standing
  rule for Telegram) — channels are not doubled by language; per-market
  captioning applies to short video only.
- Corrections: a wrong price in a post is corrected in the same channel
  with the corrected value and the reason; the brief's data rules (stored
  series only) make this rare by construction.

## 6. What Phase 11 does not do

- **Create accounts.** Handles, verification and brand assets are the
  owner's (handle order on record: `radarprice` → `radarpriceorg` →
  `getradarprice`). The moment an account exists, it is added to the
  Organization `sameAs` — and only then (the honesty constraint every
  phase has kept: no `sameAs` for profiles that do not exist).
- **Run the channels.** Operation is a standing human/operator routine
  (brief posting is already automated only where a sanctioned API exists —
  Telegram). This phase delivers the strategy, the format machinery map,
  the linking/measurement standards, and the one build item (§7).
- **Buy reach.** Paid social is outside the owner's free/organic rule for
  this programme (paid ads already ruled uneconomic, 2026-12-03).

## 7. Build items this phase registers

1. **Weekly brief extension** (`brief.js` 7-day variant + Telegram weekly
   post + WhatsApp copy) — data-lane sized, the only code item; it is
   registered here with its spec (§2.1, §3) and owned by the data lane,
   because this phase's delta stays documentation-only under the file-cap
   discipline (docs add 0 dist files; see the Phase 11 report).
2. **UTM pass on the brief's outbound links/buttons** — lands with item 1
   or as a one-line follow-up when Phase 13 stands up the referral series;
   the convention itself is fixed now in `MEASUREMENT-FRAMEWORK.md`.
