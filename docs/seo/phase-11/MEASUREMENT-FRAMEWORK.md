# Phase 11 — Social measurement framework (§11, measurement clause)

**Date:** 2026-12-07 · The plan's clause: *"Measure referral traffic,
engaged visits and returning users."* This document fixes the definitions
and the tagging convention so every channel — including the two already
live — is measured identically from the day the convention is applied. The
standing weekly series itself is operated by Phase 13 (analytics &
monitoring); this framework is the contract it reads.

## 1. Tagging convention (all off-site links)

Every link published on a social surface carries:

- `utm_source` — the platform: `telegram`, `whatsapp`, `youtube`, `tiktok`,
  `instagram`, `x`, `facebook`, `linkedin`, `reddit`.
- `utm_medium` — always `social` for this programme (the widget/embed
  programme uses `embed`, the API programme uses `api`, so the three
  distribution systems never contaminate each other).
- `utm_campaign` — the format: `daily-brief`, `weekly-report`,
  `short-video`, `explainer`, `comparison-thread`, `share-card`,
  `release-note`.

Share-card landings already resolve to the site with the card's own
attribution path; when a card is posted to a social channel, the posted
link additionally carries the UTM triple above.

## 2. The three measures (definitions, GA4 property G-VHDQWFSFRM)

1. **Referral traffic** — sessions whose session source/medium matches
   `<platform> / social` (or the platform's referral source for untagged
   in-app clicks), reported per platform per week, with landing page —
   the landing-page column is the strategy's feedback signal: it shows
   which source pages the distribution actually feeds.
2. **Engaged visits** — GA4 engaged sessions (≥10 s, or a conversion, or
   ≥2 pageviews) from those referrals, and the engagement rate per
   platform. A platform that sends volume without engagement is a cost,
   not a channel, and the strategy's cadence table is re-cut from this
   column at the Phase 13 reviews.
3. **Returning users** — the returning-user share of social-referred
   users, per platform, monthly. The brief channels (Telegram/WhatsApp)
   are expected to lead this measure — they are subscription surfaces —
   and discovery channels (Shorts/TikTok) are judged on measure 1→2
   first; the framework forbids judging every channel by one column.

## 3. Baselines and honesty rules

- **Baseline = the first four full weeks after tagging is applied** to a
  channel; before that, a channel's state is "untagged — no series", not
  zero. Telegram and WhatsApp are live but untagged today, so their
  baseline clock starts with the UTM pass (Phase 11 report, build item 2),
  not with their launch.
- No vanity metrics in the series: follower counts and impressions are
  context the operator may note, never the reported measure — the plan's
  three measures above are the whole report.
- The AI-visibility panel (Phase 13, first real reading 2026-12-10) is a
  separate instrument; social referral is never merged into it.

## 4. Review loop

- **Weekly** (with the Phase 13 monitoring pass): the three measures per
  platform, one line each, appended to the monitoring record.
- **Monthly:** cadence/format adjustments are proposed from the engaged-
  visits column only, and any channel whose engaged rate stays at the
  floor for two consecutive months is paused rather than fed — the
  anti-spam policy applied to ourselves.
- **Per launch:** each new account (§ strategy launch order) gets its
  baseline window opened in the record the week it launches, with the
  handle and launch date — the same record Phase 16 will audit against.
