// Host canonicalisation for the Cloudflare Pages deployment.
//
// The same build is reachable on three hosts:
//   - radarprice.org                    (the canonical host — keep)
//   - www.radarprice.org                (full mirror — redirect to apex)
//   - goldenprice-backend.pages.dev     (the project's Pages hostname — redirect to apex)
//
// Those mirror copies already declare apex canonicals, but a 301 is a
// stronger, unambiguous signal than a canonical hint: any request that
// arrives on a mirror host is redirected to the identical path + query on
// the apex before anything is served.
//
// Exact-host matches only, on purpose:
//   - branch-preview hosts (<branch>.goldenprice-backend.pages.dev) keep working;
//   - world.radarprice.org and its own Pages hostname are NOT in the set, so
//     the world project (same codebase, second Pages project) is unaffected;
//   - the apex itself and every other host pass straight through.
const MIRRORS = new Set(["www.radarprice.org", "goldenprice-backend.pages.dev"]);

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (MIRRORS.has(url.hostname)) {
    url.hostname = "radarprice.org";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  return context.next();
}
