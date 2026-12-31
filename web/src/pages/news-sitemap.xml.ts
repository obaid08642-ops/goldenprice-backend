// Google News sitemap (Phase 10): the daily brief pages (en + ar, the
// two editorial languages) with publication metadata. Only emitted
// while the data snapshot is fresh (<48h, Google News window) — a stale
// build must not claim today's brief. Other languages get the same
// computed brief but no editorial layer, so they stay out honestly.
import { getData } from "../lib/api";
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c] as string));
export async function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "https://radarprice.org").replace(/\/$/, "");
  const data = await getData();
  const updated = Number(data.updated);
  const fresh = Number.isFinite(updated) && Date.now() - updated < 48 * 3600 * 1000;
  const entries = fresh ? [["en", "Today's market brief — Radar Price"], ["ar", "تحليل اليوم — رادار الأسعار"]].map(([lang, title]) =>
    `<url><loc>${base}/${lang}/news/</loc><news:news><news:publication><news:name>Radar Price</news:name><news:language>${lang}</news:language></news:publication><news:publication_date>${new Date(updated).toISOString()}</news:publication_date><news:title>${esc(title)}</news:title></news:news></url>`) : [];
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${entries.join("")}</urlset>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}
