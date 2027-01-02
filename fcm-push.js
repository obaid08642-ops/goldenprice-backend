// FCM HTTP v1 sender for native app push (Android + iOS via Firebase).
// The store apps register their device token at POST /api/push/register
// (push_tokens table); this module is the sending half that was missing:
// until now tokens were stored and nothing could deliver to them.
//
// Configuration is owner-side only and fail-closed: without a valid
// FCM_SERVICE_ACCOUNT_JSON in the environment every send returns
// { ok: false, error: "fcm-not-configured" } and nothing is attempted.
// The value is the Firebase service-account JSON (raw, or base64 of it
// for hosts that mangle multiline env values) — see
// docs/app-mobile-ar.md for the exact owner steps. Never commit it.
//
// No new dependencies: the OAuth2 service-account flow is a signed JWT
// (node:crypto RS256) exchanged at oauth2.googleapis.com, cached until
// shortly before expiry. Message data.url is restricted to the exact
// Radar Price hosts over https — the same allow-list the app enforces
// on notification tap (web/src/scripts/push.ts) — so a compromised or
// mistaken admin call cannot deep-link the app anywhere else.
import crypto from "node:crypto";
import { classifyTokenKind, looksLikeRawApnsToken, TOKEN_KINDS } from "./push-token-kind.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

export function parseServiceAccount(env = process.env) {
  const raw = typeof env?.FCM_SERVICE_ACCOUNT_JSON === "string"
    ? env.FCM_SERVICE_ACCOUNT_JSON.trim() : "";
  if (!raw) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch {
    try { parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8")); } catch { return null; }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const projectId = typeof parsed.project_id === "string" ? parsed.project_id.trim() : "";
  const clientEmail = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
  const privateKey = typeof parsed.private_key === "string" ? parsed.private_key : "";
  if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(projectId)) return null;
  if (!/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(clientEmail)) return null;
  if (!privateKey.includes("BEGIN PRIVATE KEY")) return null;
  return { projectId, clientEmail, privateKey };
}

export function fcmConfigured(env = process.env) {
  return parseServiceAccount(env) !== null;
}

export function radarPushUrl(raw) {
  if (typeof raw !== "string" || !raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.hostname !== "radarprice.org" && u.hostname !== "world.radarprice.org") return null;
  // Credentials / non-default ports are never a real Radar deep link:
  // https://user:pass@radarprice.org would carry secrets into the app
  // and logs, and :8443 is not the site the allow-list means.
  if (u.username || u.password) return null;
  if (u.port && u.port !== "443") return null;
  return u.href;
}

// Push token kinds (Phase 5): Android Capacitor tokens are FCM
// registration tokens; iOS Capacitor tokens are RAW APNs device tokens
// (64 hex chars) unless the Firebase iOS SDK is integrated — FCM
// rejects raw APNs tokens, and treating that rejection as a dead token
// used to prune iOS devices. Kind is therefore declared by the client,
// validated against platform + token shape here, stored on push_tokens,
// and only kind="fcm" rows are ever sent to FCM. iOS rows stay stored
// (alerts deferred, never pruned) until an FCM token replaces them.
export const PUSH_TOKEN_KINDS = TOKEN_KINDS;
// Validation wrapper over the ONE classifier (push-token-kind.js):
// returns null for shape/platform mismatches registration must reject.
export function tokenKindFor(platform, declared, token) {
  const t = typeof token === "string" ? token.trim() : "";
  if (t.length < 20 || t.length > 512) return null;
  if (platform !== "android" && platform !== "ios") return null;
  const d = typeof declared === "string" ? declared.trim().toLowerCase() : "";
  if (d && !TOKEN_KINDS.includes(d)) return null;
  const kind = classifyTokenKind({ platform, token: t, declared: d });
  if (d && kind !== d) return null; // declared/shape mismatch rejected, never silently relabelled
  if (platform === "android" && kind !== "fcm") return null;
  if (kind === "apns" && !looksLikeRawApnsToken(t)) return null;
  if (kind === "fcm" && looksLikeRawApnsToken(t)) return null;
  return kind;
}

export function buildFcmMessage({ token, title, body, url, badge, type, sym } = {}) {
  const t = typeof token === "string" ? token.trim() : "";
  if (t.length < 20 || t.length > 512) return null;
  const ttl = typeof title === "string" ? title.trim().slice(0, 120) : "";
  const bdy = typeof body === "string" ? body.trim().slice(0, 500) : "";
  if (!ttl || !bdy) return null;
  const target = radarPushUrl(url);
  if (!target) return null;
  // Number(null) is 0: an absent badge used to clear the app badge.
  const badgeN = badge != null && badge !== "" && Number.isFinite(Number(badge))
    ? Math.max(0, Math.min(99, Math.round(Number(badge)))) : null;
  const data = { url: target };
  if (typeof type === "string" && /^[a-z-]{1,20}$/.test(type)) data.type = type;
  if (typeof sym === "string" && /^[A-Z0-9._-]{1,20}$/.test(sym)) data.sym = sym;
  return {
    message: {
      token: t,
      notification: { title: ttl, body: bdy },
      // data.url is what the app's pushNotificationActionPerformed
      // listener opens on tap (asset page, not app home).
      data,
      android: {
        priority: "high", ttl: data.type==="daily"||data.type==="news" ? "43200s" : "3600s",
        ...(data.sym ? { collapse_key: `price-alert-${data.sym}` } : {}),
        notification: {
          channel_id: "price_alerts",
          ...(badgeN !== null ? { notification_count: badgeN } : {}),
          ...(data.sym ? { tag: `price-alert-${data.sym}` } : {}),
        },
      },
      apns: {
        headers: { "apns-priority": "10", "apns-expiration": String(Math.floor(Date.now()/1000)+(data.type==="daily"||data.type==="news"?43200:3600)), ...(data.sym ? { "apns-collapse-id": `price-alert-${data.sym}` } : {}) },
        payload: { aps: { sound: "default", ...(badgeN !== null ? { badge: badgeN } : {}), ...(data.sym ? { "thread-id": `price-alert-${data.sym}` } : {}) } },
      },
    },
  };
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function serviceAccountJwt(sa, nowSec = Math.floor(Date.now() / 1000)) {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.clientEmail,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  }));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(sa.privateKey).toString("base64url");
  return `${header}.${claims}.${signature}`;
}

let tokenCache = { key: "", accessToken: "", expiresAt: 0 };
let tokenInflight = null; // { key, promise } — one exchange per account

export async function fcmAccessToken(sa, fetchImpl = fetch, nowMs = Date.now()) {
  const key = `${sa.projectId}:${sa.clientEmail}`;
  if (tokenCache.key === key && tokenCache.accessToken && tokenCache.expiresAt > nowMs + 60_000) {
    return tokenCache.accessToken;
  }
  // Broadcasts send in parallel: without single-flight every concurrent
  // send past expiry ran its own JWT exchange (quota + latency stampede,
  // last writer wins). Join the in-flight exchange for this account.
  if (tokenInflight?.key === key) return tokenInflight.promise;
  const promise = exchangeFcmToken(sa, key, fetchImpl, nowMs);
  tokenInflight = { key, promise };
  try { return await promise; }
  finally { if (tokenInflight?.promise === promise) tokenInflight = null; }
}

async function exchangeFcmToken(sa, key, fetchImpl, nowMs) {
  const jwt = serviceAccountJwt(sa, Math.floor(nowMs / 1000));
  const r = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) {
    const e = new Error(`fcm token exchange failed: ${r.status}`);
    e.status = r.status; // classified by sendFcmPush (config vs transient)
    throw e;
  }
  const data = await r.json();
  const accessToken = typeof data?.access_token === "string" ? data.access_token : "";
  if (!accessToken) throw new Error("fcm token exchange returned no access_token");
  // Clamp: a bogus expires_in (1e12) pinned a dead token in cache for
  // years, failing every send as config/transient until restart.
  const ttlSec = Number.isFinite(Number(data.expires_in))
    ? Math.min(3600, Math.max(60, Number(data.expires_in))) : 3600;
  tokenCache = { key, accessToken, expiresAt: nowMs + ttlSec * 1000 };
  return accessToken;
}

// FCM HTTP v1 error classification. The old rule (404 or an
// UNREGISTERED-looking string = dead token, everything else = generic
// failure counted toward the attempt cap) misfiled real cases:
//   - SENDER_ID_MISMATCH: token belongs to another sender — dead for
//     us, must prune, was retried until the cap killed the alert.
//   - INVALID_ARGUMENT naming message.token: dead token; naming any
//     other field: our payload bug — pruning would delete a healthy
//     device, retrying unchanged is pointless (payload).
//   - THIRD_PARTY_AUTH_ERROR / UNAUTHENTICATED / PERMISSION_DENIED:
//     owner config (APNs key, service account) — every device fails
//     identically; counting these toward per-alert caps mass-killed
//     alerts during a config outage. Never prune, never count.
//   - QUOTA_EXCEEDED / 429: sender quota — never prune, never count,
//     honor Retry-After when FCM sends it.
//   - UNAVAILABLE / INTERNAL / network: transient, counts with backoff
//     (alert-attempts.js), never prunes.
// Categories: "invalid-token" | "payload" | "config" | "quota" |
// "transient". Only invalid-token sets invalidToken (prune).
export function classifyFcmError(status, detail, retryAfterSec) {
  const text = typeof detail === "string" ? detail : JSON.stringify(detail || "");
  const code = (text.match(/"(?:status|errorCode)"\s*:\s*"([A-Z_]+)"/) || [])[1] || "";
  const retryAfterMs = Number.isFinite(Number(retryAfterSec)) && Number(retryAfterSec) > 0
    ? Math.min(Number(retryAfterSec) * 1000, 24 * 3600 * 1000) : 0;
  const out = (category) => ({
    category,
    invalidToken: category === "invalid-token",
    retryable: category === "transient" || category === "quota" || category === "config",
    countsTowardCap: category === "transient" || category === "payload",
    ...(retryAfterMs ? { retryAfterMs } : {}),
  });
  if (code === "UNREGISTERED" || status === 404
    || /registration-token-not-registered|invalid-registration-token/i.test(text)) return out("invalid-token");
  if (code === "SENDER_ID_MISMATCH") return out("invalid-token");
  if (code === "INVALID_ARGUMENT" || status === 400) {
    return /message\.token|registration token/i.test(text) ? out("invalid-token") : out("payload");
  }
  if (code === "THIRD_PARTY_AUTH_ERROR" || code === "UNAUTHENTICATED"
    || code === "PERMISSION_DENIED" || status === 401 || status === 403) return out("config");
  if (code === "QUOTA_EXCEEDED" || code === "RESOURCE_EXHAUSTED" || status === 429) return out("quota");
  return out("transient"); // UNAVAILABLE/INTERNAL/5xx/unknown: retry, never prune
}

// Returns { ok, status?, error?, invalidToken?, category?, retryable?,
// countsTowardCap?, retryAfterMs? }. invalidToken (prune the row) is
// set only for the invalid-token category above.
export async function sendFcmPush(input, { env = process.env, fetchImpl = fetch } = {}) {
  const sa = parseServiceAccount(env);
  if (!sa) return { ok: false, error: "fcm-not-configured" };
  const payload = buildFcmMessage(input || {});
  if (!payload) return { ok: false, error: "invalid-message", category: "payload", invalidToken: false, retryable: false, countsTowardCap: true };
  try {
    const accessToken = await fcmAccessToken(sa, fetchImpl);
    const r = await fetchImpl(
      `https://fcm.googleapis.com/v1/projects/${sa.projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (r.ok) return { ok: true, status: r.status };
    let detail = "";
    try { detail = JSON.stringify(await r.json()).slice(0, 1000); } catch { /* body optional */ }
    const retryAfter = typeof r.headers?.get === "function" ? r.headers.get("retry-after") : null;
    return { ok: false, status: r.status, error: "fcm-send-failed", ...classifyFcmError(r.status, detail, retryAfter) };
  } catch (e) {
    // Token-exchange HTTP failure: 400/401/403 = service-account config
    // (owner fix), anything else / network / timeout = transient.
    const status = Number(e?.status) || 0;
    const category = [400, 401, 403].includes(status) ? "config" : "transient";
    return {
      ok: false, error: String(e?.message || e).slice(0, 200),
      category, invalidToken: false, retryable: true, countsTowardCap: category === "transient",
    };
  }
}
