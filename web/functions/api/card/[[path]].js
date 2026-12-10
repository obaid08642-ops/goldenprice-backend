// Proxy /api/card/* to the backend card renderer. Cloudflare Pages
// _redirects cannot proxy to an external origin (verified live 2026-12-04:
// the 200 rule was silently ignored and Pages served its own 404 page),
// so share-card PNGs are served through this Function instead — og:image
// and share links stay on radarprice.org while the renderer stays on the
// backend.
//
// Share flow (2026-12-08): the site's Share button points at the bare
// /api/card/<cc>/<slug> URL (no .png) carrying the sharer's live context
// (?lang=&unit=&karat=&back=<page path>). Two audiences fetch it:
//   * preview crawlers (WhatsApp, facebookexternalhit, Twitterbot, …)
//     are forwarded to the backend's share document for that context —
//     og:image is the card PNG in the same context and og:title names
//     the selected unit, so the share renders as the premium card;
//   * human taps get a 302 straight to the asset page itself (the
//     validated `back` path the button captured, else the canonical
//     /<lang>/<cc>/<slug>/), so a tap lands on the page — never on an
//     intermediate document, and the redirect costs no backend call.
// The .png URL keeps the backend's own negotiation (browsers → landing
// HTML, image fetchers → PNG); this Function adds two things to every
// proxied request:
//   * x-forwarded-for set from CF-Connecting-IP (edge-set by Cloudflare,
//     not spoofable through it). The backend's card limiter keys on it —
//     before this, proxied requests arrived from shared Cloudflare
//     egress IPs, one 600/hr bucket throttled ALL card traffic, and
//     recipients opened shares into {"error":"too many requests"}
//     (owner report 2026-12-08).
//   * Cache API edge caching, variant-keyed, 300 s (the backend's own
//     TTL): the variant split mirrors the backend's Accept negotiation
//     (and the share UA split) exactly, so a cached body can never cross
//     variants. Repeat og:image fetches by platform crawlers are served
//     at the edge instead of re-rendering on the backend.
// Stale-if-error for card images (2026-12-10 crawler-log pass): during
// AI-crawler sweeps the backend limiter (2,000/hr per IP, after its own
// render cache) answered 27,487 PerplexityBot + 2,112 Exa card fetches
// with 429 in 7 days, plus 404 card 502s — yet ~93% of the 429'd paths
// had returned 200 earlier in the same week: the crawler was re-asking
// for cards we had already rendered, faster than the 300 s edge TTL.
// The img variant therefore keeps a second, long-lived stale copy in
// the edge cache (24 h) and serves it when the backend answers
// 404/429/502/503 (or the fetch throws) instead of forwarding the
// error; the fresh copy and its 300 s TTL are unchanged, so normal
// freshness is untouched and the limiter still bounds backend renders
// exactly as before — this only stops re-asking from becoming an
// error. Image 200s also carry stale-while-revalidate/stale-if-error
// so the CDN can do the same in front of this Function (a CDN hit
// costs no invocation at all). Errors with no stale copy are briefly
// cacheable (429/502: 60 s + Retry-After; 404: 600 s — card 404s are
// mostly transient unpriced moments, 2,060 of 2,185 paths also
// returned 200 that week) so a retry storm on one URL is absorbed at
// the edge instead of re-invoking the Function and the backend.
// Quota discipline: this Function runs ONLY on /api/card/* — page views
// stay fully static and cost zero invocations. Putting a function on
// the page paths themselves (to rewrite og: tags per request) was
// rejected: it would invoke on every asset-page view, and one
// multi-crawler sweep of the ~19.7k-page catalogue would burn the
// 100k/day Workers quota that /v1 and /mcp also live on — the failure
// mode that deleted the old always-on _middleware.
const BACKEND = "https://goldenprice-backend.onrender.com";
const CRAWLER_UA = /whatsapp|facebookexternalhit|facebookcatalog|meta-externalagent|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterestbot|redditbot|skypeuripreview|vkshare|embedly|iframely|bluesky|mastodon/i;

// Mirror of the backend's prefersHtml (card.js): HTML only when
// text/html is the request's preferred media type. The cache variant
// must split exactly where the backend's negotiation splits.
function prefersHtml(accept) {
  if (!accept) return false;
  let html = null, img = null;
  accept.split(",").forEach((part, i) => {
    const [type, ...params] = part.trim().split(";");
    let q = 1;
    for (const p of params) { const m = /q=([0-9.]+)/.exec(p.trim()); if (m) q = parseFloat(m[1]); }
    const ty = type.trim().toLowerCase();
    const better = (cur) => !cur || q > cur.q || (q === cur.q && i < cur.i);
    if (ty === "text/html") { if (better(html)) html = { q, i }; }
    else if (ty === "image/*" || ty === "image/png" || ty === "*/*") { if (better(img)) img = { q, i }; }
  });
  if (!html) return false;
  if (!img) return true;
  return html.q > img.q || (html.q === img.q && html.i < img.i);
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const cfIp = request.headers.get("cf-connecting-ip");
  const shareMatch = /^\/api\/card\/([a-z]{2})\/([a-z0-9-]+)$/.exec(url.pathname);

  if (shareMatch && request.method === "GET") {
    const [, cc, slug] = shareMatch;
    const ua = request.headers.get("user-agent") || "";
    if (!CRAWLER_UA.test(ua)) {
      // Human tap → the asset page itself. `back` is the exact path the
      // sharer was on (tail assets live at /<lang>/p/<slug>/); it is
      // honoured only when it is a same-site path inside the share's own
      // language tree — anything else falls back to the canonical
      // per-country asset path. No scheme, host or dot segments can
      // pass the pattern, so this cannot become an open redirect.
      const langRaw = url.searchParams.get("lang") || "";
      const lang = /^[a-z]{2}(-[a-z]{2})?$/.test(langRaw) ? langRaw : "en";
      const back = url.searchParams.get("back") || "";
      const backOk = /^\/[a-z]{2}(-[a-z]{2})?\/[a-z0-9][a-z0-9\-/]*\/$/.test(back) && !back.includes("//") && back.startsWith(`/${lang}/`);
      const target = backOk ? back : `/${lang}/${cc}/${slug}/`;
      return new Response(null, {
        status: 302,
        headers: { location: new URL(target, url.origin).toString(), "cache-control": "no-store", vary: "User-Agent" },
      });
    }
    // Preview crawler: fall through to the proxy below, which fetches
    // the backend's share document (Accept forced to text/html, the
    // function-only `back` parameter stripped).
  }

  const isShareCrawler = !!shareMatch && request.method === "GET";
  const upstream = new URL(url.pathname, BACKEND);
  for (const [k, v] of url.searchParams) if (!(isShareCrawler && k === "back")) upstream.searchParams.append(k, v);
  const accept = isShareCrawler ? "text/html" : request.headers.get("accept") || "image/png,*/*";
  const headers = { accept };
  if (cfIp) headers["x-forwarded-for"] = cfIp;

  // Edge cache: GET only, one entry per negotiation variant. The share
  // key drops `back` (a function-only parameter the document ignores).
  const variant = isShareCrawler ? "share" : prefersHtml(accept) ? "html" : "img";
  let cache = null, cacheKey = null, staleKey = null;
  if (request.method === "GET" && typeof caches !== "undefined" && caches.default) {
    cache = caches.default;
    const keyParams = new URLSearchParams(url.search);
    if (isShareCrawler) keyParams.delete("back");
    const keyQs = keyParams.toString();
    cacheKey = new Request(`https://card-cache.internal/${variant}${url.pathname}${keyQs ? `?${keyQs}` : ""}`, { method: "GET" });
    if (variant === "img") staleKey = new Request(`https://card-cache.internal/stale${url.pathname}${keyQs ? `?${keyQs}` : ""}`, { method: "GET" });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  }

  // Serve the long-lived stale copy instead of a backend error (img
  // variant only; the HTML/share documents keep their exact semantics).
  const staleFallback = async () => {
    if (!cache || !staleKey) return null;
    const stale = await cache.match(staleKey);
    if (!stale) return null;
    const h = new Headers(stale.headers);
    h.set("cache-control", "public, max-age=60, stale-if-error=86400");
    h.set("x-card-stale", "1");
    return new Response(stale.body, { status: 200, headers: h });
  };

  let res;
  try {
    res = await fetch(upstream.toString(), { method: request.method, headers });
  } catch {
    const stale = await staleFallback();
    if (stale) return stale;
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "public, max-age=60", "retry-after": "120" },
    });
  }
  if (variant === "img" && [404, 429, 502, 503].includes(res.status)) {
    const stale = await staleFallback();
    if (stale) return stale;
  }
  const out = new Headers(res.headers);
  if (variant === "img" && res.status === 200) {
    out.set("cache-control", "public, max-age=300, stale-while-revalidate=3600, stale-if-error=86400");
  } else if (variant === "img" && res.status === 404) {
    out.set("cache-control", "public, max-age=600");
  } else if (variant === "img" && [429, 502, 503].includes(res.status)) {
    out.set("cache-control", "public, max-age=60");
    if (!out.has("retry-after")) out.set("retry-after", "120");
  } else if (!out.has("cache-control")) {
    out.set("cache-control", "public, max-age=300");
  }
  if (isShareCrawler) out.set("vary", "User-Agent");
  const response = new Response(res.body, { status: res.status, headers: out });
  if (cache && res.status === 200) {
    const puts = [cache.put(cacheKey, response.clone())];
    if (staleKey) {
      // The stale copy carries its own 24 h TTL in its stored headers;
      // the response returned to the client keeps the fresh 300 s one.
      const staleHeaders = new Headers(out);
      staleHeaders.set("cache-control", "public, max-age=86400");
      puts.push(cache.put(staleKey, new Response(response.clone().body, { status: 200, headers: staleHeaders })));
    }
    const put = Promise.all(puts);
    if (typeof context.waitUntil === "function") context.waitUntil(put); else await put;
  }
  return response;
}
