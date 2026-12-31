# Ads verify + candidate networks (Phase 11, 2026-12-31)

## Verified state (code + live read-only)
- Slot types defined: 29 (AD_SLOTS). AdSense unit ids filled: 0/29 — AdSense serves nothing until owner creates units.
- Networks registered: 14. Actually serving slots: Adsterra (6 banners + 1 native) + Adcash (3 zones) = 10 distinct fillable units; Hilltop VAST in-player only.
- Live gold page (apex, en/us + ar/eg): 12 slot divs, 10 distinct slot names, networks adsterra+adcash only. Live build predates Phase 3 sec/pair/tabRail slots (deploy lag) — markup ceiling in code is higher than live.
- ads.txt live: Google DIRECT only. app-ads.txt live: 404 (deploy lag; file exists in repo).
- Verification metas already live in code: Clickadu clckd, Bitmedia, Mondiad mnd-ver, Monetag (verification only, formats banned/off), RollerAds file. Their zones remain empty — owner panel placements needed (docs/ADS-OWNER-PLACEMENTS.md).
- Distribution: global matching, max 5 networks/page, density governor, fixed reserved only, no sticky/pop/push/covering. Fill ceiling is inventory-bound, not slot-bound: more distinct placements = more filled spaces.

## Candidate networks (fixed banner/native only)
| Network | Formats | Entry | Verdict |
|---|---|---|---|
| MGID | native widget | ~3k uniques/day, $100 payout | JOIN if traffic qualifies; native tile/bottom only, category blocklist required |
| Coinzilla | banner/native crypto-finance | review + KYC, €50 payout | JOIN — best topical fit (crypto/gold), banner zones |
| A-ADS | iframe banner, no JS | domain 3mo+, BTC daily | JOIN optional — trivial setup, low yield (~$35-55/mo avg publisher), fill tail slots |
| Media.net | contextual banner/native | invite/approval | APPLY — Yahoo/Bing contextual, English pages |
| Revcontent | native | approval | APPLY later — bottom native only |
| Ezoic | display/anchor/vignette | 250k MAU, removes other codes | REJECT — conflicts fixed-place rule + exclusivity |
| Taboola/Outbrain | native recs | scale | REJECT now — clickbait/trust risk, scale |
| Propeller/Monetag/RollerAds/pop networks | pop/push | — | REJECT forever (owner ban) |

Config gated in ads.ts CANDIDATE_NETWORKS: enabled=false, empty verification/widget/zone ids. Owner: apply, paste verification meta/file value + zone/widget ids, confirm adult exclusion in writing, then flip enabled in a PR with loader branch + CSP + ads.txt exact line.
