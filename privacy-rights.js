// Privacy rights tooling (Phase 6 slice A, audit 09 L-2/L-3/L-4/L-7):
// deletion + export requests with email-ownership verification, admin
// execution, identifier-based deletion for non-email data (push/telegram),
// a proof-of-completion log, and retention-schedule enforcement.
//
// Identity model: there are no accounts. Email-linked records (API clients,
// legacy keys, email alerts, contact messages) are proven by a one-time
// token mailed to that address. Push tokens / web-push endpoints / Telegram
// chat ids are not email-linked, so those are deleted by identifier via the
// admin endpoint (the device itself can also unsubscribe / turn alerts off).
//
// Completed requests are anonymised in place (email -> sha256 hash, summary
// counts only): the row remains as proof of completion and as the deletion
// log a database restore must replay, without retaining the personal data.
import crypto from "node:crypto";

export const RETENTION = {
  contactMessagesDays: 730, // 24 months, then deleted (incl. sender IP)
  alertsDays: 90, // email/push/telegram/native alerts: fired or expired
  pushTokenIdleDays: 180, // native token not refreshed
  pushSubscriptionIdleDays: 180, // web-push subscription not refreshed
  apiUsageDays: 730, // per-day usage totals per client
  privacyPendingDays: 30, // unverified privacy request
  pageHitsDays: 180, // existing daily counter (monthly rollup kept)
};

export const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const timingEq = (a, b) => {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

export const PRIVACY_DDL = `
CREATE TABLE IF NOT EXISTS privacy_requests (
  id BIGSERIAL PRIMARY KEY,
  email TEXT,
  email_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('delete','export')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','verified','completed','rejected')),
  token_hash TEXT,
  summary JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ)`;

export async function ensurePrivacyTable(sql) {
  if (!sql) return false;
  await sql`CREATE TABLE IF NOT EXISTS privacy_requests (
    id BIGSERIAL PRIMARY KEY, email TEXT, email_hash TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('delete','export')),
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','verified','completed','rejected')),
    token_hash TEXT, summary JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    verified_at TIMESTAMPTZ, completed_at TIMESTAMPTZ)`;
  return true;
}

const maskKey = (k) => (k ? `…${String(k).slice(-4)}` : null);

// Everything email-linked we hold, for export. Secrets are masked: an export
// must never become a credential leak (API key / status token / alert token).
export async function exportByEmail(sql, email) {
  const e = String(email || "").trim().toLowerCase();
  const clients = await sql`SELECT id, email, purpose, requested_plan, requested_scopes,
      status, plan, scopes, api_key_prefix, created_at, approved_at, expires_at, provider
    FROM api_clients WHERE lower(email) = ${e} ORDER BY id`;
  const usage = clients.length
    ? await sql`SELECT day, client_id, hits, credits, bytes FROM api_hits
        WHERE client_id = ANY(${clients.map((c) => c.id)}::int[]) ORDER BY day`
    : [];
  const legacyKeys = await sql`SELECT email, purpose, created_at, disabled, (key_hash IS NOT NULL OR key IS NOT NULL) AS has_key
    FROM api_keys WHERE lower(email) = ${e}`;
  const alerts = await sql`SELECT id, email, sym, dir, target, label, lang, created_at, fired_at
    FROM alerts WHERE lower(email) = ${e} ORDER BY id`;
  const contact = await sql`SELECT id, ts, name, email, message, ip
    FROM contact_messages WHERE lower(email) = ${e} ORDER BY id`;
  // Newsletter subscriptions are email-linked too (post-956 audit: they
  // were in neither export nor delete, so a completed deletion left the
  // address subscribed). Token is a credential: never exported.
  const subscriptions = await sql`SELECT id, email, kind, lang, confirmed_at, unsubscribed_at, created_at
    FROM email_subscriptions WHERE lower(email) = ${e} ORDER BY id`;
  // Invoices carry the email + amounts (the customer's own billing
  // records) and webhook alerts their endpoint URLs; both were missing
  // from export. The webhook secret is a credential: never selected.
  const invoices = await sql`SELECT number, kind, plan, period, amount, currency, net, vat, issued_at
    FROM invoices WHERE lower(email) = ${e} ORDER BY id`;
  const webhookAlerts = clients.length
    ? await sql`SELECT id, url, sym, dir, target, repeat, active, created_at
        FROM webhook_alerts WHERE client_id = ANY(${clients.map((c) => c.id)}::int[]) ORDER BY id`
    : [];
  // Email suppression (bounce/complaint/unsubscribe) is email-linked
  // data too (post-962 audit): it was in neither export nor delete.
  // Export discloses it; delete RETAINS it deliberately — erasing a
  // suppression would re-enable mail the address refused/bounced,
  // which is the opposite of the data subject's instruction.
  const emailSuppressions = await sql`SELECT email, reason, source, created_at
    FROM email_suppressions WHERE lower(email) = ${e}`;
  return {
    exportedAt: new Date().toISOString(),
    email: e,
    apiClients: clients.map(({ api_key, api_key_hash, prev_api_key_hash, status_token, status_token_hash, ...c }) => ({ ...c, apiKeyMasked: c.api_key_prefix ? c.api_key_prefix + '…' : maskKey(api_key) })), // hashed at rest: prefix only, secrets stripped
    apiUsageDaily: usage,
    legacyApiKeys: legacyKeys.map(({ key, key_hash, ...k }) => ({ ...k, keyMasked: maskKey(key) || (k.has_key ? '…' : null) })), // hashed at rest
    priceAlerts: alerts,
    contactMessages: contact,
    emailSubscriptions: subscriptions,
    invoices,
    emailSuppressions,
    webhookAlerts: webhookAlerts.map(({ secret, ...w }) => w),
    notEmailLinked:
      "Push tokens, web-push subscriptions and Telegram alert chat ids are not linked to an email address and cannot be exported by email; they contain only a device/chat identifier plus alert settings and language/country.",
  };
}

// Delete everything email-linked. Payment ledger rows are kept for legal /
// accounting duties but unlinked from the client (client_id -> NULL); the
// providers' own records are theirs to delete. Returns counts only.
export async function deleteByEmail(sql, email) {
  const e = String(email || "").trim().toLowerCase();
  const clients = await sql`SELECT id FROM api_clients WHERE lower(email) = ${e}`;
  const ids = clients.map((c) => c.id);
  let usage = 0, paymentsUnlinked = 0, webhookAlerts = 0, retentionEvents = 0;
  if (ids.length) {
    usage = (await sql`DELETE FROM api_hits WHERE client_id = ANY(${ids}::int[]) RETURNING 1`).length;
    paymentsUnlinked = (await sql`UPDATE payment_events SET client_id = NULL
      WHERE client_id = ANY(${ids}::int[]) RETURNING 1`).length;
    // Explicit, not just the FK cascade, so the completion summary
    // counts them; retention dedupe rows are client-linked too.
    webhookAlerts = (await sql`DELETE FROM webhook_alerts
      WHERE client_id = ANY(${ids}::int[]) RETURNING 1`).length;
    retentionEvents = (await sql`DELETE FROM retention_events
      WHERE client_id = ANY(${ids}::int[]) RETURNING 1`).length;
  }
  // Invoices are accounting records: keep number/amounts, strip the
  // identity (email + client link), like the payment ledger unlink.
  const invoicesAnonymized = (await sql`UPDATE invoices SET email = NULL, client_id = NULL
    WHERE lower(email) = ${e} RETURNING 1`).length;
  const apiClients = (await sql`DELETE FROM api_clients WHERE lower(email) = ${e} RETURNING 1`).length;
  const legacyKeys = (await sql`DELETE FROM api_keys WHERE lower(email) = ${e} RETURNING 1`).length;
  const alerts = (await sql`DELETE FROM alerts WHERE lower(email) = ${e} RETURNING 1`).length;
  const contact = (await sql`DELETE FROM contact_messages WHERE lower(email) = ${e} RETURNING 1`).length;
  const subscriptions = (await sql`DELETE FROM email_subscriptions WHERE lower(email) = ${e} RETURNING 1`).length;
  // Other privacy requests for this address still hold the plaintext
  // email + a live token (post-962 audit): a completed deletion left
  // them behind. Anonymise + close every non-completed one; the
  // executing request itself is completed/anonymised by the caller.
  // email_suppressions is retained on purpose (see exportByEmail).
  const privacyRequestsAnonymized = (await sql`UPDATE privacy_requests
    SET email = NULL, token_hash = NULL,
        status = CASE WHEN status IN ('pending', 'verified') THEN 'rejected' ELSE status END
    WHERE lower(email) = ${e} AND status <> 'completed' RETURNING 1`).length;
  return { apiClients, apiUsageDays: usage, legacyApiKeys: legacyKeys, priceAlerts: alerts,
    contactMessages: contact, emailSubscriptions: subscriptions, paymentEventsUnlinked: paymentsUnlinked,
    invoicesAnonymized, webhookAlerts, retentionEvents, privacyRequestsAnonymized,
    emailSuppressionRetained: true };
}

// Identifier-based deletion for data with no email link.
export async function deleteByIdentifier(sql, kind, value) {
  const v = String(value || "").trim();
  if (!v) return null;
  if (kind === "push_token") {
    const native = (await sql`DELETE FROM native_alerts WHERE token = ${v} RETURNING 1`).length;
    const tokens = (await sql`DELETE FROM push_tokens WHERE token = ${v} RETURNING 1`).length;
    return { pushTokens: tokens, nativeAlerts: native };
  }
  if (kind === "web_push_endpoint") {
    const alerts = (await sql`DELETE FROM push_alerts WHERE endpoint = ${v} RETURNING 1`).length;
    const subs = (await sql`DELETE FROM push_subscriptions WHERE endpoint = ${v} RETURNING 1`).length;
    return { pushSubscriptions: subs, pushAlerts: alerts };
  }
  if (kind === "tg_chat") {
    const id = Number(v);
    if (!Number.isSafeInteger(id)) return null;
    const alerts = (await sql`DELETE FROM tg_alerts WHERE chat_id = ${id} RETURNING 1`).length;
    const local = (await sql`DELETE FROM tg_local_alerts WHERE chat_id = ${id} RETURNING 1`).length;
    return { tgAlerts: alerts, tgLocalAlerts: local };
  }
  return null;
}

// Retention enforcement (audit L-4). Runs inside the existing 6-hourly
// pruneTicks job; every statement is bounded by an age predicate and returns
// counts so the job can log what it removed. Never touches price history,
// payment ledger, admin passkeys, or aggregate page-hit rollups.
export async function runRetention(sql, r = RETENTION) {
  if (!sql) return null;
  const out = {};
  out.contactMessages = (await sql`DELETE FROM contact_messages
    WHERE ts < now() - (${r.contactMessagesDays}::int * interval '1 day') RETURNING 1`).length;
  out.emailAlerts = (await sql`DELETE FROM alerts
    WHERE created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  out.pushAlerts = (await sql`DELETE FROM push_alerts
    WHERE created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  out.nativeAlerts = (await sql`DELETE FROM native_alerts
    WHERE created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  out.tgAlerts = (await sql`DELETE FROM tg_alerts
    WHERE created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  out.tgLocalAlerts = (await sql`DELETE FROM tg_local_alerts
    WHERE NOT active AND created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  out.pushSubscriptions = (await sql`DELETE FROM push_subscriptions
    WHERE updated_at < now() - (${r.pushSubscriptionIdleDays}::int * interval '1 day') RETURNING 1`).length;
  out.pushTokens = (await sql`DELETE FROM push_tokens
    WHERE updated_at < now() - (${r.pushTokenIdleDays}::int * interval '1 day') RETURNING 1`).length;
  out.apiUsageDays = (await sql`DELETE FROM api_hits
    WHERE day < CURRENT_DATE - ${r.apiUsageDays}::int RETURNING 1`).length;
  // Verified-but-never-executed requests too (post-962 audit): their
  // token expires at 30 days (verifiedRow), but the row — plaintext
  // email included — was exempt from retention forever.
  out.privacyPending = (await sql`DELETE FROM privacy_requests
    WHERE status IN ('pending', 'verified') AND created_at < now() - (${r.privacyPendingDays}::int * interval '1 day') RETURNING 1`).length;
  // Webhook delivery log had no retention at all: one row per delivery
  // (incl. every test ping) grew unbounded. Same 90-day alert window.
  out.webhookDeliveries = (await sql`DELETE FROM webhook_deliveries
    WHERE created_at < now() - (${r.alertsDays}::int * interval '1 day') RETURNING 1`).length;
  return out;
}

async function completeRequest(sql, row, summary) {
  await sql`UPDATE privacy_requests SET status = 'completed', email = NULL,
    token_hash = NULL, summary = ${JSON.stringify(summary)}::jsonb, completed_at = now()
    WHERE id = ${row.id}`;
}

export function mountPrivacyRights({ app, sql, okAdmin, okAdminPost, limited, clientIp, sendMail, clean, EMAIL_RE }) {
  const unavailable = (res) => res.status(503).json({ ok: false, error: "storage unavailable" });

  // User request flow. Always answers generically (no account enumeration):
  // the only signal goes to the mailbox itself, as a verification token.
  app.post("/api/privacy/request", async (req, res) => {
    if (!sql) return unavailable(res);
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // honeypot
    if (limited(clientIp(req), "privacy", 5, 3600 * 1000))
      return res.status(429).json({ ok: false, error: "too many requests" });
    const email = clean(b.email, 200).toLowerCase();
    const kind = b.kind === "export" ? "export" : b.kind === "delete" ? "delete" : "";
    if (!EMAIL_RE.test(email) || !kind) return res.status(400).json({ ok: false, error: "invalid input" });
    await ensurePrivacyTable(sql);
    const token = crypto.randomBytes(24).toString("hex");
    const rows = await sql`INSERT INTO privacy_requests (email, email_hash, kind, token_hash)
      VALUES (${email}, ${sha256(email)}, ${kind}, ${sha256(token)}) RETURNING id`;
    const id = rows[0].id;
    sendMail(email,
      kind === "delete" ? "Radar Price: confirm data deletion" : "Radar Price: confirm data export",
      `You (or someone using this address) asked Radar Price to ${kind === "delete" ? "delete" : "export"} the data linked to this email.\n\n` +
      `Request ID: ${id}\nConfirmation code: ${token}\n\n` +
      `Enter both on the data-deletion page within 30 days to confirm. If you did not ask for this, ignore this email — nothing happens without the code.`
    ).catch(() => {});
    res.json({ ok: true, message: "If that address has data with us, a confirmation code was sent to it." });
  });

  async function verifiedRow(id, token) {
    const rows = await sql`SELECT * FROM privacy_requests WHERE id = ${Number(id) || 0}`;
    const row = rows[0];
    if (!row || row.status === "completed" || row.status === "rejected") return null;
    // The confirmation email promises 30 days; the token itself never
    // expired (only pending-row retention eventually removed it, and a
    // verified row was exempt from that). Enforce the promised window.
    const createdMs = row.created_at ? new Date(row.created_at).getTime() : NaN;
    if (!Number.isFinite(createdMs) || Date.now() - createdMs > 30 * 864e5) return null;
    if (!timingEq(sha256(String(token || "")), row.token_hash || "")) return null;
    if (row.status === "pending") {
      await sql`UPDATE privacy_requests SET status = 'verified', verified_at = now() WHERE id = ${row.id}`;
      row.status = "verified";
    }
    return row;
  }

  // Self-serve execution after email proof: export returns the data,
  // deletion executes and returns the counts summary (the confirmation).
  app.post("/api/privacy/execute", async (req, res) => {
    if (!sql) return unavailable(res);
    if (limited(clientIp(req), "privacy-exec", 10, 3600 * 1000))
      return res.status(429).json({ ok: false, error: "too many requests" });
    await ensurePrivacyTable(sql);
    const row = await verifiedRow(req.body?.id, req.body?.token);
    if (!row) return res.status(403).json({ ok: false, error: "invalid or expired confirmation" });
    if (row.kind === "export") {
      const data = await exportByEmail(sql, row.email);
      await completeRequest(sql, row, { exported: true });
      return res.json({ ok: true, kind: "export", data });
    }
    const summary = await deleteByEmail(sql, row.email);
    await completeRequest(sql, row, summary);
    sendMail(row.email, "Radar Price: your data was deleted",
      `Your deletion request #${row.id} is complete. Deleted: ${JSON.stringify(summary)}.\n` +
      `Payment-provider records (PayPal/NOWPayments) are kept by those providers under their own policies; our payment ledger rows were unlinked from your identity.`).catch(() => {});
    res.json({ ok: true, kind: "delete", summary });
  });

  // Admin execution: list, execute a verified (or manually verified by
  // correspondence) request, reject, and identifier-based deletion.
  app.get("/api/admin/privacy/requests", async (req, res) => {
    if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return unavailable(res);
    await ensurePrivacyTable(sql);
    const rows = await sql`SELECT id, email, kind, status, summary, created_at, verified_at, completed_at
      FROM privacy_requests ORDER BY id DESC LIMIT 100`;
    res.json({ ok: true, requests: rows, retention: RETENTION });
  });

  app.post("/api/admin/privacy/execute", async (req, res) => {
    if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return unavailable(res);
    await ensurePrivacyTable(sql);
    const rows = await sql`SELECT * FROM privacy_requests WHERE id = ${Number(req.body?.id) || 0}`;
    const row = rows[0];
    if (!row || row.status === "completed" || row.status === "rejected")
      return res.status(404).json({ ok: false, error: "request not actionable" });
    if (row.kind === "export") {
      const data = await exportByEmail(sql, row.email);
      await completeRequest(sql, row, { exported: true, via: "admin" });
      return res.json({ ok: true, kind: "export", data });
    }
    const summary = await deleteByEmail(sql, row.email);
    await completeRequest(sql, row, { ...summary, via: "admin" });
    res.json({ ok: true, kind: "delete", summary });
  });

  app.post("/api/admin/privacy/reject", async (req, res) => {
    if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return unavailable(res);
    await ensurePrivacyTable(sql);
    const n = (await sql`UPDATE privacy_requests SET status = 'rejected', email = NULL, token_hash = NULL
      WHERE id = ${Number(req.body?.id) || 0} AND status IN ('pending','verified') RETURNING 1`).length;
    res.json({ ok: true, rejected: n });
  });

  app.post("/api/admin/privacy/delete-identifier", async (req, res) => {
    if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return unavailable(res);
    const summary = await deleteByIdentifier(sql, clean(req.body?.kind, 40), clean(req.body?.value, 600));
    if (!summary) return res.status(400).json({ ok: false, error: "unknown kind or value" });
    res.json({ ok: true, summary });
  });
}
