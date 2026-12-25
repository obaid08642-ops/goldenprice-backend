// oembed.js — oEmbed provider for the existing price-card embed
// (server.js GET /embed/:symbol, fixed 300x118, proxied to
// radarprice.org by web/functions/embed/[symbol].js; this endpoint is
// proxied the same way by web/functions/oembed.js).
//
// Why the builder lives on the backend, not in a Pages Function: the
// slug -> symbol map is the backend catalog (catalog.js CATALOG/BY_SYM)
// and the card renderer is server.js. A Function-side copy of the
// catalog would drift; here the route is a thin wrapper over this
// pure builder, so tests run on fixtures with no server boot.
//
// Contract (oEmbed 1.0, https://oembed.com/):
//   GET /oembed?url=<page url>&format=json[&maxwidth=&maxheight=]
//   - format absent or "json" -> 200 rich response; any other format
//     (incl. "xml", which we do not implement) -> 501, per spec.
//   - url missing/unparseable -> 400. A URL we cannot embed (foreign
//     host, non-asset path, unknown slug/symbol) -> 404, per spec
//     ("no embed for this URL"), never a guessed card.
//   - Accepted page shapes are exactly the site's own asset URLs
//     (pushPath rule in server.js): /{lang}/{cc}/{slug}/,
//     /{lang}/p/{slug}/ (tail assets), /{lang}/{cc}/ (gold country
//     home), plus the embed URL itself /embed/{SYM}.
//   - html is the same iframe the widget page hands out (300x118,
//     loading=lazy); maxwidth/maxheight only shrink it, preserving
//     the card's aspect, never upscale past the real card.
//   - cache_age 300 matches the card's own Cache-Control
//     (public, max-age=300 in server.js /embed/:symbol). No price or
//     timestamp is baked into this response: the iframe card carries
//     the live figure with its as-of time, so a cached oEmbed
//     document can never present a stale price as current. No
//     thumbnail_url either — there is no per-asset card image this
//     endpoint can honestly name for every symbol.
//   - Every interpolated value is attribute-escaped; the symbol in
//     the iframe src comes from the catalog, never from the request.

export const OEMBED_W = 300, OEMBED_H = 118; // same box as the legacy card / badges
const HOSTS = new Set(["radarprice.org", "www.radarprice.org", "world.radarprice.org"]);

const esc = (x) => String(x ?? "").replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Resolve an embeddable page URL to a catalog entry, or null.
// catalog: CATALOG array ({sym, slug, name, ...}); bySym: BY_SYM map.
export function resolveOEmbedTarget(rawUrl, { catalog, bySym }) {
  let u;
  try { u = new URL(String(rawUrl || "")); } catch { return null; }
  if (u.protocol !== "https:" || !HOSTS.has(u.hostname.toLowerCase())) return null;
  const seg = u.pathname.split("/").filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  // The embed URL itself: /embed/{SYM}
  if (seg.length === 2 && seg[0] === "embed") return bySym[seg[1].toUpperCase()] || null;
  // Asset pages: /{lang}/{cc}/{slug}/ and tail /{lang}/p/{slug}/
  if (seg.length === 3) {
    const slug = seg[2].toLowerCase();
    return catalog.find((a) => a.slug === slug) || null;
  }
  // Gold country home: /{lang}/{cc}/ (pushPath: GOLD has no slug page)
  if (seg.length === 2 && /^[a-z]{2}$/i.test(seg[1])) return bySym.GOLD || null;
  return null;
}

const posInt = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Pure: returns { status, body } on success, { status, error } else.
export function buildOEmbed({ url, format, maxwidth, maxheight, site, catalog, bySym }) {
  if (format != null && String(format).toLowerCase() !== "json")
    return { status: 501, error: "only format=json is supported" };
  if (!url) return { status: 400, error: "url is required" };
  let parsed;
  try { parsed = new URL(String(url)); } catch { return { status: 400, error: "url is not a valid URL" }; }
  const asset = resolveOEmbedTarget(parsed.href, { catalog, bySym });
  if (!asset) return { status: 404, error: "no embed for this URL" };

  const base = String(site || "https://radarprice.org").replace(/\/$/, "");
  // Shrink-only, aspect-preserving: width first, then height cap.
  let width = Math.min(OEMBED_W, posInt(maxwidth) || OEMBED_W);
  let height = Math.round((OEMBED_H * width) / OEMBED_W);
  const mh = posInt(maxheight);
  if (mh && height > mh) {
    height = mh;
    width = Math.max(1, Math.round((OEMBED_W * height) / OEMBED_H));
  }
  height = Math.max(1, height);

  const title = `${asset.name} price`;
  const src = `${base}/embed/${encodeURIComponent(asset.sym)}`;
  return {
    status: 200,
    body: {
      version: "1.0",
      type: "rich",
      provider_name: "Radar Price",
      provider_url: base,
      author_name: "Radar Price",
      author_url: base,
      title,
      width,
      height,
      cache_age: 300,
      html: `<iframe src="${esc(src)}" width="${width}" height="${height}" style="border:0;border-radius:12px" loading="lazy" title="${esc(title)}"></iframe>`,
    },
  };
}
