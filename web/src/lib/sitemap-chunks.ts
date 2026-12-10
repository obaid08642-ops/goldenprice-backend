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
