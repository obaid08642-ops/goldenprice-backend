# Email authentication + retention owner steps (Phase 6 slice C)

## Why mail was silently failing
The sender defaulted to `onboarding@resend.dev` (Resend sandbox). That
address only delivers to the Resend account owner's own inbox — API
keys, price alerts, renewal/dunning mail to customers vanished while
the code logged success. The sandbox fallback is now **removed**:
`sendMail` refuses to send until `MAIL_FROM` is a verified domain
(`MAIL_ALLOW_SANDBOX=1` re-enables it for local dev only).

## Owner steps — verified sending domain (one-time, ~15 min)
1. Resend dashboard → Domains → Add `radarprice.org` (or subdomain
   `mail.radarprice.org`, recommended so website DNS stays untouched).
2. Resend shows 3 DNS records; add them at the DNS host exactly:
   - **DKIM**: TXT `resend._domainkey` → value Resend gives (public key).
   - **SPF**: TXT on the sending subdomain → `v=spf1 include:amazonses.com ~all`
     (use the exact value Resend displays).
   - **MX** (bounce/feedback): as displayed by Resend.
3. **DMARC**: TXT `_dmarc.radarprice.org` →
   `v=DMARC1; p=none; rua=mailto:dmarc@radarprice.org; adkim=s; aspf=s`
   Start `p=none` for 2 weeks, read aggregate reports, then raise to
   `p=quarantine`, finally `p=reject`.
4. Wait for Resend "Verified", then set on Render:
   `MAIL_FROM=Radar Price <alerts@mail.radarprice.org>` (match domain).
   Never set `MAIL_ALLOW_SANDBOX` in production.
5. Test: create a price alert with a non-owner inbox → confirmation
   email must arrive (double opt-in), click → alert confirmed.

## Owner steps — auto-renew (PayPal Subscriptions)
1. PayPal dashboard → Subscriptions → create a billing plan per
   plan × period you want to offer (Starter/Pro/Business/Local ×
   monthly/annual). Annual price = 10 × monthly (two months free):
   Starter $70, Pro $190, Business $490, Local $490.
2. Plant plan IDs on Render (names only here, values are yours):
   `PAYPAL_PLAN_STARTER_MONTHLY`, `PAYPAL_PLAN_STARTER_ANNUAL`,
   `PAYPAL_PLAN_PRO_MONTHLY`, `PAYPAL_PLAN_PRO_ANNUAL`,
   `PAYPAL_PLAN_BUSINESS_MONTHLY`, `PAYPAL_PLAN_BUSINESS_ANNUAL`,
   `PAYPAL_PLAN_LOCAL_MONTHLY`, `PAYPAL_PLAN_LOCAL_ANNUAL`.
   Any missing combination simply offers one-off checkout instead.
3. PayPal webhook must subscribe to: `PAYMENT.CAPTURE.COMPLETED`,
   `PAYMENT.SALE.COMPLETED`, `BILLING.SUBSCRIPTION.PAYMENT.FAILED`,
   `BILLING.SUBSCRIPTION.SUSPENDED`, `BILLING.SUBSCRIPTION.CANCELLED`,
   `BILLING.SUBSCRIPTION.EXPIRED`, refunds/disputes (existing).
4. Sandbox-test one subscription end to end before announcing:
   subscribe → sale webhook extends 30/365 days → failed payment
   starts dunning email → cancel stops auto-renew, keeps paid time.

## What runs automatically after deploy
- Renewal reminders 7/3/1 days before expiry (manual payers),
  charge heads-up 7 days (auto-renew), dunning day 0/3/7 after a
  failed charge, churn-save 30%-off offer within 14 days after
  expiry. Sweep every 6h, deduped per client/kind/cycle.
  Kill switch: `RETENTION_SWEEP=off`.
- Churn-save endpoint `POST /api/billing/churn-save`
  (id + status token): pause +30d once/year, 30% discount,
  switch to annual, downgrade to free, cancel auto-renew.
- Double opt-in: newsletter (`/api/newsletter/subscribe|confirm|
  unsubscribe`) and email price alerts (confirm link before firing).
