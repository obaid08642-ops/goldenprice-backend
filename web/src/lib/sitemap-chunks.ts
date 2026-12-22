// Sitemap chunking (file-cap headroom, 2026-12-10). The apex dist reached
// exactly Cloudflare Pages' 20,000-file cap and the next merge (+4 costs
// pages) pushed it to 20,004, so wrangler rejected the deployment at asset
// validation and apex stopped publishing. Per-language sitemap children
// (50 files on apex, 48 on world) are replaced by a fixed number of
// chunked children (/sitemap-1.xml … /sitemap-4.xml). The index URL
// (/sitemap.xml, the one submitted to Search Console) is unchanged, and
// entry content and order are unchanged: languages in LANG_CODES order,
// each language's entries exactly as the per-language files emitted them.
export const SITEMAP_CHUNKS = 4;
export const sitemapChunkIds = () => Array.from({ length: SITEMAP_CHUNKS }, (_, i) => String(i + 1));

// 159: the index <lastmod> day from the data snapshot stamp.
// data.updated is unvalidated backend JSON (numeric ms, as the child
// sitemaps' dayOf assumes); the index used to feed it straight to
// `new Date(...)`, so a poisoned future value emitted a future
// <lastmod> engines distrust, `true` emitted 1970-01-01, and an ISO
// string emitted a date the children omitted. §7.2: an unusable date
// is omitted, never invented. Only a finite numeric stamp inside a
// plausible window (site era, at most a day of clock skew ahead of
// the build) yields a day; everything else yields "".
export const sitemapLastmodDay = (updated: unknown, now: number = Date.now()): string => {
  if (typeof updated !== "number" || !Number.isFinite(updated)) return "";
  if (updated < Date.UTC(2020, 0, 1) || updated > now + 86400e3) return "";
  const d = new Date(updated);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : "";
};
