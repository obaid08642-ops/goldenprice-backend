# Daily video player — direct MP4 (2026-12-11)

Owner fix: the site embedded the full Telegram post (caption duplicated
page text). Now the site shows VIDEO ONLY in a native premium player;
the Telegram message is unchanged.

## Storage decision (free limits)
- MP4 (~1.7 MB) + poster JPEG stored as BYTEA on the newest
  `video_posts` row in Neon Postgres; older rows' bytes are nulled on
  each publish, so storage stays ~one file (Neon free 1 GB unaffected).
- Rejected: Render disk (ephemeral, wiped on deploy), Cloudflare R2
  (new account/billing surface for 1.7 MB), committing MP4s to git
  (repo bloat, Pages file cap).
- Serving: `GET /api/video/latest.mp4?v=<sha>` + `latest.jpg`, Range +
  ETag, `Cache-Control: public, max-age=86400, s-maxage=604800,
  immutable`. Cloudflare already caches `/api/*` GETs at the edge, so
  viewer traffic is edge-served; Render egress = cache fills only.
- `GET /api/video/latest` returns `{url, at, videoUrl, posterUrl, mime,
  size}` (url = Telegram post, kept for reference; site ignores it).
- Publish path unchanged (`POST /api/admin/telegram-video`, optional
  `poster` file part). `POST /api/admin/video-file` backfills bytes onto
  the newest row without a new Telegram post.
- Frontend: `.vslot` renders `<video controls playsinline
  preload="metadata" poster>` 9:16, no caption text, both hosts
  (client-side fill, zero extra static files).
- Audience gate (owner rule 2026-12-11): the Arabic episode shows ONLY
  when the page language is Arabic (`boot.lang == "ar"`) OR the
  selected country (`boot.cc`) is one of the 22 Arab League states
  (EG SA AE KW QA BH OM JO IQ SY LB PS YE LY DZ MA TN SD MR SO DJ KM;
  ER excluded — observer, not a member, though an Arabic ER page still
  qualifies via language). Otherwise `.vslot` stays empty + hidden
  (`display:none`, no gap) and nothing is fetched, not even
  `/api/video/latest`. Country/language switches are full navigations
  (Base.astro dropdown anchors + `pref`), so the gate re-evaluates on
  each page load; `fillVslot()` also re-checks on every `paint()` poll.

## Publish-date label (2026-12-11)
- Owner request: viewers must know the episode's fixed prices are as
  of its publish date and may have changed since.
- Source of truth: `video_posts.at` (database timestamp set at the
  publish insert; the `video-file` backfill never touches it). The
  daily pipeline passes no date — server date is authoritative.
- `GET /api/video/latest` now also returns `publishedAt` (ISO
  instant) and `publishedDate` (Riyadh calendar date, YYYY-MM-DD);
  `at` is kept, normalized to the same ISO instant. The admin
  publish/backfill responses carry the same two fields. Missing or
  unparseable stored date omits the fields (`video-date.js`).
- Frontend: a small navy/gold date chip under the player frame
  (`.vdate`, `<time datetime>`), wording reuses the existing
  `costs_asof` dictionary key ("Data as of {date}" /
  "البيانات بتاريخ {date}", already in all 97 dictionaries) with the
  date locale-formatted via `Intl` in the page language, pinned to
  Asia/Riyadh. No new dict keys, zero extra static files, Arab
  gate and video-only rule unchanged. No date = no chip.
- Tests: `node --test video-date.test.mjs` (Riyadh day rollover,
  localized formatting, missing/invalid hides gracefully).
