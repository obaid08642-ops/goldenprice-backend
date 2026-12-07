# Mirror-host redirects — zone Redirect Rules (replaces the Pages middleware)

**Status:** owner action in the Cloudflare dashboard. This document is the exact
spec for the two dashboard rules/steps that replace
`web/functions/_middleware.js`, which was removed because a root-level Pages
Function runs on **every** request (every page view, asset and crawler fetch on
both Pages projects) and burned the account's shared free Workers quota
(100,000 requests/day — exceeded on 2026-12-07).

Zone-level Redirect Rules are evaluated by Cloudflare's edge rules engine and
**do not consume Workers / Pages Functions quota at all.**

## Rule 1 — www → apex (the only rule to create)

Dashboard path: Cloudflare → select the **radarprice.org** zone → **Rules →
Redirect Rules → Create rule**.

| Field | Value |
|---|---|
| Rule name | `www to apex 301` |
| When incoming requests match | **Hostname** — operator **equals** — value `www.radarprice.org` |
| Then the settings are | **Dynamic redirect** |
| Target URL (expression) | `concat("https://radarprice.org", http.request.uri.path)` |
| Status code | **301** |
| Preserve query string | **ON (checked)** |
| Place at | First |

Effect: `https://www.radarprice.org/<any path>?<any query>` →
`https://radarprice.org/<same path>?<same query>`, 301, with zero Workers
invocations. This is exactly what the deleted middleware did for this host.

**Timing:** the rule can be created at any time — zone rules run before the
request reaches Pages, so once this rule exists the middleware stops seeing
www traffic even before its deletion deploys. Create it, verify (below), and
the code-side deletion can merge/deploy independently.

Verify after creating:

```
curl -sI https://www.radarprice.org/en/eg/gold/?a=1
# expect: HTTP/2 301, location: https://radarprice.org/en/eg/gold/?a=1
```

## Host 2 — goldenprice-backend.pages.dev: accepted trade-off (no rule possible)

`goldenprice-backend.pages.dev` belongs to Cloudflare's `pages.dev` domain,
**not** to the radarprice.org zone, so no zone Redirect Rule can intercept
requests to it. The middleware was the only mechanism that 301'd it, and it is
not worth 100k requests/day of quota.

**Accepted behaviour (the pre-middleware behaviour):** the pages.dev hostname
keeps serving the same build, and every page on it already declares the apex
as its canonical URL (`<link rel="canonical" href="https://radarprice.org/…">`,
plus apex hreflang). A canonical hint is a weaker signal than a 301, but it is
the signal search engines actually consolidate duplicate hosts on, and the
pages.dev host receives no intentional traffic or links — **SEO impact is
minimal**.

Optional later hardening (owner's choice, not required): revisit only if the
pages.dev host ever shows up in Search Console as a duplicate-discovery source.

Note: the world project was never in the middleware's mirror set —
`world.radarprice.org` and `radarprice-world.pages.dev` are unaffected either
way, and branch-preview hosts (`<branch>.goldenprice-backend.pages.dev`) keep
working exactly as before.

## Why this is safe

- The deleted middleware did nothing else: exact-host match on the two mirror
  hosts → 301 to apex; every other host passed straight through. No code,
  test, checker or build script in the repo depends on it (grep-verified at
  removal time).
- The remaining Pages Functions are all path-scoped and run only on their own
  routes: `api/card/[[path]].js`, `embed/[symbol].js`, `mcp.js`,
  `openapi.json.js`, `v1/[[path]].js`, `widget.js.js`. After this change,
  static page/asset traffic invokes **no** Function on either project, so
  Workers usage reflects only genuine dynamic-route traffic.
