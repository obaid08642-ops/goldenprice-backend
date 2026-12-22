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
3. **Ledger (`kw2/records`, 220,963 phrases, not rendered):** DONE — see
   "Ledger completion" below. Confirmed deletable 19,716 pattern-occurrences
   (language mismatch 17,096 incl. 15,072 English `1 CUR to CUR` templates
   labelled non-en; competitor 468; dated 509; wrong entity 85; reversed
   direction 8; parallel market 1; template duplicates/self-pairs 1,549)
   + 41 sample-verified rows, deleted in the ledger-close slice.
4. **Pages remainder:** gp_note/mb_note label-splice in 51/48 languages
   (language-by-language documented rewrite), cookies[0] contradiction,
   troy qualifier, meta-description truncation, skip-link English,
   city-strings 64-language English fallback, specs venue English,
   admin-notices label/season, small-language native review.
5. **Claims (Deferred 5 — claims lane, 2026-12-22, on main after #754):**
   proven-false items corrected below; the rest is an explicit owner
   decision, unchanged. See "Claims lane" for claim-by-claim verdicts.

## Claims lane (2026-12-22)

Rule applied: correct only what the corpus/code itself proves false, with
in-corpus wording, in every affected language where that needs no invented
translation; document the remainder as an owner decision without changing
the claim. No external price provider is named anywhere in this section.

### Corrected (proven false in-corpus)

1. **198 → 201 local-retail countries (97 languages, digit-only).**
   `legal.about[3]` and `legal.methodology[4]` in all 97 dicts
   (194 strings), `comparisons.ts` en/ar (6 strings) and the en/ar about
   editorial in `[legal].astro` (2 strings). Evidence: the retail dataset
   is `web/src/data/retail/[A-Z][A-Z].json` = **201** files (plus the
   `_sources` directory); `check-copy-truth` itself defined the old 198 as
   that file count (measured 2026-12-10), so 198 was stale, and
   `llms.txt.ts` already emits the derived `RETAIL_COUNTRY_COUNT` (201).
   `check-copy-truth` updated in the same change: 201 measured, 198 added
   to the stale-retail patterns, and both paragraphs must carry 201 in
   every dict. **198-vs-215 resolved:** 215 is catalogue coverage
   (`COUNTRIES` in `countries.ts` = 215 unique codes, unchanged and
   correct); 201 is the retail dataset; 215 − 201 = 14 catalogue
   countries have no retail file (BI, ER, GL, GW, LC, MH, NR, SS, TD, TG,
   TM, VA, VE, VG). The two numbers measure different things.
2. **Comparison superlatives (en/ar, `comparisons.ts`).** "Deepest gold
   price archive on the web" / «أعمق أرشيف… على الإنترنت» and "one of the
   most visited gold sites in the world" / «من أكثر مواقع الذهب زيارة في
   العالم» removed. Evidence: the file's own header standard is "No
   superlatives", and the replacement wording is already documented on
   the same page (archive "up to 43 years" / «حتى 43 عامًا», "Operating
   since 2002" / «يعمل منذ 2002»).
3. **Cross-checked scope (en/ar only).** `legal.methodology[1]` blanket
   "Industrial metal prices are cross-checked against more than one
   public source" → "Some industrial metal prices are cross-checked…"
   (ar: «تُقارَن بعض أسعار المعادن الصناعية…»). Evidence in code: the
   cross-check with a >12% rejection exists only for part of the
   industrial set; five scraped metals are explicitly documented in
   `server.js` as having no cross-check, other industrial series are
   single-feed or monthly/manual, and even a cross-checked symbol is
   shown from one leg when the other leg is missing (`sources.js`
   `mergeIndustrial`). The remaining **95 languages still carry the
   blanket wording** — scoping it there needs native review (0/97), so
   it is documented here, not machine-rewritten.

### Owner decision — unchanged, with in-corpus evidence

1. **`verified local prices` (`legal.about[0]`, `ui.list_desc`, 97
   languages) and "what dealers… in 201 countries actually charge"
   (`about[3]`, `methodology[4]`, now 201).** Every retail file carries
   `sources` (609 total, ≥1 each) and `verifiedAt`
   (2026-11-24…2026-12-15), but completeness does not match the blanket
   wording: confidence is low in 196/201 files (medium 5, high 0),
   tier 2 in 190/201; gold making charge exists in 7/201, silver making
   in 0/201, gold import duty in 45/201, silver import duty in 10/201,
   gold bar premiums in 98/201; 9 files (CU, ET, GU, MM, MO, NG, SB, SD,
   TV) carry no tax/duty/making/bar figure at all, and only 5/201 carry
   gold VAT + making + bar premium together. Bar/used tables render
   only for medium-confidence countries (5). Owner chooses: keep the
   qualifier, scope it (e.g. "where researched", wording already in
   `methodology[4]`), or raise dataset completeness/confidence first.
   `ui.a1_local` ("verified local price from official local pricing
   data") is narrower: it renders only for administered gasoline where
   a dated local fuel row exists (`AssetPage.astro`), so it is not the
   blanket claim; "official" per fuel row remains the owner's call.
2. **Median-estimate sentence (`methodology[4]`, 97 languages).** The
   code path exists (`retail.ts` `GOLD_ESTIMATE_BASIS`, disclosed
   `est_median_*` footnotes, estimate never labelled researched), but
   today both medians are null: only 5 medium-confidence countries,
   carrying 2 making values and 3 used-discount values against the
   ≥5-value floor in `medianOf`. So no median estimate is currently
   shown for the remaining countries. Owner chooses: keep as the
   described method, or reword to conditional until the basis exists.
3. **`ui.dv_faq5_a` (97 languages):** "each with its official source and
   verification date" and "Most of these countries are not sold by any
   other API". Sources/dates exist per file (above), but "official" and
   per-field completeness do not hold for every field/country (counts
   above), and the market claim has no in-corpus evidence. Owner
   decision; same class: comparisons "dataset nobody else sells" /
   «لا يبيعها غيره» (en/ar), "shop and dealer gold prices collected from
   official sources" (`R_EN.local`/`R_AR.local` and radarPros variants),
   and the Cairo gold-pound example ("local retail price as collected
   from Egyptian official sources"): in-corpus, the EG coin row is
   weight × price (`coins.ts`, `render.ts`) and the EG board figure is
   a dated association gram price excluding making charge
   (`gold-premium/EG.json`, 2026-12-10) — neither is a collected coin
   retail price. Owner chooses rewording vs evidence; not rewritten here.
4. **Permanent history (`methodology[2]`, 97 languages).** Substantially
   supported for daily history: `db.js` keeps daily OHLC "forever" with
   no daily-row pruning; raw ticks are pruned after 30 days
   (`pruneTicks`) and the in-memory cache history keeps 30 days. The
   claim is ambiguous only if read as raw-tick permanence. Owner
   chooses: keep, or scope to daily history in a native-review pass.
5. **Never carry forward (`methodology[5]`, 97 languages).** The last
   validated price does stay in place when a value is rejected or a feed
   stops (`methodology[1]` says so; cache persists in `server.js`), and
   the gateway may serve a stale snapshot for up to 15 minutes. The
   claim's own qualifier is "and present it as current": stale entries
   are classified delayed/stale (`data-quality.js`, 3-day window,
   45 days monthly) and pages show dates/ages. "If we cannot source a
   price, we show it as unavailable" holds for never-sourced symbols,
   not for a previously sourced symbol whose feed died. Owner chooses:
   keep with the qualifier, or tighten the unavailable wording.
6. **Editorial sampling claim (en/ar methodology/about in
   `[legal].astro`, observed in this lane, not in pages-REPORT):**
   "sample several licensed sellers… more than once and hours apart…
   median premium for each bar size" and the matching median-premium
   sentence. Retail notes/sources are heterogeneous and 196/201 files
   are low-confidence, so the corpus does not prove this procedure for
   every researched country. Owner decision, unchanged.

## Ledger completion (Deferred 3, 2026-12-22)

Records phrases[] **220,963 → 201,411** (−19,552 union rows across 309 of
315 record files; zero displayed impact, records are not rendered).
Pattern-occurrences deleted **19,722** = findings 19,716 + 5 dated
`year<=2025` rows the audit undercounted (446 reconstructed vs 441, same
82 slugs/45 langs) + 1 fa coffee-mate wrong-entity row in the nestle record
(2 vs the sv-only 1 in findings); the competitor lexicon's final 5 were
reconstructed as boursorama 2 + pingo doce 3 to reach the findings total
468 / 75 slugs / 35 langs exactly. By category (occurrences, overlaps
counted per pattern): language mismatch 17,096 → 0, competitor 468 → 0
(5 DENIED-quarantined investing.com/boursorama rows kept), dated 514 → 0
live (6 denylist-quarantined year rows kept), wrong entity 86 → 0,
reversed direction 8 → 0, parallel market 1 → 0, template
duplicates/self-pairs 1,549 → 0. The 41 sample-verified rows are deleted
(38 beyond the pattern union; 3 already inside it).

**Currency-template decision — delete, not relabel/localise:** the 15,072
English `1 CUR to CUR` rows labelled non-en were deleted. An identical
en-labelled row already exists for every one (15,072/15,072 en twins), so
relabelling would create exact duplicates with zero new evidence and break
language-cell counts; localising them would require invented translation,
which is prohibited; and the records layer is not rendered, so no display
value is lost. Suspected rows are untouched: the `CUR CUR` code-pair
labelled non-en (15,072, language-neutral), year-2026 dated rows,
live=alive/fresh F2 templates, and currency/place markets-metadata.
Quarantined DENIED rows untouched (7,740). Manifest layer
`ledger_close_2026_12_22` carries the equation; the evidence-ledger
catalogue-inside count (64,183) is a separate layer and was not recounted
by this records-layer deletion. Guard: `check-kw2` section 21 (records
equation, confirmed-pattern absence, duplicate-extra absence, sample
absence, DENIED-kept count, 9 negative tests) — green locally.

## Verification

Local guards + build + CI `validate` on this branch; +0 dist files (deletions
and constraints inside existing pages/data only). Not merged by the author;
owner merges, then publish both domains once each and re-measure.

## Completion — Deferred 1+2 closed 2026-12-22 (kwdata + generator)

Executed on top of main after #754. Deletion source is exactly the
audit's `kwdata-findings.json` confirmed rows for the two categories;
no suspected or unconfirmed row was deleted, no translation invented,
native review stays 0/97.

1. **Deletion (findings rows present in the current tree):**
   - forecast-prediction: findings 117,175; 764 already deleted in #754
     (overlap with the displayed-first slice); **116,411 deleted now**
     (harvested 55,943 + structured 60,468).
   - template-awkward: findings 39,713; 57 already deleted in #754;
     **39,656 deleted now** (all structured: bushel-unit 17,292,
     stock-points 8,791, hundredweight-unit 7,239,
     index-forex-in-local-currency 3,740, natgas-liquid-unit 2,220,
     hi-bar-per-gram 374).
   - Union deleted now: **156,067 rows in 899 of 936 keyword files**;
     13 arrays emptied (structured/Layer-C fill covers every surface).
   - Rows: 1,447,953 → **1,291,886** (harvested 513,384 → 457,441;
     structured 934,569 → 834,445). File bytes 48,491,257 → 43,459,832
     (−5,031,425). Post-deletion re-scan: 0 findings rows remain.
   - Displayed (same structural simulation as the kwdata report:
     55,746 combo×asset cells, kwRot top-3 non-denied harvested then
     structured): before deletion 166,558 displayed slots, of which
     template-awkward 1,591 and forecast 0 (the ms `prediksi` leak was
     already denylist-blocked in #754); after deletion 166,545 slots,
     target displayed **0**, replacements fill all but 13 slots
     (cells with <3 harvested/structured phrases 252 → 263; the
     Popular composed block fills those in the real page).
2. **Generator root fix** (`web/scripts/expand-keywords-v3.mjs`):
   - No forecast phrase is composed for any asset, gold included
     (the gold forecast page is fed from the gold record via
     `gen-forecast-phrases.mjs`, never from here).
   - Per-asset unit table instead of per-kind units: catalog.js units
     are the base (bushel only wheat/corn/soybeans/oats; barrel only
     crude; gallon/per-litre only retail fuels; MMBtu/therm/MWh natural
     gas only; ton/kilo coal; point only indexes; share only stocks;
     lb/ton/kilo/mbf/sheet/m3 per industrial/agri asset) plus market
     hundredweight for wheat/live-cattle/feeder-cattle/lean-hogs/
     soybean-oil (catalog cwt rice/milk included). Local/exotic units
     (quintal/ardeb/saca/candy/bags/shortton/kgu/igallon/g10) emit no
     phrase. Unit words strip the dictionary parenthetical qualifier.
   - Local-currency tail only for converted kinds
     (precious/industrial/energy/agri/crypto) — never index/forex/stock.
   - Bar weights take the bare gram word, never `kw.per_gram`.
   - New `--dry-run` prints the composed layer without writing.
     Sample verification (no data written): en-eg/ar-eg/fr-fr/hi-in,
     157 assets each, 2,309/2,329/1,837/2,304 phrases, zero forecast,
     bushel, hundredweight, natgas-liquid or stock-points violations.
3. **Guard** (`check-kw2` section 21): scans all 936 keyword files
   (1,291,886 rows) with the full class definition (audit forecast
   lexicon + each dictionary's own `kw.forecast` word; dictionary unit
   words per language; gold forecast exempt), 22 injected-row negative
   tests through the same predicate, generator source pins, and a
   manifest equation pin (`kwdata_close_2026_12_22`). Injection proof:
   adding one confirmed forecast row to en-eg fails the guard
   (`forecast-prediction|en` exceeds baseline 0); restored byte-identical.
4. **Residual, explicitly not deleted:** rows matching the full class
   definition but outside the audit's lexicon/language/currency
   coverage remain, pinned in the guard as a per-rule/per-language
   ratchet baseline of **25,848 rows** (forecast 7,263 in 26 languages
   whose dictionary forecast word the audit lexicon missed, e.g.
   fil `prediksyon` 1,248, nl `verwachting` 889, it `previsioni` 728;
   template 18,585: index/forex local-currency 11,254 incl.
   native-currency phrases the audit did not flag, stock-points 3,512,
   bushel 2,200, natgas-liquid 881, hundredweight 738). Any growth past
   baseline fails CI. Deleting the residual is a separate owner
   decision because the audit did not confirm those rows (some are
   correct, e.g. an index in its native currency, sugar hundredweight);
   the generator fix already prevents new composition of either class
   in every language.
## Pages close-out — 2026-12-22 (Deferred 4)

Tree: `~/workspace/gp-close-pages-20261222` (copy of the #754 tree).
Rule applied throughout: documented in-corpus wording only, no invented
translation; where none exists, a deletion/safe constraint, or an explicit
documented keep. 104 files changed (97 dictionaries, AssetPage, Base,
render, city-strings, check-seo, check-copy-truth, this doc).

1. **gp_note label-splice (51 languages):** 48 languages changed
   (96 cells incl+excl) — 32 by deletion/lowercasing of the duplicated
   price word or label (e.g. es `del precio Precio global` → `del precio
   global`; de/es board label rebuilt from documented `lokalen Preise` /
   `precios locales`), 16 by deleting the broken comparison sentence and
   keeping the making-charge disclosure sentence (az el et fi hr ku lt lv
   mr pl sn sr tk uz xh zu). Kept as natural: hi/ja/ur (label + postposition
   is grammatical), plus en/ar/bal which were detection false positives.
2. **mb_note label-splice (48 languages) + GST:** 39 languages changed —
   30 deletion/lowercase fixes, 9 comparison-sentence deletions
   (az ca el fi lt lv tr xh zu). Kept natural: ar/en/hi/ja/km/my/ur/bal/lo/
   mr/ti. GST: mb_note renders only for the IN metal board, whose own
   quote says "without 3% GST" — GST is correct there in all languages;
   the only other metal board (PK) no longer shows mb_note at all.
   Same-family leak closed with it: gold-premium `wedge.why` (English,
   AE/EG/IN/SA) now renders only in en, or ar via `whyAr`.
3. **cookies[0] contradiction (97 languages, 97 cells):** replaced by the
   last sentence of the same dictionary's `legal.privacy[0]` ("Your
   language, country and theme choices are stored in your browser." and
   its existing translations) — documented wording, no "only" claim to
   contradict the ads/analytics paragraphs that follow.
4. **troy qualifier:** `ui.u_ounce` now carries the qualifier in 46 more
   languages, taken verbatim from the same dictionary's `mg_unit_oz`
   singular form (en `troy ounce`, ar `أونصة تروي`, hi `ट्रॉय औंस`, …;
   it from content `oncia troy`). Already qualified: de/es/fr/id/pt.
   Kept plain in 46 languages where the corpus documents only a
   plural/possessive form (`mg_unit_oz`) — no singular phrase to copy;
   the units converter already appends "(troy)" there.
5. **Meta-description truncation (precious, 97 languages):** description
   was `a1_fast + desc` (>350 chars), Base caps meta at 160 and cut the
   delayed/indicative warning. Precious meta is now the plain `a1`
   answer (price + country + delay warning; sampled median 142 chars,
   83/97 languages ≤160 with a sample fill; administered/benchmark keep
   their truthful a1For). check-seo/check-copy-truth updated to the new
   rule. Residual: 14 sampled languages still exceed 160 with long
   asset/country names, so the cap can still trim their tail.
6. **Skip link (95 languages):** no documented skip-to-content phrase
   exists in those dictionaries. en/ar keep their exact text; the other
   95 get a language-neutral "↓" whose accessible name is the page's own
   localized title, with correct lang/dir. English text no longer leaks.
7. **city-strings English fallback:** city pages render only for
   ID/IN/PK/TR combos; the rendered partial languages are su/mad/min/
   bal/ka (title/desc already localized), and 64 languages have no entry
   but no rendered city surface today. `cstr()` now falls back to
   documented main-dictionary equivalents for 20 keys (rice/beef/chicken/
   banana/sugar/milk asset names, petrol95/diesel/lpg/elec_h,
   fc_source, tax_type, items_count via `price`, all/nav via the
   language's own index_title, per+unit, "20 kg"). Kept English, with
   reason: 10 item labels (wheat_flour, bread, mutton, eggs, mustard_oil,
   lentils, potato, onion, tomato, garlic) and 3 units (each, dozen,
   cylinder) have no documented equivalent; deleting the row would hide
   the price. Native review remains the closure path; machine-produced
   flag unchanged, completeness not claimed.
8. **specs venue/hours English (315 specs, 95 non-en/ar languages):**
   generic descriptive venues (5 strings, 230 specs: Interbank spot FX,
   Spot crypto markets, Spot markets aggregated, US market) are omitted;
   85 proper-name venues stay (deletion only: `or` → `/`, "Monthly
   benchmark:" prefix stripped). Hours keep figures only: weekday names
   and descriptive words deleted, crypto24 → `24/7`, fx24 → `24`,
   monthly omitted; timezone abbreviations and proper names (ET, IST,
   London, CME Globex) kept as proper nouns. en unchanged, ar tables
   unchanged.
9. **admin-notices label/season (57 notices):** en keeps label/season/
   note; ar uses `labelAr` where present (17/57) and the localized asset
   name otherwise (40); every other language gets the localized asset
   name as label and the season's year figures only. The English
   internal `note` (40 notices) no longer renders outside en. Applied
   in both the notice card and the FAQ line.

Remaining limits, explicitly: small-language native review still 0/97
(unchanged, not claimed); the 16+9 truncated note languages lost their
comparison sentence until a documented rewrite exists; troy singular
absent in 46 languages; city item/unit labels above; skip-link phrase
absent in 95 languages; meta tail trim in long-name languages. Owner
decisions (Deferred 5) untouched.

Verification (pages close-out): check-i18n main+world OK (97/97),
check-wiring OK, check-seo OK, check-copy-truth OK (97 dicts),
check-spec-ar OK, check-admin-notices OK (57), check-cities OK,
check-editorial OK, check-disclosures OK, check-gold-premium OK,
check-ads/check-space-layout/check-csp-inline/check-source-names/
check-change-watch OK. Local main build: `astro build` complete,
19,812 pages, exit 0; spot-checked built pages (en/eg/gold meta now
ends with the delay warning inside the cap, es skip link arrow +
localized aria-label, en cookies[0] new sentence, hi/in/silver GST
mb_note present for IN). World build not run locally (city-strings
fallback is world-only; check-cities + esbuild transpile OK) — CI
validate remains the world-build proof. No GitHub/publish action taken.
