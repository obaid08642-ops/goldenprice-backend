// Personal price alerts bound to a native app device token.
//
// Gap this closes (audit 2026-12-26): POST /api/push/register stores the
// Capacitor FCM/APNs token in push_tokens, but that token could only
// receive admin broadcasts (POST /api/admin/push/send). Personal
// threshold alerts existed only for web-push subscriptions
// (/api/push/alerts, endpoint+keys) and email, so a store-app user who
// set a price alert inside the shell had no native delivery path at
// all — checkPushAlerts() sends via webpush only.
//
// Pure validation + firing logic with every side effect injected (db
// rows in, send/markFired/prune callbacks out), so it is unit-testable
// without a database, FCM keys, or the server. Wired 2026-12-26: the
// table in db.js initDb, POST/GET/DELETE /api/push/native-alerts and
// the 5-minute firing pass in server.js next to checkPushAlerts(), and
// the Capacitor bell in web/src/scripts/live.ts + push.ts.
import crypto from "node:crypto";
import { tokenKindFor } from "./fcm-push.js";
import { isFcmSendable } from "./push-token-kind.js";
import { canSend } from "./notification-prefs.js";
import { staleWindowMs } from "./data-quality.js";
import { attemptDue, recordAttemptFailure, clearAttempts, MAX_SEND_ATTEMPTS } from "./alert-attempts.js";

export { MAX_SEND_ATTEMPTS };

export const NATIVE_ALERTS_DDL = `CREATE TABLE IF NOT EXISTS native_alerts (
  id BIGSERIAL PRIMARY KEY,
  token TEXT NOT NULL REFERENCES push_tokens(token) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  sym TEXT NOT NULL,
  dir TEXT NOT NULL CHECK (dir IN ('above','below')),
  target DOUBLE PRECISION NOT NULL CHECK (target > 0),
  label TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'en',
  cc TEXT NOT NULL DEFAULT '',
  fired_at TIMESTAMPTZ,
  crossed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS native_alerts_token_hash_idx ON native_alerts (token_hash);
CREATE INDEX IF NOT EXISTS native_alerts_active_idx ON native_alerts (sym) WHERE fired_at IS NULL;`;

export const MAX_NATIVE_ALERTS_PER_TOKEN = 10; // same cap as web-push alerts
// A latched crossing (see checkNativeAlerts) older than this is
// retired unsent: delivering "gold crossed X" a week later, after a
// long quiet-hours / alerts-off / config-outage deferral, is noise.
export const LATCH_MAX_AGE_MS = 7 * 24 * 3600 * 1000;

const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// The token itself never travels in a URL or a list response: list and
// delete key on its SHA-256, exactly like subHashOf(endpoint) for web
// push. Knowing the hash lets a device manage only its own alerts.
export const tokenHashOf = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

export const isTokenHash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);

// Token rotation: FCM/APNs rotate device tokens (reinstall, restore,
// Firebase refresh). Alerts are FK-bound to the old token, so without
// migration they orphan on a dead token — invisible in the new
// token's list, then cascade-deleted when the old token is pruned.
// The client reports its previous token on register; this validates
// the pair and returns the migration plan (server executes it:
// upsert new token, move alerts + token_hash, carry prefs, delete
// the old token row). Knowing the old token is the same credential
// that already manages its alerts, so no extra auth is invented;
// platform must match so an Android token cannot absorb iOS alerts.
export function rotationPlan({ token, previousToken, platform } = {}) {
  const to = typeof token === "string" ? token.trim() : "";
  const from = typeof previousToken === "string" ? previousToken.trim() : "";
  if (platform !== "ios" && platform !== "android") return null;
  if (to.length < 20 || to.length > 512) return null;
  if (from.length < 20 || from.length > 512) return null;
  if (from === to) return null;
  return { from, to, fromHash: tokenHashOf(from), toHash: tokenHashOf(to), platform };
}

// Mirrors the server contract push.ts already enforces client-side
// (token 20..512, platform ios|android) and /api/push/alerts
// (known sym, finite target > 0). Returns { ok, value } or
// { ok:false, error } — never a truncated token.
export function validateNativeAlert(body, bySym) {
  const b = body && typeof body === "object" ? body : {};
  const token = typeof b.token === "string" ? b.token.trim() : "";
  const platform = clean(b.platform, 10);
  const sym = clean(b.sym, 20).toUpperCase();
  const target = Number(b.target);
  if (token.length < 20 || token.length > 512) return { ok: false, error: "invalid token" };
  if (platform !== "ios" && platform !== "android") return { ok: false, error: "invalid platform" };
  const kind = tokenKindFor(platform, clean(b.tokenKind || b.kind, 10), token);
  if (!kind) return { ok: false, error: "invalid token kind" };
  if (!bySym || !bySym[sym]) return { ok: false, error: "invalid input" };
  if (!Number.isFinite(target) || target <= 0) return { ok: false, error: "invalid input" };
  return {
    ok: true,
    value: {
      token,
      tokenHash: tokenHashOf(token),
      platform,
      kind,
      sym,
      dir: b.dir === "below" ? "below" : "above",
      target,
      label: clean(b.label, 60),
      currency: clean(b.currency, 8).toUpperCase(),
      lang: clean(b.lang, 8) || "en",
      cc: clean(b.cc, 2).toUpperCase(),
    },
  };
}

export function crossed(dir, price, target) {
  if (typeof price !== "number" || !Number.isFinite(price)) return false;
  return dir === "above" ? price >= target : price <= target;
}

// Title/body reuse the exact ar/en strings checkPushAlerts() already
// sends for web push — no new translations are invented here; other
// languages fall back to English until their dictionary entry exists.
export function nativeAlertPayload(alert, name, url, badge) {
  const ar = alert.lang === "ar";
  const shown = alert.label || alert.target;
  return {
    title: ar
      ? `تنبيه سعر: ${name} ${alert.dir === "above" ? "تجاوز" : "انخفض دون"} ${shown}`
      : `Price alert: ${name} ${alert.dir === "above" ? "rose above" : "fell below"} ${shown}`,
    body: ar
      ? `${name} تجاوز هدفك (${shown}). لن يتكرر هذا التنبيه.`
      : `${name} has crossed your target (${shown}). This alert will not repeat.`,
    url,
    type: "alerts",
    sym: alert.sym,
    ...(badge != null && badge !== "" && Number.isFinite(Number(badge)) ? { badge: Number(badge) } : {}),
  };
}

// One firing pass. rows: active native_alerts joined with their token
// ({id, token, sym, dir, target, label, lang, cc, crossed_at}); prices:
// sym -> {price} (the server cache shape) or sym -> number. send(row,
// payload) resolves the fcm-push.js result shape {ok} / {ok:false,
// invalidToken, category, retryAfterMs}.
//
// Crossing latch (quiet-hours deferral loss fix): the old pass
// re-derived "crossed" from the live price every 5 minutes, so an
// alert that crossed during quiet hours (or alerts-off, token-kind
// deferral, send backoff) and crossed BACK before delivery was lost
// forever. Now the first observed crossing is latched via
// markCrossed(id) (crossed_at column) and a latched alert stays due
// until it fires or the latch ages past LATCH_MAX_AGE_MS (retireAlert).
//
// Failure handling: a dead token is pruned (alerts cascade-delete);
// other failures go through alert-attempts.js backoff — config/quota
// failures never count toward the cap, and the cap itself is a 24h
// cooldown with a fresh budget after, never alert death. One-shot:
// markFired runs only after a successful send.
export async function checkNativeAlerts({ rows, prices, send, markFired, pruneToken, markCrossed, retireAlert, pathFor, site, nameFor, attempts, date = new Date() }) {
  const stats = { checked: 0, fired: 0, failed: 0, pruned: 0, skipped: 0, deferred: 0, latched: 0, expired: 0 };
  const nowMs = date.getTime();
  const latchedAt = (a) => {
    const t = a.crossed_at ? new Date(a.crossed_at).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  };
  const isDue = (a) => {
    if (latchedAt(a) !== null) return true;
    const raw = prices?.[a.sym];
    // A stale price never latches a crossing (post-962 audit): if the
    // feed died after crossing, a new alert fired immediately on a
    // days-old price as if it had just crossed. Cadence-aware window
    // (staleWindowMs) so monthly/manual classes keep their long
    // honesty bounds. Bare-number prices (test shape) carry no stamp
    // and keep the legacy behaviour.
    if (raw && typeof raw === "object") {
      const t = Number(raw.t);
      // Only a real stamp can prove staleness; a stampless {price}
      // entry (the documented injected shape) keeps legacy behaviour.
      if (Number.isFinite(t) && t > 0 &&
          (t > nowMs + 5 * 60 * 1000 || nowMs - t > staleWindowMs(raw, a.sym))) return false;
    }
    return crossed(a.dir, typeof raw === "number" ? raw : raw?.price, a.target);
  };
  // Badge = alerts due for this token in this pass (unread count the
  // device shows until the app clears delivered notifications on open).
  const firingByToken = new Map();
  for (const a of Array.isArray(rows) ? rows : []) {
    if (isDue(a)) firingByToken.set(a.token, (firingByToken.get(a.token) || 0) + 1);
  }
  const base = String(site || "https://radarprice.org").replace(/\/+$/, "");
  for (const a of Array.isArray(rows) ? rows : []) {
    if (!isDue(a)) { stats.skipped++; continue; }
    const latch = latchedAt(a);
    if (latch !== null && nowMs - latch > LATCH_MAX_AGE_MS) {
      clearAttempts(attempts, a.id);
      if (retireAlert) await retireAlert(a.id).catch(() => {});
      stats.expired++;
      continue;
    }
    // Latch before any gate/send: whatever defers or fails below, the
    // crossing itself is now durable and cannot be lost to a recross.
    if (latch === null && markCrossed) {
      await markCrossed(a.id).catch(() => {});
      stats.latched++;
    }
    // Token-kind gate: raw APNs tokens cannot go to FCM. Defer (never
    // mark fired, never prune, no attempt counted) until the device
    // re-registers with an FCM token. Rows without kind are legacy:
    // android = fcm, ios = apns.
    if (!isFcmSendable({ token: a.token, platform: a.platform, token_kind: a.token_kind || a.kind || (a.platform ? undefined : "fcm") })) { stats.deferred++; continue; }
    // Prefs gate incl. quiet hours, enforced here as well as by the
    // caller so no future caller can bypass it: defer, still one-shot,
    // latch above keeps the crossing alive until quiet hours end.
    if ("prefs" in a && !canSend(a.prefs, "alerts", { legacyWebSubscription: true, date })) { stats.deferred++; continue; }
    if (!attemptDue(attempts, a.id, nowMs)) { stats.skipped++; continue; }
    stats.checked++;
    const lang = /^[a-z-]{2,8}$/.test(a.lang || "") ? a.lang : "en";
    const payload = nativeAlertPayload({ ...a, lang }, nameFor?.(a.sym) || a.sym, `${base}${pathFor(lang, a.cc, a.sym)}`, firingByToken.get(a.token) || 1);
    let out;
    try { out = await send(a, payload); } catch { out = { ok: false, category: "transient" }; }
    if (out?.ok) {
      clearAttempts(attempts, a.id);
      await markFired(a.id).catch(() => {});
      stats.fired++;
    } else if (out?.invalidToken) {
      clearAttempts(attempts, a.id);
      await pruneToken(a.token).catch(() => {});
      stats.pruned++;
    } else {
      // fcm-not-configured carries no category (exact legacy shape):
      // it is owner config, so it must not count toward the cap.
      const category = out?.category || (out?.error === "fcm-not-configured" ? "config" : "transient");
      recordAttemptFailure(attempts, a.id, { nowMs, category, retryAfterMs: out?.retryAfterMs });
      stats.failed++;
    }
  }
  return stats;
}
