# §7.4 — Search engine registration & sitemap submission status

Evidence date: 2026-12-07 (Phase 7 execution). "Verified" means an agent
fetched the state itself during this phase or the night it ran; console
states the agent cannot reach are marked owner-bound, never guessed.

## Google Search Console

- Property: `radarprice.org` is a **Domain property** — it covers the
  apex and every subdomain, including `world.radarprice.org`. No second
  property exists or is needed.
- Apex sitemap `https://radarprice.org/sitemap.xml`: submitted and
  discovered by Google (20,272 pages discovered at launch records).
- World sitemap `https://world.radarprice.org/sitemap.xml`: **owner-bound
  remainder** — it must be submitted once inside the same Domain
  property. The owner's first attempt on 2026-12-06 returned an error;
  the sitemap itself is valid (HTTP 200, well-formed index, 48 children)
  and Bing crawls the identical file successfully, so the retry is a
  console action, not a site fix.
- Agent access: none (no GSC credential connected). Performance and crawl
  stats remain owner-console data (§1.3 remainder).

## Bing Webmaster Tools

- **Closed agent-side.** The `custom.bing-webmaster` connector was
  connected by the owner and verified on 2026-12-07.
- `GetUserSites`: both `https://radarprice.org/` and
  `https://world.radarprice.org/` are present and **verified**
  (`IsVerified: true`). The Phase 0 note "Bing world host owner-pending"
  was stale — the host was already registered.
- `GetFeeds` (re-run during Phase 7): apex `sitemap.xml` — Status
  **Success**, 51 URLs (sitemap index); world `sitemap.xml` — Status
  **Success**, 40 URLs. Both sitemaps are submitted and crawling.
- Nothing owner-bound remains for Bing.

## Yandex Webmaster

- The apex host is registered (verification meta is live site-wide).
- **Owner-bound remainder:** add `world.radarprice.org` as a separate
  host and submit `https://world.radarprice.org/sitemap.xml`. Yandex
  treats hosts separately (unlike the GSC Domain property), and no
  Yandex connector exists — this is an account action in the owner's
  console.

## Baidu Search Resource Platform

- **Not pursued — owner decision, not recommended.** Registration and
  verification require a Chinese phone number, real-identity
  verification, and ICP licensing for full platform use (standing record
  since 2026-12-03). Chinese (`zh`) is published on the main host and
  Baiduspider is explicitly allowed in robots.txt, so Baidu can crawl
  without the console; the console adds reporting, not discoverability.

## Naver Search Advisor

- **Owner-bound, optional.** Korean (`ko`) is published on the main host
  and Naverbot is explicitly allowed in robots.txt. Registering the site
  in Naver Search Advisor is an account action in the owner's name; it
  adds KR console reporting. No agent-side step exists or is blocked.

## Engines needing no submission

- DuckDuckGo, Yahoo and Ecosia syndicate the Bing index — covered by the
  Bing submissions above.
- Brave and Seznam crawl independently; both bots are explicitly allowed
  in robots.txt (Seznambot is named; Bravebot crawls under the wildcard
  allow). No webmaster submission is required for either.
- AI search crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot
  and the rest of the 21 named agents) are governed by robots.txt, which
  allows all of them on both hosts. IndexNow (§7.5) is not assumed to
  feed any of them.
