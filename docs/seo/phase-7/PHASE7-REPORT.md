# Phase 7 — Sitemaps, robots, IndexNow & discovery (§7)

**Base:** main `795c0570` (post-#385). **Branch:** `muse/seo-phase7`.
**State:** executed in full + re-checked; PR push STAGED-READY (package at
`~/workspace/gp-growth/plan-exec/phase7-push/` — this seat has no connector
access, so the delta is committed locally and packaged for the morning
approval card, exactly as Phases 4–6 were staged).
**File overlap with the staged Phase 4/5/6 deltas: zero** (their
intended-paths manifests were checked file by file — neither sitemap
endpoint, `indexnow-ping.mjs`, nor `check-seo.mjs` appears in any of them).
One semantic dependency, not a file overlap: the methodology sitemap
entries (§7.1) presuppose Phase 4's `[legal].astro` delta and take effect
on the combined tree, where Phase 4 merges ahead of this change (phase
merge order).

## Per-item tally

### §7.1 Sitemap architecture — closed, extended

Architecture stands as Phase 0 verified it: a sitemap index with one child
per language (50 main + 48 world = 98 children), each URL carrying its
full hreflang cluster. The plan's category/country splits remain
unnecessary ("where useful"): children hold ~200–400 URLs each.

Re-verified at census scale on fresh builds of BOTH build sets running
this phase's code (census script:
`~/workspace/gp-growth/plan-exec/phase7/census_sitemap.py`):

- 32,718 sitemap URLs across both hosts; **0 missing files**, **0
  sitemap'd-noindex pages**, 0 redirect/404 entries (every loc resolves to
  a built canonical page), no internal-search or filter URLs exist in the
  generator's page model at all.
- **Extension:** the methodology pages shipped by Phase 4 in all 97
  languages were missing from every sitemap. They are now listed in the
  per-language children (editorial class, no lastmod). On a main-only tree
  they are the census's only expected-missing set — exactly 97 URLs, one
  per language — and they resolve as soon as Phase 4 merges ahead of this
  PR.

### §7.2 Lastmod — closed (the phase's engineering item; gap 1.13)

The defect: both sitemap endpoints stamped **the build date** on every
URL, so every rebuild claimed every page had materially changed — the
pattern §7.2 prohibits.

The policy now implemented in `web/src/pages/sitemap-[lang].xml.ts` and
`web/src/pages/sitemap.xml.ts`:

- **Data pages** (country homes, asset pages, rates, calculators,
  compare, costs, coins, the /p/ hub and asset pages, currencies,
  forecast, news): lastmod is the date the underlying data last changed —
  a single-asset page uses its asset's own data timestamp (the same
  source as its Dataset `dateModified`, extending the #360/#361 model);
  aggregate pages use the data snapshot date (`data.updated`).
- **City pages** (world build): unchanged mechanism — their checked-in
  dataset date (`cityDate`), with the snapshot date as fallback instead of
  the build date.
- **Editorial pages** (legal set incl. methodology, developers, widget,
  status, partners, compare-editorial, data-deletion, my-gold): **no
  lastmod at all** — no truthful per-page content date exists at build
  time, and §7.2 forbids fabricating one.
- **Index:** each child's lastmod is the data snapshot date.
- When no data date exists, lastmod is omitted. A rebuild on unchanged
  data moves **no** date anywhere: every emitted date is a function of
  the data payload only.

A permanent gate in `check-seo.mjs` fails the build checks if either
sitemap endpoint stamps `new Date().toISOString()` again or stops
deriving lastmod from the data snapshot.

Census proof (both build sets, this phase's builds): lastmod distribution
2026-12-07 (snapshot day) 27,625 · 2026-12-06 2,328 · 2026-11-01 1,649 ·
2026-12-01 147 · 2026-11-26 72 (city datasets) — every date in-window and
data-derived. The 2026-11-01 group is the monthly series (tea, palm oil,
coconut oil, sunflower oil…): under the old policy those pages claimed a
fresh date at every rebuild; they now show their real data age. 800
editorial URLs carry no lastmod; **0** non-editorial URLs lack one.

### §7.3 Hreflang in sitemaps — closed

Phase 0 left this partial on 41 SEOnaut `HREFLANG_MISMATCHING_LANG`
alerts, whose root cause (page html lang ≠ self-referencing hreflang) was
fixed in Phase 1 §1.6. This phase proves the sitemap layer itself at
census scale: over all 32,718 URLs in the two-host corpus, **0 hreflang
reciprocity failures and 0 x-default failures** — every alternate that is
itself a listed URL lists the source back, across hosts (apex pages
annotate world languages and vice versa), and every x-default resolves to
the en apex entry.

### §7.4 Search engine submission — closed agent-side; remainder owner-bound

Full per-engine record in `DISCOVERY-STATUS.md` beside this report.
Headlines: **Bing is closed agent-side** through the
`custom.bing-webmaster` connector (connected and verified the night of
2026-12-06/07): both hosts are verified sites and both sitemaps show
Status **Success** on fresh `GetFeeds` calls this phase (apex 51 URLs,
world 40). The GSC Domain property covers both hosts; the world sitemap
submission inside it is a console retry that remains **owner-bound** (the
sitemap itself is valid — Bing crawls it successfully). Yandex world
host + sitemap: **owner-bound**. Baidu: not pursued, with the documented
reason (registration requires a Chinese phone number, real-identity
verification and ICP licensing — standing record since 2026-12-03; an
owner decision, not recommended). Naver: **owner-bound** account action
(Naverbot is explicitly allowed and Korean is published on main). No
other engine requires a submission: robots.txt names 21 agents, and
DuckDuckGo/Yahoo/Ecosia syndicate the Bing index.

### §7.5 IndexNow — verified working, hardened for §7.2

Key files re-fetched this phase: **200 on both hosts**, exact key.
Submissions remain diff-based (#365): a no-change run submits 0 URLs,
never a bulk fallback, and a failed live fetch submits nothing.

One deliberate change: `indexnow-ping.mjs` used to blank each file's
modal (most common) lastmod before diffing — a workaround that existed
only to suppress build-stamp noise. Under the §7.2 policy every lastmod
is a genuine content date, so modal blanking would have hidden real
data-date rollovers forever; it is removed and lastmods now diff exactly.
A dry run against this phase's build demonstrates the transition:
**50 added** (the methodology URLs), **18,149 changed** (the one-time
policy transition — live build stamps vs new data dates), **0 removed**,
nothing submitted in dry mode. After the first deployment under the new
policy, diffs track data rollovers only. IndexNow is still not assumed to
reach Google or any AI engine; the script posts only to
`api.indexnow.org`.

### §7.6 Google Indexing API — verified (compliance by non-use)

Repo-wide grep over all sources: **zero** references to the Indexing API
(`indexing.googleapis`, `urlNotifications`). The API is not used for
ordinary price pages or anything else — exactly the plan's requirement.

### Robots (phase title) — verified

Both hosts serve the open robots.txt (verified live this phase):
`User-agent: * Allow: /` plus explicit allows for 21 named search and AI
agents, with the Sitemap line pointing at each host's own index.
`check-seo.mjs` gates the crawler list.

## Gates

- `npm run check` — exit 0: retail, costs, datasets, i18n (97/97), seo
  (incl. the new §7.2 gate), wiring, kw2 all green.
- Main build: `[build] Complete!` + post-steps OK (check-card-domain,
  world-redirects, indexnow skipped locally); **dist 19,946 files** on
  this data snapshot.
- World build (`BUILD_SET=world`): `[build] Complete!` + post-steps OK;
  **dist 18,820 files**.
- **Cap arithmetic:** this phase's delta adds **+0 dist files** (sitemap
  content changes and repo docs only — docs are not built). The combined
  staged tree therefore keeps the Phase 6 measurement of **19,996 /
  20,000** on its snapshot; nothing in §7 needed a new page, so no item
  required a cap disposition.
- Sitemap census (both sets): §7.1/§7.2/§7.3 numbers above, all green.
- IndexNow dry run: 50 added / 18,149 changed / 0 removed (see §7.5).

## Named carries

- §7.4 owner-bound remainder → §16 checklist: (a) GSC — submit
  `https://world.radarprice.org/sitemap.xml` inside the Domain property
  (retry of the 2026-12-06 attempt); (b) Yandex — add world host + submit
  its sitemap; (c) Naver Search Advisor — register if the owner wants KR
  console coverage; (d) Baidu — owner decision, not recommended
  (identity/ICP requirements documented in DISCOVERY-STATUS.md).
- Nothing else. No item in §7 was shrunk, skipped or silently deferred.
