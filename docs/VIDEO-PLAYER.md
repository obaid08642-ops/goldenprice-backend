# Daily video player — direct MP4 (2026-12-11)

Owner fix: the site embedded the full Telegram post (caption duplicated
page text). Now the site shows VIDEO ONLY in a native premium player;
the Telegram message is unchanged.

## Storage decision (owner order 2026-12-12: bytes on Cloudflare, never Neon)
- The BYTEA-in-Neon design below the line burned Neon's free 5 GB public
  network transfer to 100% (the ~1.7 MB MP4 was pulled out of Postgres
  on origin fills). Owner order: video bytes must NOT live in the DB.
- Now: MP4 + poster upload to Cloudflare at publish/backfill time
  (`video-storage.js`); `video_posts` keeps metadata only (sha,
  video_url, poster_url, size, url, at). No code path writes BYTEA.
- Backends by env, R2 wins when both set:
  - Workers KV (interim, live now): namespace `radarprice-video`
    created + probe-tested 2026-12-12 (1.7 MB put/get/delete, sha
    match). Value cap 25 MiB, free 1,000 writes/day, 100,000
    reads/day; we write 2 keys/day, read once per sha per process
    into memory, serve Range/ETag/304 from there. KV has no public
    URL, so `/api/video/latest.mp4?v=<sha>` proxies from memory and
    the Cloudflare edge absorbs viewers. Neon video egress = 0.
  - R2 (preferred long-term): NOT enabled on the account yet (API
    403/10042 "enable through Dashboard"; needs a payment method,
    free tier 10 GB, egress $0). When `CF_R2_BUCKET` +
    `VIDEO_PUBLIC_BASE_URL` are set, uploads go to R2, `/latest`
    returns absolute URLs (frontend prefixes only relative ones),
    and the old endpoint 302-redirects to the public object URL.
- Publish refuses (503, before any Telegram post) when Cloudflare env
  is missing — no silent fallback to DB bytes. Previous episode's
  Cloudflare objects are pruned best-effort on each publish/backfill.
- Current-episode migration: legacy BYTEA is uploaded to Cloudflare
  once (lazily on first file request after env is set, or via
  `POST /api/admin/video-migrate`), URL metadata stored, BYTEA nulled
  on all rows. Until env is set, legacy serving from the #532 memory
  cache continues so the live episode never breaks. BYTEA columns stay
  (empty) for rollback safety; drop them in a later cleanup.
- Owner steps (Arabic): `docs/VIDEO-STORAGE-OWNER-AR.md` — create a
  KV-scoped API token, paste 3 env vars into Render. Token never in
  chat/git.
- Tests: `node --test tests/video-storage.test.mjs` (config, KV/R2
  upload shapes, limits, prune, negative BYTEA-write scan).
- Superseded 2026-12-11 decision: MP4/poster as BYTEA on the newest
  `video_posts` row (rejected then: R2 billing surface for 1.7 MB;
  Render disk ephemeral; git bloat). Serving shape, audience gate,
  and publish paths below remain as built then.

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
