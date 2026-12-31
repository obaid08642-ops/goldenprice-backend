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
