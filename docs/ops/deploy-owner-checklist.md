# Deploy & owner checklist — what deploys itself, what only Ahmed can do

Evidence from repo config (verified 2026-12-31). Merged ≠ live ≠ device-proven.

## Where things live

| Piece | Host | Evidence |
|---|---|---|
| Website apex `radarprice.org` + `world.radarprice.org` | Cloudflare Pages, two projects (`goldenprice-backend`, `radarprice-world`) | `.github/workflows/rebuild.yml`, `docs/launch-guide.md` |
| Backend/API/admin (`/admin.html`, `/api/admin/*`) | Render web service `goldenprice-backend` (Express serves `public/`) | `render.yaml`, `server.js` `express.static(public)` |
| API gateway `/v1/*` | Cloudflare Worker `radarprice-api-gateway` — **not deployed until owner steps** | `gateway/wrangler.toml` (KV id placeholder, R2 commented) |
| Snapshot distribution | Render → R2 push, **off until env set** | `docs/snapshot-push-owner.md`, `docs/env.md` |
| Database | Neon Postgres via `DATABASE_URL` | `render.yaml` (sync:false) |

Admin dashboard URL: `https://api.radarprice.org/admin.html` (Render origin behind the
api hostname). It is NOT on Cloudflare Pages. Login: `ADMIN_TOKEN` once → device
session cookie (default 7 days, `ADMIN_SESSION_TTL_DAYS` 1–30) → optional passkey;
`ADMIN_MFA_REQUIRED=1` forces passkey sessions for mutations.

## What auto-deploys on merge to main

1. **Website (Pages): NOT instant.** Automatic deployments are OFF on both Pages
   projects (build-quota decision). `.github/workflows/rebuild.yml` is the only
   routine trigger: hourly candidate slots, market-hours + 150-minute freshness
   gate, then POSTs both deploy hooks (`CF_DEPLOY_HOOK`, `CF_WORLD_DEPLOY_HOOK`
   GitHub secrets). So a merge goes live at the next fired slot (≤~2.5 h in
   market hours), or immediately via manual `workflow_dispatch` / Pages
   "Retry deployment". If a hook secret is missing, that project silently does
   not deploy (apex) / warns (world).
2. **Backend (Render):** `render.yaml` defines the service; whether merges
   auto-deploy depends on the Render dashboard setting (Auto-Deploy on/off,
   branch = main) — **not visible in repo, owner must confirm**:
   Render → `goldenprice-backend` → Settings → Build & Deploy → Auto-Deploy = Yes,
   branch `main`. If off: Manual Deploy → Deploy latest commit after each merge.
3. **Gateway Worker / R2 snapshot / AdMob / stores:** never auto-deploy. Owner steps below.

## Can Muse deploy?

No production deploy from here: no Cloudflare/Render console access, no secrets
(owner plants values himself, never in chat), GitHub App cannot push
`.github/workflows/*` (403 — workflow patches are owner-applied), and store /
payment / ad consoles require owner identity. Muse can: prepare code/PRs,
verify live URLs read-only, and give exact click paths (this file).

## Owner checklist (exact names, in order)

### A. Confirm auto-deploy (5 min)
- [ ] Render → `goldenprice-backend` → Settings: Auto-Deploy Yes, branch `main`;
      verify latest deploy commit = main HEAD after a merge.
- [ ] GitHub repo → Settings → Secrets → Actions: `CF_DEPLOY_HOOK` and
      `CF_WORLD_DEPLOY_HOOK` both exist (values from Pages → project →
      Settings → Builds & deployments → Deploy hooks).
- [ ] Cloudflare Pages both projects: production branch `main`, automatic
      deployments OFF (intended), build command/output as in launch-guide.

### B. Render env (plant values yourself; names only here)
- [ ] `API_PUBLIC_URL=https://api.radarprice.org`
- [ ] Mail: `RESEND_API_KEY`, verified `MAIL_FROM`, `ALERT_EMAIL`
      (Resend domain + DKIM/SPF/DMARC DNS in Cloudflare — `docs/email-auth-owner.md`).
      Until then instant API keys fall back to manual approval.
- [ ] Snapshot push: `SNAPSHOT_R2_BUCKET=radarprice-snapshot`,
      `SNAPSHOT_R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
      (+ optional `SNAPSHOT_SIGNING_SECRET`).
- [ ] `GATEWAY_SECRET` (same value as Worker secret).
- [ ] Observability: `LOG_FORMAT=json`, `OPS_ALERT_WEBHOOK_URL`,
      `ERROR_WEBHOOK_URL`.
- [ ] After passkey enrolment in admin dashboard + test login:
      `ADMIN_MFA_REQUIRED=1`.

### C. Cloudflare
- [ ] R2: create bucket `radarprice-snapshot` + 1-day lifecycle on `snapshot/`
      prefix + bucket-scoped API token (`docs/snapshot-push-owner.md`).
- [ ] KV: `npx wrangler kv namespace create KEYS`, paste id/preview_id into
      `gateway/wrangler.toml`, uncomment `[[r2_buckets]]` SNAPSHOT binding.
- [ ] Worker: `wrangler secret put GATEWAY_SECRET`, deploy shadow (no route),
      test with a real key, then enable route `api.radarprice.org/v1/*` +
      one WAF rate-limit rule. Rollback = delete route.
- [ ] Pages env both projects: `PUBLIC_SNAPSHOT_URL` + `SNAPSHOT_URL` =
      public snapshot URL; CSP `connect-src` for snapshot host; HTML cache
      rule for edge-fresh; snapshot/chart cache rules (`docs/edge-fresh.md`,
      `docs/snapshot-client.md`, runbook steps 4–6).
- [ ] DNS: `api.radarprice.org` proxied to Render custom domain
      (`docs/cloudflare-api-proxy.md`); www→apex redirect rule
      (`docs/ops/mirror-redirect-rules.md`).

### D. Consoles only owner can do
- [ ] Ad networks: create placements (exact list `docs/ADS-OWNER-PLACEMENTS.md`),
      paste unit ids, Funding Choices GDPR message published, written
      adult-category exclusion, exact ads.txt/app-ads.txt seller lines.
- [ ] AdMob Android app + banner unit only; Play Console ads declaration +
      data safety (`docs/ADMOB-ANDROID-OWNER.md`).
- [ ] Apple Developer ($99/yr), APNs .p8, Firebase iOS app +
      `GoogleService-Info.plist`, Xcode build/TestFlight (`docs/ios-launch.md`).
- [ ] PayPal billing plans per plan×period → `PAYPAL_PLAN_*` env + subscription
      webhooks; sandbox test before announcing (`docs/email-auth-owner.md`).
- [ ] GSC: submit apex + world sitemaps (separate properties), validate 404
      fix; Bing import from GSC (`docs/seo/phase8-indexing-audit.md`).
- [ ] Apply workflow patches manually (GitHub UI): Phase 1 workflows patch +
      `docs/ops/action-pinning.patch`.
- [ ] Upload/regenerate 3 binary app assets (icon/splash) — text channel limit;
      `app/scripts/generate-assets.py`.
- [ ] Backup schedule off-host + monthly restore drill (`docs/ops/backup-dr.md`).

## Verify after deploy (read-only, Muse can check)
`https://api.radarprice.org/api/health`, admin dashboard counts load,
snapshot age honest, Render egress <70% of 5 GB, Worker requests <80k/day.
