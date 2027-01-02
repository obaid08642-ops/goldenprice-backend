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
import { sharedCacheControl } from "../../_lib/edge-cache.js";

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


// 155: canonical query for this mount. The backend card routes read
// exactly lang/unit/karat (card.js mountCard; the brief card lang
// only), and `back` is this Function's own parameter — it never
// reaches the backend. Forwarding the raw query verbatim therefore
// fragmented everything downstream: every invented ?x= (and every
// equivalent spelling — ?lang=AR, ?unit=GRAM, ?karat=021, reordered
// or duplicated parameters, a `back` on a .png URL) minted a
// distinct upstream URL, a distinct edge-cache entry and a distinct
// 24 h stale copy for the identical card, each re-rendering on the
// backend. Keep only the parameters the backend reads, in their
// effective form (lang lower-cased with en the default, unit
// lower-cased against the catalog's unit keys, karat against gold's
// karat set) and in fixed order; the same canonical string keys the
// edge/stale caches below. Duplicates join with "," first,
// mirroring how the backend stringifies a repeated parameter (each
// joined form resolves to the default there), and a nested key
// (lang[x]=) poisons its parameter the same way an object value
// would. Anything dropped here was already ignored — or resolved to
// the same default — upstream, so no legitimate card changes. A
// well-formed but unknown lang/unit stays: the backend resolves it
// to its default, and the bounded spelling space cannot fragment
// the cache the way an unbounded query could.
const CARD_UNITS = new Set(["gram", "ounce", "kilo", "tola", "g10", "ton", "lb", "gallon", "litre", "igallon", "bushel", "cwt", "quintal", "ardeb", "coin", "point", "share", "rate", "barrel", "bag50", "bag64", "candy", "kgu", "kwh", "m3", "mbf", "mmbtu", "mwh", "saca", "sheet", "shortton", "therm"]);
function canonicalCardQuery(pathname, params) {
  const joined = (k) => { const v = params.getAll(k); return v.length ? v.join(",") : null; };
  const poisoned = (k) => { for (const key of params.keys()) if (key.startsWith(k + "[")) return true; return false; };
  const q = new URLSearchParams();
  const lang = poisoned("lang") ? null : joined("lang")?.toLowerCase();
  if (lang && lang !== "en" && /^[a-z]{2,3}(-[a-z]{2})?$/.test(lang)) q.set("lang", lang);
  if (pathname !== "/api/card/brief/today.png") {
    const unit = poisoned("unit") ? null : joined("unit")?.toLowerCase();
    if (unit && CARD_UNITS.has(unit)) q.set("unit", unit);
    const karat = poisoned("karat") ? NaN : Number(joined("karat"));
    if ([24, 22, 21, 18, 14, 12, 10].includes(karat)) q.set("karat", String(karat));
  }
  return q.toString();
}

export async function onRequest(context) {
  const { request } = context;
  // 0315: read-only renderer, same discipline embed/widget got earlier —
  // a body-less POST/PUT/DELETE used to be forwarded to the backend
  // renderer (and counted against its limiter) instead of answered here.
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: { "content-type": "application/json", allow: "GET, HEAD", "cache-control": "no-store" } });
  const url = new URL(request.url);
  // 0410: confine the proxy to its mount AFTER URL normalisation —
  // encoded dot segments (/api/card/%2e%2e/%2e%2e/v1/...) collapse in
  // url.pathname to a path outside /api/card, and building the upstream
  // from it raw would forward the request to an arbitrary backend route
  // under the site domain (and cache the answer under that path).
  if (url.pathname !== "/api/card" && !url.pathname.startsWith("/api/card/"))
    return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "content-type": "application/json", "cache-control": "no-store" } });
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
  // 155: canonical query only (see canonicalCardQuery) — `back` and
  // every invented parameter stop here, for every variant.
  const canonicalQs = canonicalCardQuery(url.pathname, url.searchParams);
  const upstream = new URL(url.pathname + (canonicalQs ? `?${canonicalQs}` : ""), BACKEND);
  const accept = isShareCrawler ? "text/html" : request.headers.get("accept") || "image/png,*/*";
  const headers = { accept };
  if (cfIp) headers["x-forwarded-for"] = cfIp;

  // Edge cache: GET only, one entry per negotiation variant. The share
  // key drops `back` (a function-only parameter the document ignores).
  const variant = isShareCrawler ? "share" : prefersHtml(accept) ? "html" : "img";
  // 155: body cap per variant (enforced where the body is buffered
  // below, and against the declared length of cached/stale entries
  // stored before the cap existed). The real PNGs are 1200x630 /
  // 1080x1080 flat renders — tens of KiB — and the landing/share
  // document is ~1.5 KiB, so both caps sit orders above legitimate
  // bodies while bounding what a buggy or compromised upstream can
  // pin in the public cache, the edge cache and the 24 h stale copy.
  const MAX_BODY = variant === "img" ? 2 * 1024 * 1024 : 256 * 1024;
  // 0625: the img variant never checked WHAT a 200 was. A wake/error
  // HTML page (or a JSON body) answering 200 for an image request got
  // the image cache-control, the fresh edge entry AND the 24 h stale
  // copy — poisoning the stale-if-error fallback with a non-image it
  // then served as the card for a day (the openapi proxy got this
  // content-type gate in 0215; the card proxy did not). Only an
  // image/* body is a card; anything else is an upstream error here.
  const isImage = (r) => /^image\//i.test((r.headers.get("content-type") || "").trim());
  // 0645: the html/share variants never checked WHAT a 200 was either
  // (0625 gated img only). A JSON/text body answering 200 for the share
  // document or the landing HTML was served to preview crawlers and
  // browsers under the public cache below — or under its own longer
  // public cache-control, which the absent-only set never overrode —
  // and stored in the edge cache under the share/html variant key, so
  // the broken preview outlived the upstream fault. Only an HTML body
  // is the share/landing document; anything else is an upstream error
  // here. (A wake page IS HTML, so this gate cannot catch that — it
  // stops non-documents, exactly as 0625 stopped non-images.)
  const isHtml = (r) => /^(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i.test((r.headers.get("content-type") || "").trim());
  let cache = null, cacheKey = null, staleKey = null;
  if (request.method === "GET" && typeof caches !== "undefined" && caches.default) {
    cache = caches.default;
    // 155: the key carries the canonical query (0320 sorted the raw
    // one; canonicalisation also collapses case, defaults, duplicates
    // and invented parameters onto the one card they all render).
    cacheKey = new Request(`https://card-cache.internal/${variant}${url.pathname}${canonicalQs ? `?${canonicalQs}` : ""}`, { method: "GET" });
    if (variant === "img") staleKey = new Request(`https://card-cache.internal/stale${url.pathname}${canonicalQs ? `?${canonicalQs}` : ""}`, { method: "GET" });
    const hit = await cache.match(cacheKey);
    // 0625: a non-image img entry cached before this gate is not served.
    // 0645: same for a non-HTML html/share entry cached before its gate.
    // 1205: same for an entry cached before the Refresh strip below —
    // it is not served either; the refetch re-caches it header-clean.
    // 1215: same for an entry cached before the Clear-Site-Data strip.
    // 1225: same for an entry cached before the HSTS strip below.
    // 1230: same for an entry cached before the CORP strip below.
    // 1240: same for an entry cached before the framing strip below
    // (X-Frame-Options present, or a CSP frame-ancestors directive).
    // 1250: same for an entry cached before the download/isolation
    // strip below (Content-Disposition, COOP, COEP or
    // Permissions-Policy present).
    // Same for an entry cached before the cache-metadata strips
    // below (Expires/Age/Content-Encoding present) — not served; the
    // refetch re-caches it header-clean.
    // 155: same for an entry cached before the body cap — a declared
    // length over the cap is not served; the refetch re-caches capped.
    if (hit && !(Number(hit.headers.get("content-length")) > MAX_BODY) && !hit.headers.has("refresh") && !hit.headers.has("clear-site-data") && !hit.headers.has("strict-transport-security") && !hit.headers.has("cross-origin-resource-policy") && !hit.headers.has("x-frame-options") && !hit.headers.has("content-disposition") && !hit.headers.has("cross-origin-opener-policy") && !hit.headers.has("cross-origin-embedder-policy") && !hit.headers.has("permissions-policy") && !hit.headers.has("expires") && !hit.headers.has("age") && !hit.headers.has("content-encoding") && !/(^|[,;\s])frame-ancestors(\s|;|,|$)/i.test(hit.headers.get("content-security-policy") || "") && (variant === "img" ? isImage(hit) : isHtml(hit))) return hit;
  }

  // Serve the long-lived stale copy instead of a backend error (img
  // variant only; the HTML/share documents keep their exact semantics).
  const staleFallback = async () => {
    if (!cache || !staleKey) return null;
    const stale = await cache.match(staleKey);
    if (!stale || !isImage(stale)) return null; // 0625: never serve a poisoned non-image stale copy
    if (Number(stale.headers.get("content-length")) > MAX_BODY) return null; // 155: nor an over-cap one stored before the cap
    const h = new Headers(stale.headers);
    h.delete("refresh"); // 1205: a stale copy stored before the strip must not navigate the reader either
    h.delete("clear-site-data"); // 1215: nor wipe the reader's site data either
    h.delete("strict-transport-security"); // 1225: nor unpin the site host either
    h.delete("cross-origin-resource-policy"); // 1230: nor block cross-origin embedding either
    h.delete("x-frame-options"); // 1240: nor refuse framing either
    h.delete("content-disposition"); // 1250: nor turn the stale card into a download either
    h.delete("cross-origin-opener-policy"); // 1250: nor isolate the reader either
    h.delete("cross-origin-embedder-policy"); // 1250: nor block its subresources either
    h.delete("permissions-policy"); // 1250: nor govern browser features either
    h.delete("expires"); // cache-metadata: nor resurrect an upstream expiry
    h.delete("age"); // nor an Age that makes the stale copy stale on arrival
    h.delete("content-encoding"); // nor an encoding the decoded body no longer has
    const staleCsp = h.get("content-security-policy");
    if (staleCsp && /(^|[,;\s])frame-ancestors(\s|;|,|$)/i.test(staleCsp)) {
      const cleanedStaleCsp = staleCsp.split(",").map((policy) => policy.split(";").map((d) => d.trim())
        .filter((d) => d && !/^frame-ancestors(\s|$)/i.test(d)).join("; ")).filter(Boolean).join(", ");
      if (cleanedStaleCsp) h.set("content-security-policy", cleanedStaleCsp);
      else h.delete("content-security-policy");
    }
    h.set("cache-control", "public, max-age=60, stale-if-error=86400");
    h.set("x-card-stale", "1");
    return new Response(stale.body, { status: 200, headers: h });
  };

  let res;
  try {
    // 0305: bounded wait (15 s, client-read parity). The stale-if-error
    // copy above only served on a thrown fetch or an error status — a
    // hung backend never threw, so preview crawlers waited out their
    // own timeout with the stale card sitting unused in the edge
    // cache. The abort lands in the same catch, so the stale copy (or
    // the brief-cacheable 502) now answers instead.
    // 1155: never follow an upstream redirect server-side (1145 closed
    // this for the authenticated proxies; the public ones still
    // followed). A backend 3xx to another origin returned that
    // origin's image/HTML as the card under the public cache — and
    // stored it in the edge cache and the 24 h stale copy — while
    // the x-forwarded-for above carried the client's IP to that
    // origin. Redirects are handled manually below instead.
    res = await fetch(upstream.toString(), {
      method: request.method,
      headers,
      redirect: "manual",
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
    });
  } catch {
    const stale = await staleFallback();
    if (stale) return stale;
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "public, max-age=60", "retry-after": "120" },
    });
  }
  // 1155: a same-backend redirect inside this mount is handed back
  // rewritten onto the site origin (the client re-asks through this
  // proxy); a redirect anywhere else — another origin, an http
  // downgrade, a backend path outside /api/card, or an unparseable
  // Location — is an upstream error in the variant's existing 502
  // shape (img: stale copy if one exists, else the brief-cacheable
  // 502; html/share: no-store 502), never followed, never handed
  // out, never cached.
  if ([301, 302, 303, 307, 308].includes(res.status)) {
    let loc = null;
    try { loc = new URL(res.headers.get("location") || "", BACKEND); } catch { loc = null; }
    if (loc && loc.origin === BACKEND && (loc.pathname === "/api/card" || loc.pathname.startsWith("/api/card/"))) {
      // 155: same query discipline on the way back — a redirect
      // target carrying invented parameters (or a fragment) would
      // re-fragment the cache keys the canonicalisation above fixed.
      const locQs = canonicalCardQuery(loc.pathname, loc.searchParams);
      return new Response(null, { status: res.status, headers: { location: url.origin + loc.pathname + (locQs ? `?${locQs}` : ""), "cache-control": "no-store", vary: isShareCrawler ? "Accept, User-Agent" : "Accept" } });
    }
    if (variant === "img") {
      const stale = await staleFallback();
      if (stale) return stale;
      return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
        status: 502,
        headers: { "content-type": "application/json", "cache-control": "public, max-age=60", "retry-after": "120" },
      });
    }
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  if (variant === "img" && [404, 429, 502, 503].includes(res.status)) {
    const stale = await staleFallback();
    if (stale) return stale;
  }
  // 0625: a non-image 200 in the img variant is an upstream error, not
  // a card — serve the stale image if one exists, else the same
  // brief-cacheable 502 a thrown fetch answers. It is never cached.
  if (variant === "img" && res.status === 200 && !isImage(res)) {
    const stale = await staleFallback();
    if (stale) return stale;
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "public, max-age=60", "retry-after": "120" },
    });
  }
  // 0645: a non-HTML 200 in the html/share variant is an upstream
  // error, not the document — the html/share error discipline below
  // (forced no-store, never the img variant's negative caching) in
  // 502 shape. It is never cached, edge or shared.
  if (variant !== "img" && res.status === 200 && !isHtml(res)) {
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  const out = new Headers(res.headers);
  out.delete("set-cookie"); // publicly cached/shared responses never carry cookies
  // 1205: Refresh is a redirect channel 1145/1155 did not close — those
  // rounds stopped Location redirects being followed server-side or
  // handed out, but an upstream 200 carrying "Refresh: 0; url=<other
  // origin>" passed through untouched (only set-cookie was stripped),
  // and a browser receiving it as a document response navigates there:
  // the embed iframe and the card html/share landing document directly,
  // the other surfaces when navigated to — under the public 300 s cache
  // where that applies. No surface here has a legitimate Refresh (an
  // embed self-reload belongs in its HTML body, untouched); strip it
  // with the same unconditional discipline as set-cookie.
  out.delete("refresh");
  // 1215: Clear-Site-Data is the destructive sibling of the strips
  // above — an upstream 200 carrying it (e.g. "*") passed through
  // untouched, and a browser receiving it under the site origin
  // clears that origin's cookies (the pref mirror included),
  // storage and cache: the embed iframe and card landing document
  // directly, the other surfaces when navigated to or fetched —
  // under the public 300 s cache where that applies, and card
  // stored it in the edge cache and 24 h stale copy. No surface
  // here has a legitimate Clear-Site-Data (auth is x-api-key, no
  // site session exists for the backend to clear); strip it with
  // the same unconditional discipline as set-cookie/refresh.
  out.delete("clear-site-data");
  // 1225: Strict-Transport-Security is the site origin's own policy
  // (public/_headers pins max-age=31536000; includeSubDomains) — the
  // backend's copy, meant for its own host, still passed through
  // untouched, and a browser receiving it under the site domain
  // applies it to the site host instead: max-age=0 unpins the site,
  // a shorter backend value silently halves the pin, and an
  // includeSubDomains/preload value over-pins subdomains the site
  // never chose — under the public 300 s cache where that applies,
  // and card stored it in the edge cache and 24 h stale copy. No
  // surface here has a legitimate upstream HSTS; strip it with the
  // same unconditional discipline as set-cookie/refresh/clear-site-data.
  out.delete("strict-transport-security");
  // 1230: Cross-Origin-Resource-Policy is the embedding channel the
  // strips above did not close — these surfaces exist to be consumed
  // cross-origin (the widget script pasted into other sites, the card
  // image hotlinked/shared, the embed document), but an upstream
  // same-origin/same-site value (a common server default, meant for
  // the backend's own host) passed through untouched, and a browser
  // loading the widget script or card image no-cors from another
  // origin blocks the load outright — the embed breaks on exactly
  // the sites it was pasted into. Under the public 300 s cache where
  // that applies, and card stored it in the edge cache and 24 h
  // stale copy. No surface here has a legitimate upstream CORP
  // (reading stays governed by CORS/SOP and the x-api-key gate);
  // strip it with the same unconditional discipline as
  // set-cookie/refresh/clear-site-data/strict-transport-security.
  out.delete("cross-origin-resource-policy");
  // 1240: framing is the channel the strips above did not close —
  // the embed document exists to be iframed by third-party sites
  // (the widget page hands out exactly that snippet), but an
  // upstream X-Frame-Options DENY/SAMEORIGIN or CSP frame-ancestors
  // 'none'/'self' (common server defaults, meant for the backend's
  // own host) passed through untouched, and the browser refuses to
  // frame the embed on exactly the sites it was pasted into. The
  // site's own framing policy in public/_headers covers static
  // assets only — Pages does not apply _headers to Function
  // responses — so the upstream value was the only one served here.
  // Under the public 300 s cache where that applies, and card
  // stored it in the edge cache and 24 h stale copy. Strip
  // X-Frame-Options unconditionally like the headers above, and
  // remove only the frame-ancestors directive from an upstream CSP:
  // the rest of that policy is the backend's document policy and
  // stays (deleting the whole CSP is a wider policy decision).
  out.delete("x-frame-options");
  const upstreamCsp = out.get("content-security-policy");
  if (upstreamCsp && /(^|[;,\s])frame-ancestors(\s|;|,|$)/i.test(upstreamCsp)) {
    const cleanedCsp = upstreamCsp.split(",").map((policy) => policy.split(";").map((d) => d.trim())
      .filter((d) => d && !/^frame-ancestors(\s|$)/i.test(d)).join("; ")).filter(Boolean).join(", ");
    if (cleanedCsp) out.set("content-security-policy", cleanedCsp);
    else out.delete("content-security-policy");
  }
  // 1250: download/isolation is the channel the strips above did
  // not close — an upstream Content-Disposition: attachment turns
  // the embed/card document into a download instead of the framed/
  // shared page it exists to be, upstream Cross-Origin-Opener-
  // Policy/Cross-Origin-Embedder-Policy values meant for the
  // backend's own host isolate this document (COEP require-corp
  // blocks its subresources that carry no CORP), and an upstream
  // Permissions-Policy arbitrarily disables (or permits) browser
  // features here. The site's own Permissions-Policy in
  // public/_headers covers static assets only — Pages does not
  // apply _headers to Function responses — so the upstream value
  // was the only one served here. Under the public 300 s cache
  // where that applies, and card stored it in the edge cache and
  // 24 h stale copy. No surface here is a download and none has a
  // legitimate upstream isolation/feature policy; strip all four
  // unconditionally like the headers above. Setting the site's
  // own COOP/COEP/Permissions-Policy on Functions is a wider
  // owner policy decision, not bundled here.
  out.delete("content-disposition");
  out.delete("cross-origin-opener-policy");
  out.delete("cross-origin-embedder-policy");
  out.delete("permissions-policy");
  // Cache-metadata strips (the openapi 157 / mcp discipline this proxy
  // missed): the body below is buffered decoded, so an upstream
  // content-encoding no longer describes it — served (and edge-cached,
  // and kept as the 24 h stale copy) verbatim, a browser/crawler
  // gunzips a plain PNG/HTML document and the card breaks. Expires/Age
  // rode along the same way: an upstream Age past the 300 s max-age
  // makes the fresh copy stale on arrival. Vary is not stripped here:
  // it is overwritten below with this Function's own Accept/UA split.
  // Cache-Control itself is untouched (variant policy below).
  out.delete("expires");
  out.delete("age");
  out.delete("content-encoding");
  if (variant === "img" && res.status === 200) {
    out.set("cache-control", "public, max-age=300, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400");
  } else if (variant === "img" && res.status === 404) {
    out.set("cache-control", "public, max-age=600");
  } else if (variant === "img" && [429, 502, 503].includes(res.status)) {
    out.set("cache-control", "public, max-age=60");
    if (!out.has("retry-after")) out.set("retry-after", "120");
  } else if (res.status === 200) {
    // html/share 200: same shared-cache policy as the sibling proxies
    // (pinned when upstream sent none, upstream max-age respected as
    // s-maxage too, untouched when upstream forbade shared caching).
    const shared = sharedCacheControl(out.get("cache-control"));
    if (shared) out.set("cache-control", shared);
  } else if (res.status !== 200) {
    // html/share errors are not the img variant's deliberate negative
    // caching: never pin them in a public cache for 5 minutes. 0315:
    // forced, not absent-only — an upstream error carrying its own
    // public cache-control used to ride it unchanged.
    out.set("cache-control", "no-store");
  }
  // The img/html split is Accept negotiation; without Vary a CDN in front
  // of this Function can serve the PNG to a browser (or HTML to an image
  // fetcher) from the same URL. Share documents also split on UA.
  out.set("vary", isShareCrawler ? "Accept, User-Agent" : "Accept");
  // 0305: null-body statuses (204/205/304) throw in the Response
  // constructor on the proxied stream (0218 fixed mcp/v1 only).
  const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
  if (nullBody || request.method === "HEAD")
    return new Response(null, { status: res.status, headers: out });
  // 155: the upstream body was streamed through unbounded — into the
  // public cache, the edge cache and (img) the 24 h stale copy, so a
  // buggy or compromised upstream answering megabytes of PNG/HTML
  // (or an endless chunked body) poisoned every cache layer at once
  // and the stale copy then served it for a day. Buffer with the
  // variant's hard cap instead (the widget/embed discipline): a
  // declared length over the cap is refused unread, a streamed body
  // is cancelled the chunk it crosses, and either — like a
  // mid-stream failure — answers in the variant's existing upstream-
  // error shape (img: the stale copy if one exists, else the brief-
  // cacheable 502; html/share: no-store 502) and is never cached.
  const upstreamError = async () => {
    if (variant === "img") {
      const stale = await staleFallback();
      if (stale) return stale;
      return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
        status: 502,
        headers: { "content-type": "application/json", "cache-control": "public, max-age=60", "retry-after": "120" },
      });
    }
    return new Response(JSON.stringify({ error: "card upstream unavailable" }), {
      status: 502,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  };
  const declared = Number(out.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    try { await res.body?.cancel(); } catch { /* already closed */ }
    return upstreamError();
  }
  let body = null;
  if (res.body) {
    const chunks = [];
    let total = 0;
    try {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BODY) {
          try { await reader.cancel(); } catch { /* already closed */ }
          return upstreamError();
        }
        chunks.push(value);
      }
    } catch {
      return upstreamError();
    }
    body = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { body.set(c, off); off += c.byteLength; }
    out.set("content-length", String(total));
  }
  const response = new Response(body, { status: res.status, headers: out });
  // Never edge-store a 200 whose final policy forbids shared caching
  // (an upstream private/no-store html/share document used to enter
  // the edge cache here despite its own header).
  const finalCc = (out.get("cache-control") || "").toLowerCase();
  if (cache && res.status === 200 && !/(^|,)\s*(private|no-store|no-cache)\b/.test(finalCc)) {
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
