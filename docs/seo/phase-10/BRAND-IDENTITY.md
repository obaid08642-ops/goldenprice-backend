# Brand identity — consistency audit (§10.4, gap 5.6)

Status: audited 2026-12-07 (Phase 10) against current main
(`795c0570`) and the live site. Rule from the plan: one consistent
brand name, logo, domain, organization record, social set, contact
and About page, with truthful sameAs — no fake profiles, no fake
knowledge-graph entries.

## Verified consistent (agent-side, no action needed)

| Element | State |
|---|---|
| Brand name | "Radar Price" / «رادار الأسعار» everywhere — the old GoldenPrice name survives only in infrastructure names (repo, Render service), never on a public surface (Phase 0 verified; spot re-checked in Base.astro brand rendering this phase) |
| Official domain | radarprice.org (apex) + world.radarprice.org; both serve the same brand and cross-link by language |
| Logo | `/logo.png` referenced by the Organization JSON-LD on every home page; single mark in the header across both hosts |
| Organization record | Organization JSON-LD on home pages: name, url, logo, sameAs = Telegram, WhatsApp, Wikidata Q142381375 (the true set only). Phase 8's staged delta adds the support contactPoint — merges with Phase 8 |
| Contact | support@radarprice.org is the single support address (legal pages, security.txt, Phase 8's contactPoint) |
| About page | `/{lang}/about/` ships in the legal page set (about / terms / privacy / disclaimer / cookies / contact) in every published language |
| Social accounts | Telegram channel + bot and the WhatsApp channel exist and are the sameAs set. No other network is claimed anywhere — nothing fabricated |

## Owner-bound remainder (named, unchanged from the audit)

1. **Wikidata Q142381375 — one wrong statement to delete**
   (gap 5.6, S, owner): the standalone statement P10241 → Q35127 is
   not ours. Deleting it needs the owner's Wikidata session.
2. **Social identity completion.** YouTube / X / LinkedIn / Facebook /
   Instagram accounts do not exist yet, so the social identity is
   incomplete by the plan's standard. Creating them is owner brand
   work (handles radarprice → radarpriceorg → getradarprice, in that
   order, per the pre-plan recommendation); the moment an account
   exists it joins the sameAs set and this audit's table — never
   before. Phase 11 owns the distribution side of whatever is
   created.
3. **Google Play presence** is consistent (the app is a remote shell
   of the same brand; MobileApplication JSON-LD with the real Play
   URL shipped in Phase 6's staged delta).

No code change was needed for §10.4 in this phase: every agent-side
element was already consistent, and the two open items are account
operations only the owner can perform.
