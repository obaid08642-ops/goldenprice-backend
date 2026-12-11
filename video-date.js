// Publish-date fields for the daily video (owner request 2026-12-11):
// viewers must see the date the episode's fixed prices are as of, since
// prices may have changed since. The authoritative instant is the stored
// video_posts.at row timestamp (set by the database at publish insert;
// the backfill path never touches it). Server date wins — the daily
// pipeline passes no date of its own.
const RIYADH = "Asia/Riyadh";

// Accepts a Date, an ISO string, or anything unusable. Returns
// { publishedAt, publishedDate } — ISO instant + the Riyadh calendar
// date (YYYY-MM-DD) — or {} when there is no usable date, so callers
// omit the fields and the frontend hides the label gracefully.
export function videoPublishFields(at) {
  if (at == null || at === "") return {};
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return {};
  // en-CA renders YYYY-MM-DD; the timeZone pins the calendar day to
  // Riyadh (the episode's market day), not UTC or the viewer's zone.
  const publishedDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: RIYADH, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
  return { publishedAt: d.toISOString(), publishedDate };
}

// Locale-formatted Riyadh publish date for display, e.g.
// ar -> "١١ ديسمبر ٢٠٢٦", en -> "December 11, 2026". Takes the
// publishedDate (YYYY-MM-DD) or a full ISO instant; anchored at noon
// UTC so no timezone can shift the calendar day. Returns null for
// missing/invalid input (label stays hidden). live.ts mirrors these
// exact Intl options client-side with the page language.
export function formatPublishDate(lang, value) {
  if (!value || typeof value !== "string") return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00Z`)
    : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(lang || "en", {
      timeZone: RIYADH, day: "numeric", month: "long", year: "numeric",
    }).format(d);
  } catch {
    return null;
  }
}
