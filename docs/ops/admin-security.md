# Admin security & secrets rotation runbook (Phase 6)

## What shipped in code
- **Audit log**: every non-GET `/api/admin/*` (success + failure) is
  hash-chained, persisted to `admin_audit` when DB is on, readable at
  `GET /api/admin/audit` (admin-gated). Bodies are never stored (keys
  only, secret-named keys redacted, `symbol` allowlisted).
- **MFA enforcement option**: `ADMIN_MFA_REQUIRED=1` makes mutations
  require a passkey-minted session; token alone is insufficient.
  Session mint + passkey register/login stay exempt for enrolment.
  **Enrol a passkey first, verify passkey login works, then enable.**
  Recovery if locked out: unset the env var on Render and restart.
- **Session hardening**: `SameSite=Strict`, `__Host-` cookie prefix on
  HTTPS, default TTL 7 days (`ADMIN_SESSION_TTL_DAYS`, hard cap 30),
  session kind (`token`/`mfa`) inside the MAC. Pre-Phase-6 cookies no
  longer verify — one re-login after deploy. Cross-site Origin /
  Sec-Fetch-Site on admin mutations is rejected (CSRF second wall).
- **Supply chain**: lockfiles now in all 6 npm packages (root, web,
  app, gateway, workers-parallel, clients/npm); Dependabot covers
  npm ×6 + github-actions + pip (clients/pypi). Action SHA pinning:
  `git apply docs/ops/action-pinning.patch` (workflow files cannot be
  pushed through the GitHub App channel — owner applies, then
  Dependabot maintains the pins). Also still pending from Phase 1:
  `phase1-workflows.patch` (CI test job) if not yet applied.

## Secrets rotation (owner, values never in chat)
Rotate on suspicion immediately; otherwise ADMIN_TOKEN + gateway/R2
keys every 6–12 months. Order matters — new value in place before old
is revoked wherever both can coexist.

| Secret | Where | Rotation effect / notes |
|---|---|---|
| `ADMIN_TOKEN` (Render) | Render env | Kills ALL admin sessions instantly (HMAC key). Re-login + passkeys keep working (public keys in DB). |
| `GATEWAY_SECRET` | Render + Worker (`wrangler secret put`) | Set both to the new value in the same window; key-sync/flush fail closed until they match. |
| R2 keys (`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`) | Render env + Cloudflare R2 token | Create new bucket-scoped token, swap env, restart, verify snapshot push in admin health, then delete old token. |
| `SNAPSHOT_SIGNING_SECRET` | Render (+ gateway verifier) | Rotate both sides together; old snapshots fail verify → last-good keeps serving until next push (15s). |
| DB URL / Neon password | Render env + Neon console | Rotate in Neon, update env, restart, verify `/api/admin/status` db:true. |
| `FCM_SERVICE_ACCOUNT_JSON` | Render env + Firebase console | New key in Firebase, swap, delete old key. |
| Payment/provider keys (PayPal, Resend, data APIs) | Render env + provider console | Create-new → swap → verify → revoke-old per provider. |
| VAPID keys | Render env | Rotating invalidates existing web-push subscriptions — announce/expect re-subscribe; do only on compromise. |

After any rotation: check `GET /api/admin/audit` for unfamiliar
actors/IPs, `POST /api/admin/session/revoke-all` if session theft is
suspected, and confirm health endpoints green.

## Owner steps
1. Apply `docs/ops/action-pinning.patch` (+ Phase 1 workflow patch if pending), commit via GitHub UI.
2. Enrol passkey (admin dashboard), test passkey login, then set `ADMIN_MFA_REQUIRED=1` on Render.
3. Optionally set `ADMIN_SESSION_TTL_DAYS` (1–30, default 7).
4. Verify audit: make one admin change, `GET /api/admin/audit` shows it hash-chained.
