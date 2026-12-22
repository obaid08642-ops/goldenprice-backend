# Full review fix — Radar Price — 2026-12-22

Base: main after #752 (`3a31773`). Scope: confirmed-safe fixes only from the
five 2026-12-22 review reports (dict / installed / pages / ledger / kwdata).
No invented translation, no suspected-row deletion, native review stays 0/97,
publishable=false, displayable_today=0 until publish + live markers.

## Applied in this PR

1. **Dictionaries (4 cells, documented in-corpus wording):** gn
   `content.gold.uses[2]` + `content.palladium.uses[2]` truncated
   `ãi rehegua` → `tãi rehegua`; ta `ui.price` rate-word → price-word
   (as in `kw.price`/`ui.dv_price`); ko `ui.mg_karat` gem-carat → karat
   (as in `ui.karat`/`ui.calc_karat`). Everything else in the dict findings
   (sr Cyrillic legal paragraph, bn/ps karat spelling, 158 residual-English
   unit cells) is kept, documented, pending native review.
2. **Installed phrases: 97 deleted** (96 confirmed + 1 `investing` competitor
   row the new denylist would otherwise flag): base 24, `_phase3` 12,
   `_phase3b` 60, `_cond48` 1. Installed 4,270 → 4,173. The 68
   intent/block-mismatch rows (market cap 38, where-view-chart 23, FAQ
   heading 6, alert 1) were checked for reclassification first: there is no
   market-cap data surface in specs/AssetPage, FAQ-heading/alert anchors are
   not in the answerable anchor set, and the where-view-chart phrasing is
   itself the confirmed defect — so all 68 are deleted, none reclassified.
   Citations in `kw2/records/*.json` removed with their rows; manifest
   counters/equations updated in the same PR.
3. **Pages (safe constraints only):**
   - `{term}`: non-ar/en pages now use the dictionary `lg_making` term
     instead of injecting the Arabic/local gold-premium term (95 languages).
   - Disclosures: English-only bodies (11, `bodyAr` absent in all) no longer
     render on non-English pages.
   - FAQ `a2` (shops add making charges) restricted to precious metals.
   - `a1_fast` 30-second claim removed for stocks (delayed, per
     `about_stock`).
   - `about_commodity` weather driver sentence dropped for non-agri kinds
     without own content (industrial/energy/precious tail); languages whose
     template has no sentence punctuation (th) keep the text — documented
     remainder.
   - Question stems ko/th/bn removed (exchange-rate/rate stems used for
     every asset); es stem article `del` → `de`.
   - Duplicates bg `цена цена`, ru `мировой мировой`, az `XRP XRP Ledger`
     fixed by deleting the repeated word only; ceb `live price` ×3 →
     `live nga presyo` (ceb corpus words).
4. **kwdata (displayed-first slice): 49,309 confirmed rows deleted across
   611 keyword files** — every confirmed category except forecast-prediction
   and template-awkward (below): currency-mismatch, wrong-language,
   country-mismatch, competitor-brand, parallel-market, wrong-entity,
   share-for-index-crypto, unsatisfiable-intent, dated, hanging-tail,
   duplicate. Union rows; category counts overlap.
5. **Denylist gaps plugged** (`check-kw2` section 20, negative tests):
   bare `investing` (was `investing.com` only), `marketwatch`, retail/
   competitor brands (shoprite, walmart, lidl, aldi with maldives/maldivian
   literal-context exceptions, carrefour, costco, starbucks, home depot,
   lowe's, tesco, woolworths, vanguard, eurospin, edeka, flipkart, jumia,
   petron, mcdonald's/mcdonalds, cnbc, gold era, جولد إيرا, johnson
   matthey, njuškalo, matpriskollen, phú quý), ms `prediksi` +
   `perkiraan harga` (also indexed in `_f7f[ms]` for gold-exception parity
   with id), ne `काला बाजार`/`काला बाज़ार`, th `แม็คโคร`. Deliberately NOT
   denied: `antam` (legitimate local gold brand, installed id forms),
   `lulu`/`engie`/`hp core` (ambiguous substrings).

## Deferred — exact remainder and completion order

1. **kwdata forecast-prediction: 117,175 rows, 30 displayed** (the displayed
   30 are the ms `prediksi` leak, now denylist-blocked at render). Deletion
   is mechanical from the findings file; it touches ~856 files and belongs
   with the generator fix (`expand-keywords-v3` emits a forecast phrase per
   asset/combo) so regeneration cannot reintroduce it.
2. **kwdata template-awkward: 39,713 rows, 1,532 displayed** (bushel for
   non-bushel assets 17,292/1,476 displayed, points for stocks, hundredweight,
   index/FX in local currency, natural-gas liquid units). Root fix is the
   structured generator's unit table; delete + regenerate in one PR.
3. **Ledger (`kw2/records`, 220,963 phrases, not rendered):** confirmed
   deletable 19,716 pattern-occurrences (language mismatch 17,096 incl.
   15,072 English `1 CUR to CUR` templates labelled non-en — owner decision
   relabel/localise vs delete; competitor 468; dated 509; wrong entity 85;
   reversed direction 8; parallel market 1; template duplicates/self-pairs
   1,549) + 41 sample-verified wrong-entity rows. Zero displayed impact, so
   it follows the displayed slices; manifest ledger equations must move in
   the same PR.
4. **Pages remainder:** gp_note/mb_note label-splice in 51/48 languages
   (language-by-language documented rewrite), cookies[0] contradiction,
   troy qualifier, meta-description truncation, skip-link English,
   city-strings 64-language English fallback, specs venue English,
   admin-notices label/season, small-language native review.
5. **Owner decisions (unchanged in this PR, documented):** `verified local
   prices` / `198 countries actually charge` claims (97 languages),
   comparison-page superlatives, methodology operational claims
   (cross-checked/permanent history/never carry forward), 198-vs-215
   country count in en source.

## Verification

Local guards + build + CI `validate` on this branch; +0 dist files (deletions
and constraints inside existing pages/data only). Not merged by the author;
owner merges, then publish both domains once each and re-measure.
