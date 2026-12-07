# Phase 12 — App Store Optimization: execution report (2026-12-07)

Spec: `MASTER-PLAN-FINAL-2026-12-06.md` §12. Phase 0 verdict for §12 was
phase-level "Partially working": Android live on Google Play v1.0.1 with the
old catalogue numbers still on the listing; no iOS app. This phase executed
§12 in full for the store that exists (Google Play), dispositioned the
Apple half by name, and shipped the corrected listing as an owner-appliable
pack — applying listing text is a Play Console action on the owner's
account, so the phase deliverable is the verified pack plus this audit.

## Applicability

- **Google Play: APPLICABLE.** The Android app is live:
  `https://play.google.com/store/apps/details?id=com.radarprice.app`,
  v1.0.1, package `com.radarprice.app` (permanent).
- **Apple App Store: NOT APPLICABLE today.** No iOS app exists and none has
  been submitted. §12's Apple half is dispositioned, not silently dropped:
  the current App Store field limits are recorded below for the day the
  owner decides, and launching iOS is an owner decision (Apple Developer
  Program membership, a Mac/Xcode build lane, App Review) — it is not
  agent-executable work and is carried to the §16 checklist as a named
  owner decision.

## Current store rules — checked, not reused from memory (§12 requirement)

Google Play Console Help ("Create and set up your app" and "Best practices
for your store listing", support.google.com, read 2026-12-07):

- App name: **30 characters** (full-width and half-width count the same).
- Short description: **80 characters**.
- Full description: **4,000 characters**.
- Release notes: **500 characters** per language.
- There is **no keyword field** on Play. Repetitive or irrelevant keyword
  use in the name or descriptions is a metadata-policy violation that can
  suspend the app — the v2 texts use each search phrase once, in prose.

Apple App Store (for the future iOS decision; Apple's product-page
documentation as cross-checked 2026-12-06): name 30, subtitle 30, keyword
field 100 characters, promotional text 170, description 4,000.

## Live listing state — fetched 2026-12-07

Both published listings were fetched from play.google.com today
(`hl=en_US` and `hl=ar`):

- **English listing is live with the v1 numbers.** Full description opens
  "tracks live prices for 164 assets in **219 countries** and 51
  languages"; the short description ends "in **219 countries**."
- **Arabic listing is live** (a full Arabic localization exists on the
  store) with the same numbers: "164 أصلًا في **219 دولة** و51 لغة" in the
  full description and "في **219 دولة**" in the short description.
- So the Phase 0 finding stands and is now precisely counted: **"219"
  appears 4 times across the two listings**, and every other stale number
  below appears in both languages.
- Ratings, review counts and download bands could not be read from the
  public page extraction, and third-party trackers carry no entry for this
  package yet (the app launched 2026-12-05). No figure is invented: the
  baseline is an owner-console read (named screens under "Ratings and
  reviews" below).

## Claims audit — every listing number vs the live platform

Verified 2026-12-07 against `catalog.js` on main `795c0570` (executed, not
read), the live backend (`/api/overview`, `/api/rates`) and the web data
files on the same commit:

| Listing claim (live) | Verified truth | Verdict |
|---|---|---|
| 164 assets | **157** — catalog executes to 157 entries / 157 unique slugs; `/api/overview` returns 157 symbols | STALE → fixed in v2 |
| 219 countries (×4) | **215** unique countries (Phase 0/3 censuses) | WRONG → fixed in v2 |
| 51 languages | **97** published — 50 on the main host + 47 on world; the in-app language switcher spans both hosts | STALE → fixed in v2 |
| "around 161 currencies" | **166** in live `/api/rates` | STALE → fixed in v2 |
| Tax & duty calculator in 176 countries | **198** — the retail rules dataset holds 198 country files, every one carrying VAT/duty fields | STALE → fixed in v2 |
| Bitcoin, Ethereum "and 37 more" | **39** crypto assets in the catalog | Correct — kept |
| Stock indices and shares | **19** indices + **28** stocks in the catalog | Correct — kept |
| Price alerts: "get notified when the market reaches it" | Email alerts work in-app; push does not work in this build (no Firebase config in the AAB; Android WebView has no Push API) | IMPRECISE → v2 says "get an email" |
| Free developer API + widgets; paid plans on the website | True today; the app itself sells nothing | Correct — kept, with the Phase 11 dependency named below |
| Local retail estimates, buyback, coin prices, local costs with source + date shown | Live features on the retail dataset (198 countries) | Correct — kept |

Category split behind the description (catalog, executed): precious 4 ·
industrial 20 · energy 6 · agri 26 · crypto 39 · index 19 · stock 28 ·
forex 15 = 157.

## Per-item §12 tally

- **App title — Closed (pack v2).** "Radar Price: Live Gold Prices" =
  29/30 chars, brand + the head keyword once. Arabic title corrected to
  `رادار الأسعار: أسعار الذهب` = 26/30 — the v1 first choice measures 32
  chars and exceeds the limit, which is the rejection v1 anticipated.
- **Subtitle — Closed by store mapping.** Play has no subtitle field; the
  short description carries that role (see next item). The Apple subtitle
  (30) is recorded for the iOS decision.
- **Short description — Closed (pack v2).** EN 74/80, AR 72/80, both with
  the corrected 215 countries.
- **Long description — Closed (pack v2).** EN 1,981/4,000, AR 1,770/4,000;
  every number re-verified in the claims audit above; no keyword
  repetition beyond natural prose (Play metadata policy).
- **Keyword fields — Closed.** None exists on Play (verified in current
  docs). Search coverage comes from the title + descriptions, written to
  the satisfiability standard of the keyword programme: each phrase in the
  copy names a feature the app actually has.
- **Screenshots — Verified compliant; refresh carried.** Uploaded assets
  (icon 512×512, feature graphic 1024×500, four phone screenshots
  1080×1920, real captures of the live site) are inside current Play specs
  (each screenshot side 320–3,840 px). The captures date from 2026-12-03
  and predate the mobile header fix merged 2026-12-06 (#364), so a
  recapture on the current design is recommended — it needs the
  browser/device lane and is carried as a named follow-up, not faked here.
- **Preview video — Missing, dispositioned.** None exists; Play takes a
  YouTube URL. Producing one is an owner asset decision (the project's
  video lane exists but store-video production was not ordered); recorded
  as an optional owner item, not a defect in the listing's compliance.
- **Localization — Closed for the shipped scope, expansion staged.** The
  store listing ships EN (default) + AR, both live, both corrected in v2.
  The app itself serves the site's 97 languages. Extending the *listing*
  to more languages is staged behind the programme's human translation
  review — store copy is a claims surface, and machine-translated claims
  in 95 more languages would multiply exactly the class of error this
  phase fixed in two. Priority order when it runs: top non-EN/AR markets
  by traffic.
- **Ratings and reviews — Owner-console baseline (named).** No public
  figure exists to read yet (see live-state note). Baseline + ongoing
  monitoring live at Play Console → **Grow users → Ratings and reviews**
  and **Statistics**. The §12 prohibitions are complied with: no reviews
  or installs have been bought, none are planned; review replies are an
  owner action in the same screen.
- **App stability — Owner-console (named).** Play Console → **Quality →
  Android vitals** (crash rate, ANR rate). The app is a thin native shell
  around the website, so the native crash surface is small, but the
  metric is Google's console data and is not readable from here; no
  number is claimed.
- **App performance — Owner-console (named).** Same Android vitals screen
  (slow rendering, wake locks) plus the site's own CWV state, which is
  Phase 1 §1.9's line (fix merged in #384; live re-sweep pending the apex
  deployment — see the overnight report's cadence log).
- **Retention — Owner-console (named).** Play Console → **Statistics**
  (retained installs / uninstalls). No agent-readable source exists.
- **Conversion — Owner-console (named).** Play Console → **Statistics →
  Store listing performance** (listing visitors → installs). The
  supported optimization loop after v2 is applied is the console's own
  **Store listing experiments** (A/B on title/short description), noted
  in the pack; experiments are an owner-console action.
- **Claims match features — Closed.** The claims audit above is the
  check: every surviving claim traces to a live feature or a counted
  dataset, the two imprecise claims (asset count family, alert channel)
  are corrected in v2, and the disclaimer line (indicative prices, not
  financial advice) is retained in both languages.

## Phase 11 dependency — dispositioned by name

§12 touches one surface that depends on Phase 11's findings: the FOR
DEVELOPERS paragraph. Phase 11 verified that the paid `/v1` API runs over
restricted upstream data sources and produced the replacement roadmap
R-0…R-6 (owner decision + data-lane programme, on the §16 checklist). This
phase's disposition: the paragraph's claims are availability claims and
are true today, so they are kept unchanged; **no** API claim was expanded,
strengthened or newly added in v2; and the pack records that if the owner
changes the API offering under R-0…R-6, this paragraph must be re-checked
at that time. The app's own declarations (no ads, no in-app purchases) are
unaffected by the roadmap. Nothing in §12 executes R-0…R-6 — that is the
owner's decision and the data lane's programme, not ASO work.

## Extensions added beyond the plan text

1. **Listing pack v2 itself** (`PLAY-LISTING-PACK-V2.md` beside this
   report): corrected, char-verified EN + AR texts, corrected release
   notes, and the owner's click-by-click application steps — §12's
   optimization made appliable in one console visit.
2. **A standing re-verification rule** (in the pack): every number in the
   listing is re-checked against the live catalogue at each future app
   release. The 164→157 drift happened in three days; without the rule
   the listing goes stale again silently.
3. **Website → store link gap found and carried.** The v1 pack's step 8
   ("add the Play link to the website and the Wikidata sameAs") was never
   completed: no `play.google.com` link exists in the server-rendered home
   or `/en/` HTML fetched today, and `/en/app/` returns 404. The fix
   touches footer/Base surfaces owned by the staged Phase 6 and Phase 8
   deltas, so under the overlap rule it is NOT built here; it is carried
   into the merge train (after P6/P8 land: Play badge in the footer +
   app link in the Organization sameAs) and onto the §16 checklist.
4. **Android App Links recorded as the next-release recommendation**
   (not built): verifying `radarprice.org` App Links (assetlinks.json +
   intent filters in the next AAB) would let search and store traffic
   open the app instead of the browser. It needs an app rebuild with a
   higher versionCode — an owner release decision.

## Cap arithmetic

This phase adds **2 files, both documentation** under `docs/seo/phase-12/`.
Documentation is not build output: dist impact **+0** (the Phase 3
docs-only precedent measured +0). The combined staged dist therefore stays
at **19,997 of the 20,000 cap** (headroom 3), unchanged by this phase. No
page-adding work exists in §12, so no cap disposition beyond this
statement is required — and none of §12's items was shrunk for cap
reasons.

## Gates

Docs-only phase; no code, data or dict files touched, so the build
checkers are not applicable to the delta. The phase's own gates, all run:

- Every listing number traced to a counted source (table above).
- Character counts measured by script from the pack file itself: EN title
  29/30, EN short 74/80, EN full 1,981/4,000, AR title 26/30, AR short
  72/80, AR full 1,770/4,000, release notes 61/500 — all inside limits.
- Live listings fetched in both languages on the execution date; the
  "219 ×4" finding is from those fetches, not from the Phase 0 note.
- Current Play limits read from Google's own Play Console Help on the
  execution date (§12's explicit requirement), not from the v1 pack.

## Re-check outcome

§12 re-walked item by item after execution: title ✓, subtitle (mapped)
✓, short ✓, long ✓, keyword fields (none on Play, documented) ✓,
screenshots (compliant; refresh carried) ✓, preview video (missing,
owner-asset disposition) ✓, localization (EN+AR corrected; expansion
staged behind human review) ✓, ratings/reviews + stability + performance
+ retention + conversion (owner-console named screens; no fabricated
figures) ✓, no fake reviews/installs ✓, claims-match-features audit ✓.
Apple half dispositioned with current limits recorded. Nothing in §12
remains unexamined; the open items are owner actions by nature (apply the
pack, console baselines, iOS decision), each named above.

## Named carries out of Phase 12

1. **Owner applies listing pack v2** in Play Console (steps in the pack).
   Until then the live listing keeps the stale numbers — this is the
   phase's one owner-bound remainder, and it is a paste, not a build.
2. **Owner-console baselines**: ratings/reviews, Android vitals,
   Statistics (retention + store-listing conversion) — first reads at the
   owner's next console visit; they feed Phase 13's monitoring set.
3. **Screenshot recapture** on the post-#364 design (browser/device lane).
4. **Website Play badge + sameAs** — merge-train carry (after the staged
   Phase 6/8 deltas land), §16 checklist.
5. **iOS launch decision** — owner; App Store limits recorded above.
6. **Preview video** — optional owner asset decision.
7. **FOR DEVELOPERS paragraph re-check** — conditional on the owner's
   Phase 11 R-0…R-6 decision changing the API offering.
