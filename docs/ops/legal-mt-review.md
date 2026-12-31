# Machine-translated content — native/legal review flags (Phase 10)

Everything below is machine translation, shipped because stale/absent
text was worse, and flagged here so it is never mistaken for reviewed
copy. Numbers, emails, domains, storage keys and product names were
verified verbatim by script + `check-i18n` legal parity (the blanket
stale baseline for these paragraphs is removed; any future mismatch
fails the build).

## Legal retranslation — 95 languages × 3 paragraphs
- `legal.privacy[2]` (first-party counter, 180 days),
  `legal.privacy[4]` (retention + rights), `legal.cookies[0]`
  (storage inventory) retranslated from the Phase 6 en/ar rewrite into
  all 95 other languages (49-lang main set minus en/ar, plus the
  48-lang world set).
- **Needs:** native review for the top languages first (es/fr/de/pt/
  hi/ur/tr/id/it/nl/ru/ja/ko/zh), legal counsel review of retention/
  rights wording per jurisdiction. Small languages (bal, mad, min,
  ceb, hil, ilo, gn, qu, xh, zu…) are best-effort MT.
- Other legal paragraphs in the 95 languages still carry the older
  network list (e.g. Monetag named) — pre-existing, not touched here;
  full legal retranslation remains owed.

## Editorial top-8 — es/fr/de/pt/hi/tr
- `web/src/lib/editorial-top8.ts`: 2-paragraph editorial per AssetPage
  view (home, rates, calc, compare, markets, tail, alert),
  machine-translated from the en/ar editorial themes. en/ar keep the
  deep inline pieces. **Needs native review** before being called
  editorial quality; figures are page data, no provider named.

## ASO — it/nl/ru/ja/ko/zh (16 locales total)
- `docs/store/listings.json`: added 6 locales, machine-translated,
  within store character limits (test-enforced). **Needs native
  review** before submitting those locales; en/ar can ship first.

## Phase 13 content gaps (2026-12-31)
- **Legal network list — 95 languages × 2 paragraphs:** the stale list
  "Google AdSense, Adsterra, Adcash, HilltopAds, Monetag" in
  `legal.privacy[1]`/`legal.cookies[1]` of all 95 non-en/ar dicts now
  reads "Adsterra, Adcash, HilltopAds, Google AdSense", matching the
  en/ar authored wording (Monetag was cancelled 2026-12-24). Only the
  network list changed; surrounding MT prose still needs native/legal
  review, and the en/ar qualifiers ("where its units are configured",
  fixed placements, no pop-ups) are not yet in the 95 — full legal
  retranslation remains owed.
- **Editorial next 8 — ru/id/zh/ja/ko/vi/th/it:** same 7-view,
  2-paragraph packs as the top-8 module, machine-translated, FLAGGED
  for native review. Coverage now 16/97 languages (en/ar deep inline
  + 14 packs); 81/97 still have no editorial section.
- **ASO +8 locales — vi/th/ms/pl/uk/bn/fa/sw (24 total):**
  machine-translated, within store limits (test-enforced), FLAGGED
  for native review before submission. Keywords are generic category
  terms, not harvested search data — do not claim otherwise.
- **History page — 97/97 languages:** en/ar authored copy unchanged;
  other 95 compose labels from existing dictionary keys
  (hist_title/hist_date/history_note/p_1y/p_5y/search_btn, present in
  97/97 dicts). Dictionary-true but not native-authored prose;
  flagged for native review.

## Phase 15 translation review (2026-12-31, main 6ba15a1)

Programmatic audit of all legal + editorial MT: 95 non-en/ar dicts ×
(35 legal paragraphs + 341 content strings) = 35,720/35,720 cells, plus
14 editorial packs × 7 views × 3 strings = 294 strings. Guarded by
`tests/p15-translation-review.test.mjs` (ratchets; counts may only shrink).

### Passed clean
- Structure/key parity and `{placeholder}` parity: 35,720/35,720.
- Untranslated residue: 0 English 5-word n-grams shared with en, 0
  English-stopword-dense cells, 0 mojibake/HTML entities/double spaces/
  unbalanced brackets. Identical-to-en: 140/35,720 cells, all single
  loanwords (Staking 80, Biodiesel 28, Ethanol 14, Electronics/Diesel
  fuel/Ethanol fuel 4 each, Batteries 3, Cosmetics/Construction/
  Superalloys 1 each).
- Brand/tech invariants present wherever en has them: Radar Price
  380/380, Google Analytics/AdSense, Adsterra/Adcash/HilltopAds,
  localStorage/sessionStorage, support email, adssettings/aboutads,
  x-api-key, /v1/overview, PayPal/NOWPayments — 0 missing. Monetag
  0/95 dicts.
- Numbers: 113/35,720 cells differ from en digit-for-digit, all verified
  benign on inspection — added clarifications (24 hours for "around the
  clock", hundredweight ≈45 kg/100 lb), index name + constituent count
  (ku/tg/hu "CAC 40 40"), fa spelled-out numbers (چهل = 40), ja 1トン,
  ko 제3자, hi 2.1 करोड़ = 21 million, zh 千 = 1,000.
- Terminology: asset name (or its first word) appears in its own
  `content.<asset>.about` in 5,436/5,795 cells (93.8%); misses cluster
  on naming variants (rice 30, steel-hrc/lumber 28, brent/wti 21/19).
  Cross-language copy-paste: only hr/sr (57 identical cells >20 chars;
  sr dict is Latin-script Serbian) and id/ms (25) — related languages,
  wording valid in both. zh vs zh-tw share only 10 short strings.
- Editorial packs 14/14: placeholders within the allowed set, 215/97
  coverage figures, 875 karat figure, Radar Price attribution 7/7
  pieces per language. zh/ja/ko packs are shorter by script, not by
  omission (1,459–2,300 chars vs es 5,377).

### Fixed programmatically (safe, no new MT prose invented)
- **Prefix-attached addresses (20 tokens, xh/zu/he):** locative prefixes
  were glued to emails/domains (`ku-support@radarprice.org`,
  `ku-radarprice.org`, `ל-support@…`), corrupting copy/autolink. Now
  separated (`ku: support@radarprice.org`) so the address is verbatim.
  `check-i18n` legal baseline shrank 24 → 3 cells (fi methodology[4],
  ko 제3자 ×2); its date comparison now drops the month component in
  every form (en/ISO/CJK/vi) instead of baselining numeric-month langs.
- **Untranslated "December" (48 cells, 24 langs × privacy[1]+terms[0]):**
  as/bal/ckb/gn/gu/ha/ht/hy/ig/jv/ka/kk/kn/ky/lo/mg/mn/mr/or/pa/qu/rw/
  sd/so now carry ISO dates (2026-12-31 / 2026-12-11), unambiguous in
  every locale. Interim: native month names preferred when these
  paragraphs are retranslated (below).
- **Brent driver mistranslation (7 cells):** ceb/hil/ilo/mad/min/su/tt
  `content.brent-oil.drivers[1]` ("Global demand, especially from China
  and India") was a copy of their "global economic growth" string.
  Recomposed from each dict's own demand/China terminology (copper
  drivers); still MT-flagged. 3 near-synonym collisions remain
  (ha/zu network development/upgrades, de EV-battery demand) — harmless.

### Still owed — stale legal paragraphs (the real finding)
4 of 35 legal paragraphs were never retranslated after the en/ar
rewrite; in all 95 MT languages they are materially shorter than en
(median length ratio) and miss current clauses:
- `legal.cookies[2]` median 0.22× en — one consent sentence; EEA/UK/CH
  scope, Google Funding Choices (missing 95/95), reject-as-easy,
  Global Privacy Control (190/190 cells with privacy[1]), withdraw
  route all absent.
- `legal.privacy[0]` median 0.42× — old generic inventory; web-push,
  app push tokens, Telegram chat ids (missing 95/95 here), payment
  provider reference, admin passkeys absent.
- `legal.privacy[1]` median 0.76× — fixed-placement/no-pop-up and
  EEA-consent/GPC qualifiers absent (network list itself is current).
- `legal.cookies[0]` median 0.83× — 4 newer storage keys absent 95/95
  each: rp_pending_deeplink, rp-pending-deeplink, rp_visits,
  rp_review-state.
That is 380/3,325 legal cells (11.4%) stale. The other 31 paragraphs
sit at median 0.95–1.29× en. Retranslating these 4 × 95 needs real MT/
native work — deliberately not faked here; the p15 test ratchets the
missing-token counts so they can only shrink.

### Sample quality (human read, not native certification)
- Major langs (es/fr/de/pt/hi/tr/id/it/ru/ja/ko/zh; privacy[2],
  terms[5], editorial home/calc): fluent, terminology consistent,
  minor calques only ("first-party counter", "daily rows"). B+ to A−.
- ur: fluent. bal: readable but Urdu-loanword-heavy, grammar shaky
  (C+). xh/zu: fluent; only defect was the glued addresses, now fixed.
- ti: content compressed (about strings ~0.55× median) with calqued
  terms; legal completeness fails via cookies[2] above, fluency aside.
- ceb/hil/ilo/mad/min/su/tt: drivers otherwise idiomatic; the brent
  copy-paste above was the one semantic error found in sampling.
Native/legal review remains owed for everything in this file; nothing
here upgrades MT to reviewed copy.
