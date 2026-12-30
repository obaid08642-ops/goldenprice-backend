# Instant free API key — owner flow (Phase 7)

## Decision
Free key = **automatic self-serve** (manual approval kills conversion),
protected; manual issuance stays available. Owner is notified on every
instant issuance and sees everything in the admin dashboard.

## User flow (automatic)
1. Developers page → email + scopes → `POST /api/keys`.
2. 6-digit code emailed (hash-only stored, 30 min expiry, 5 attempts).
3. Enter code → `POST /api/keys/verify` → key shown **once** on screen
   and emailed. Status check afterwards no longer reveals it.
4. If mail is unconfigured (no verified `MAIL_FROM`), request falls back
   to manual approval (`pending`) and owner is emailed.

## Protections
Honeypot; IP limits (5 key requests/day, 3/day per IP-hash in DB,
20/day per email domain); disposable-email block; canonical-email dedupe
(gmail dots/plus collapse, 1 active free key per inbox); code expiry +
attempt cap; global caps below. Revoke/suspend anytime in admin —
key cache clears immediately.

## Owner notification + dashboard
- Email to `ALERT_EMAIL` on every instant issuance (and manual-fallback
  requests). Requires `RESEND_API_KEY` + verified `MAIL_FROM` + `ALERT_EMAIL`.
- Admin → API clients: total subscribers, by plan, by status, usage
  30d per key (requests + credits), issued-via, budget line.
  Actions: approve / reject / suspend / revoke.

## Manual issuance (owner)
Admin → API clients → "Issue key manually": email + plan + optional days
+ "email key" checkbox → key created, emailed to the person, and shown
once to you. Uncheck email to copy/send it yourself.

## Cloudflare budget math (how many API subscribers?)
Workers/Functions free cap: **100,000 req/day account-wide**; operating
budget 80,000. Site+app edge functions (edge-fresh, md twins) reserve
20,000/day (`CF_SITE_APP_RESERVE_DAY`, tune from dashboard). Public
snapshot CDN reads are unmetered — website/app price polling does not
consume this. **Remaining for API subscribers: ~60,000 req/day**
(~1.8M/month).
- Typical: overview every 5 min = 288/day → ~208 subscribers;
  every 15 min → ~625; hourly → ~2,500. Mixed realistic: hundreds.
- Worst case free key: 10,500 credits/mo ÷ min 1 credit = 350 req/day
  sustained → safe active-free ceiling = 60,000/350 = **171**
  (`FREE_KEY_MAX_ACTIVE` override; daily issuance cap 50,
  `FREE_KEY_MAX_PER_DAY`). At cap, new free requests get an honest
  "temporarily full" message; paid plans stay open. Raise the cap
  consciously once real usage (dashboard) shows typical << worst case.
