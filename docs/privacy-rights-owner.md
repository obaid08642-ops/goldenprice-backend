# Privacy rights — owner / legal steps (Phase 6 slice A)

Implemented in code: deletion + export request flow with email-code
verification (`/api/privacy/request`, `/api/privacy/execute`), admin
execution (`/api/admin/privacy/*`), identifier deletion for push /
web-push / Telegram, anonymised proof-of-completion log
(`privacy_requests`), retention enforcement inside the 6-hourly prune job,
full storage inventory in the en/ar privacy + cookies pages.

## Retention schedule now enforced (owner to confirm periods)
- Contact messages, per-day API usage: 24 months
- Price alerts (email / web-push / app / Telegram): 90 days
- Push tokens, web-push subscriptions: 180 days idle
- Unverified privacy requests: 30 days
- Page-hit daily rows: 180 days (pre-existing), monthly rollup kept
- Payment ledger: kept, unlinked from identity on deletion

## Owner / legal steps still required
1. Confirm the retention periods above (legal advice for operating
   jurisdiction + EEA/US exposure); adjust `RETENTION` in
   `privacy-rights.js` if counsel says otherwise — policy text in
   en/ar dictionaries must change in the same commit.
2. Legal entity identity, jurisdiction, governing law, age policy in
   terms (audit L-5) — not invented in code.
3. The other 95 languages' privacy/cookies paragraphs still carry the
   pre-Phase-6 shorter inventory (paragraph counts unchanged for dict
   parity). They need a machine-translation + human/legal review pass
   from the new en/ar text before being claimed accurate.
4. Verify production mail actually sends (MAIL_FROM / Resend domain
   SPF/DKIM/DMARC): the verification code and deletion confirmation
   depend on it. Admin execution remains the fallback path.
5. On any database restore, replay completed `privacy_requests`
   (email_hash + summary) so deleted data is not resurrected.
6. Store Data Safety / App Privacy answers: re-derive from the new
   inventory (push token, alert settings, contact email/IP, API email,
   advertising ID only if AdMob ships).
7. Decide US-state posture beyond GPC (e.g. "Do Not Sell/Share" link);
   GPC + footer opt-out already implemented in Phase 3.
