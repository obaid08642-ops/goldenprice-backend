// Edge fresh-price injection middleware (Phase 2 slice D).
// See _lib/edge-fresh.js for the design and docs/edge-fresh.md for the
// owner deploy steps (zone cache rule + budget watch + kill switch).
//
// Contract: same content for bots and humans (no cloaking), fail-open to
// baked HTML on any error, kill switch env.EDGE_FRESH="off".
import { injectFresh, isInjectablePath, loadSnapshot } from "./_lib/edge-fresh.js";

export async function onRequest(context) {
  const { request, env, next } = context;
  let response = null;
  try {
    if (env?.EDGE_FRESH === "off") return next();
    if (request.method !== "GET" && request.method !== "HEAD") return next();
    const url = new URL(request.url);
    // Phase 8 indexing audit: uppercase and duplicate-slash variants
    // served 404/200-duplicate (GSC 404 + duplicate-canonical buckets).
    // Page routes are lowercase single-slash; one 301 to canonical.
    // Static assets are NOT: Astro emits case-sensitive hashed filenames
    // (/_astro/AssetPage...BdIlS287.js), and lowercasing them 301'd every
    // script/style to a lowercase name that 404s (live both domains
    // 2027-01-01). Assets keep their case; only duplicate slashes
    // collapse. .html stays a page route and still canonicalizes.
    const collapsed = url.pathname.replace(/\/{2,}/g, "/");
    const lastSeg = collapsed.split("/").pop() || "";
    const isStaticAsset = collapsed.startsWith("/_astro/")
      || (/\.[A-Za-z0-9]+$/.test(lastSeg) && !/\.html?$/i.test(lastSeg));
    const canonicalPath = isStaticAsset ? collapsed : collapsed.toLowerCase();
    if (canonicalPath !== url.pathname) {
      url.pathname = canonicalPath;
      return Response.redirect(url.toString(), 301);
    }
    if (!isInjectablePath(url.pathname)) return next();
    // Query variants (?q= search etc.) are the same baked document;
    // injecting them too keeps one canonical fresh figure everywhere.
    const [res, snap] = await Promise.all([
      next(),
      loadSnapshot(env ?? {}, { waitUntil: context.waitUntil?.bind(context) }),
    ]);
    response = res;
    if (!snap || response.status !== 200) return response;
    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html")) return response;
    const out = injectFresh(response, snap);
    // Injected HTML is minutes-fresh, not 15-minutes-fresh: shorten the
    // shared-cache window so the next revalidation re-injects, keep
    // stale-if-error long so an origin/Pages hiccup still serves a page.
    // Browsers keep max-age=0 (revalidate), exactly as _headers set.
    const headers = new Headers(out.headers);
    headers.set("cache-control", "public, max-age=0, s-maxage=60, stale-if-error=86400");
    headers.set("x-edge-fresh", "1");
    if (snap.updated) headers.set("x-snapshot-age-sec", String(Math.max(0, Math.round((Date.now()-snap.updated)/1000))));
    // Body is transformed: validators/length of the baked form no longer
    // describe it. ETag dropped rather than risk a 304 for stale price.
    headers.delete("content-length");
    headers.delete("etag");
    return new Response(request.method === "HEAD" ? null : out.body, {
      status: out.status, statusText: out.statusText, headers,
    });
  } catch {
    // Fail open: baked HTML is always a correct, if older, page.
    if (response) return response;
    try { return await next(); } catch { return new Response("upstream unavailable", { status: 502 }); }
  }
}
