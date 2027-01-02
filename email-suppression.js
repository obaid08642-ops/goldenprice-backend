// Phase 10: email bounce/complaint suppression + List-Unsubscribe.
// Resend webhooks (Svix-signed) report hard bounces + spam complaints;
// those addresses are suppressed so no further mail (alerts, newsletter,
// lifecycle, keys) is sent to them — protects sender reputation and the
// verified domain. sendMail (server.js) consults isSuppressed() before
// every send. List-Unsubscribe (RFC 8058 one-click) headers are attached
// to bulk-ish mail (newsletter/alerts/lifecycle) via sendMail opts.
import crypto from "node:crypto";

export const normalizeEmail = (e) => String(e || "").trim().toLowerCase();
export const SUPPRESS_EVENTS = { "email.bounced": "bounce", "email.complained": "complaint" };

/** Svix signature verify (Resend webhooks): secret whsec_<base64>,
 *  headers svix-id / svix-timestamp / svix-signature ("v1,<b64> ...").
 *  Signed content: `${id}.${timestamp}.${rawBody}`. 5-min replay window. */
export function verifySvix(secret, headers, rawBody, nowSec = Math.floor(Date.now() / 1000)) {
  if (!secret || !headers) return false;
  const id = headers["svix-id"], ts = headers["svix-timestamp"], sig = headers["svix-signature"];
  // Number("junk") is NaN and NaN > 300 is false: a non-numeric
  // timestamp used to sail through the replay window.
  if (!id || !sig || !/^\d+$/.test(String(ts || "")) ||
      Math.abs(nowSec - Number(ts)) > 300) return false;
  const key = Buffer.from(String(secret).replace(/^whsec_/, ""), "base64");
  const expected = crypto.createHmac("sha256", key).update(`${id}.${ts}.${rawBody}`).digest("base64");
  return String(sig).split(" ").some((part) => {
    const [version, v = ""] = part.split(",");
    if (version !== "v1") return false;
    const a = Buffer.from(v), b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}
/** Extract [{email, reason}] from a Resend webhook payload: data.to is
 *  an array, and suppressing only to[0] left every other bounced /
 *  complaining recipient mailable. */
export function suppressionsFromEvent(payload) {
  const reason = SUPPRESS_EVENTS[payload?.type];
  if (!reason) return [];
  // Soft/transient bounces must not permanently suppress a real inbox.
  const bounceType = String(payload?.data?.bounce?.type || "").toLowerCase();
  if (reason === "bounce" && bounceType && bounceType !== "permanent" && bounceType !== "hard") return [];
  const to = payload?.data?.to;
  const list = Array.isArray(to) ? to : [to];
  const out = [];
  for (const raw of list.slice(0, 50)) {
    const email = normalizeEmail(raw);
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !out.some((s) => s.email === email))
      out.push({ email, reason });
  }
  return out;
}
/** First suppression or null (legacy single-recipient shape). */
export function suppressionFromEvent(payload) {
  return suppressionsFromEvent(payload)[0] || null;
}

let tableReady = null;
export function ensureSuppressionTable(sql) {
  if (!sql) return Promise.resolve(false);
  tableReady ??= sql`CREATE TABLE IF NOT EXISTS email_suppressions (
      email TEXT PRIMARY KEY, reason TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'resend',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now())`
    .then(() => true, (e) => { tableReady = null; throw e; });
  return tableReady;
}
const cache = new Map(); // email -> expiry ms (suppressed) ; negative cached briefly
export async function isSuppressed(sql, email) {
  const e = normalizeEmail(email);
  if (!e || !sql) return false;
  const hit = cache.get(e);
  if (hit && hit.exp > Date.now()) return hit.v;
  try {
    await ensureSuppressionTable(sql);
    const r = await sql`SELECT 1 FROM email_suppressions WHERE email = ${e}`;
    const v = r.length > 0;
    if (cache.size > 5000) cache.clear();
    cache.set(e, { v, exp: Date.now() + (v ? 3600e3 : 60e3) });
    return v;
  } catch { return false; } // storage hiccup must not block transactional mail
}
export async function suppressEmail(sql, email, reason, source = "resend") {
  const e = normalizeEmail(email);
  await ensureSuppressionTable(sql);
  await sql`INSERT INTO email_suppressions (email, reason, source) VALUES (${e}, ${reason}, ${source})
    ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, source = EXCLUDED.source`;
  cache.set(e, { v: true, exp: Date.now() + 3600e3 });
  // Stop recurring sends at the source too.
  await sql`UPDATE email_subscriptions SET unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE lower(email) = ${e}`.catch(() => {});
  await sql`UPDATE alerts SET fired_at = COALESCE(fired_at, now()) WHERE lower(email) = ${e} AND fired_at IS NULL`.catch(() => {});
  return e;
}

/** Resend webhook + admin list. Raw body needed for Svix: server.js
 *  registers express.text for this path before JSON parsing. */
export function mountEmailSuppression({ app, sql, okAdmin, okAdminPost, expressText }) {
  app.post("/api/email/resend-webhook", expressText, async (req, res) => {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    const raw = typeof req.body === "string" ? req.body : "";
    if (!secret) return res.status(503).json({ ok: false, error: "webhook not configured" });
    if (!verifySvix(secret, req.headers, raw)) return res.status(401).json({ ok: false });
    let payload; try { payload = JSON.parse(raw); } catch { return res.status(400).json({ ok: false }); }
    const list = suppressionsFromEvent(payload);
    if (sql) for (const s of list)
      await suppressEmail(sql, s.email, s.reason).catch((e) => console.error("suppress", e.message));
    res.json({ ok: true, suppressed: list.length > 0, count: list.length });
  });
  app.get("/api/admin/email-suppressions", async (req, res) => {
    if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return res.status(503).json({ error: "storage unavailable" });
    await ensureSuppressionTable(sql).catch(() => {});
    const rows = await sql`SELECT email, reason, source, created_at FROM email_suppressions ORDER BY created_at DESC LIMIT 500`.catch(() => []);
    res.json({ count: rows.length, rows });
  });
  app.post("/api/admin/email-suppressions/remove", async (req, res) => {
    // Mutation: post gate (ADMIN_MFA_REQUIRED), like server.js admin POSTs.
    if (!(okAdminPost || okAdmin)(req)) return res.status(401).json({ error: "unauthorized" });
    if (!sql) return res.status(503).json({ error: "storage unavailable" });
    const e = normalizeEmail(req.body?.email);
    await sql`DELETE FROM email_suppressions WHERE email = ${e}`;
    cache.delete(e);
    res.json({ ok: true, removed: e });
  });
}
