// Radar Price — FCM HTTP v1 sender for the workers-parallel layer
// (alerts / telegram / video jobs running on Workers cron).
//
// Workers twin of the Node sender in ../../fcm-push.js, with the same
// contract ({ token, title, body, url } in, data.url restricted to the
// exact Radar Price https hosts, channel_id "price_alerts"), but built
// only on Web APIs available in Workers: WebCrypto RS256 JWT signing
// (no node:crypto), fetch, atob/btoa. No dependencies.
//
// DISABLED BY DEFAULT + FAIL-CLOSED, like every slice-2 feature:
//   - env.FCM_SENDER_ENABLED !== "1"      -> { ok:false, error:"fcm-disabled" }
//   - no/invalid FCM_SERVICE_ACCOUNT_JSON -> { ok:false, error:"fcm-not-configured" }
// In both cases nothing is fetched and nothing is signed. The service
// account JSON (raw, or base64 of it) is an owner-set Worker secret:
//   wrangler secret put FCM_SERVICE_ACCOUNT_JSON   (never in code/vars)
// Enabling is the owner's cutover step, together with FCM_SENDER_ENABLED="1".
//
// Error classification (FCM HTTP v1 error body:
// { error: { status, details: [{ "@type": ".../FcmError", errorCode }] } }):
//   - UNREGISTERED / SENDER_ID_MISMATCH -> prune:true, never retried.
//     The caller deletes that row from push_tokens (batch helper takes
//     an onPrune callback for exactly this).
//   - QUOTA_EXCEEDED (429) / UNAVAILABLE (503) / INTERNAL (500) and
//     network failures -> retryable, exponential backoff + jitter,
//     honoring Retry-After (capped). Default 3 attempts total.
//   - 401/403 from FCM -> cached access token is dropped and the send
//     is retried ONCE with a freshly exchanged token (stale/revoked
//     token self-heals; a real permission error still fails, no loop).
//   - everything else (INVALID_ARGUMENT payload errors, ...) -> final.
// Secrets and device tokens are never logged and never put in results.
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TOKEN_SKEW_MS = 60_000;
const PRUNE_CODES = new Set(["UNREGISTERED", "SENDER_ID_MISMATCH"]);
const RETRY_CODES = new Set(["QUOTA_EXCEEDED", "UNAVAILABLE", "INTERNAL"]);

export function parseServiceAccount(env = {}) {
  const raw = typeof env?.FCM_SERVICE_ACCOUNT_JSON === "string"
    ? env.FCM_SERVICE_ACCOUNT_JSON.trim() : "";
  if (!raw) return null;
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch {
    try { parsed = JSON.parse(atob(raw.replace(/\s+/g, ""))); } catch { return null; }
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

export function fcmSenderStatus(env = {}) {
  if (env?.FCM_SENDER_ENABLED !== "1") return { enabled: false, reason: "disabled" };
  if (!parseServiceAccount(env)) return { enabled: false, reason: "not-configured" };
  return { enabled: true, reason: "ready" };
}

export function radarPushUrl(raw) {
  if (typeof raw !== "string" || !raw) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.hostname !== "radarprice.org" && u.hostname !== "world.radarprice.org") return null;
  return u.href;
}

// Extra data from the alerts job: string values only, small and bounded,
// "url" is reserved (set from the allowlisted url, never overridden).
function cleanData(data) {
  const out = {};
  if (!data || typeof data !== "object") return out;
  for (const [k, v] of Object.entries(data).slice(0, 10)) {
    if (!/^[a-zA-Z0-9_.-]{1,40}$/.test(k) || k === "url" || k === "from" || k === "message_type") continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = String(v).slice(0, 200);
    }
  }
  return out;
}

// input = payload from the alerts/telegram/video job:
// { token, title, body, url, data?, collapseKey?, ttlSec? }
export function buildFcmMessage(input = {}) {
  const t = typeof input.token === "string" ? input.token.trim() : "";
  if (t.length < 20 || t.length > 512) return null;
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 120) : "";
  const body = typeof input.body === "string" ? input.body.trim().slice(0, 500) : "";
  if (!title || !body) return null;
  const target = radarPushUrl(input.url);
  if (!target) return null;
  const android = { priority: "high", notification: { channel_id: "price_alerts" } };
  if (typeof input.collapseKey === "string" && /^[a-zA-Z0-9_.-]{1,64}$/.test(input.collapseKey)) {
    android.collapse_key = input.collapseKey;
  }
  const ttl = Number(input.ttlSec);
  if (Number.isFinite(ttl) && ttl >= 0 && ttl <= 2_419_200) android.ttl = `${Math.floor(ttl)}s`;
  return {
    message: {
      token: t,
      notification: { title, body },
      data: { ...cleanData(input.data), url: target },
      android,
      apns: {
        headers: { "apns-priority": "10" },
        payload: { aps: { sound: "default" } },
      },
    },
  };
}

const b64urlBytes = (bytes) => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64urlText = (text) => b64urlBytes(new TextEncoder().encode(text));

function pemToArrayBuffer(pem) {
  const b64 = pem.replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf.buffer;
}

// Signed OAuth2 service-account JWT (RS256 via WebCrypto).
export async function serviceAccountJwt(sa, { subtle, nowSec } = {}) {
  const cryptoSubtle = subtle || globalThis.crypto.subtle;
  const iat = nowSec ?? Math.floor(Date.now() / 1000);
  const header = b64urlText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64urlText(JSON.stringify({
    iss: sa.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600,
  }));
  const key = await cryptoSubtle.importKey(
    "pkcs8", pemToArrayBuffer(sa.privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await cryptoSubtle.sign(
    "RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${b64urlBytes(new Uint8Array(sig))}`;
}

// Isolate-local access-token cache (reset on cold start, like the feed
// sweep state). In-flight exchange is deduplicated so a batch of alerts
// signs/exchanges once, not once per device.
let tokenCache = { key: "", accessToken: "", expiresAt: 0, pending: null };
export function resetFcmTokenCacheForTests() {
  tokenCache = { key: "", accessToken: "", expiresAt: 0, pending: null };
}

export async function fcmAccessToken(sa, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const nowMs = deps.nowMs ?? Date.now();
  const key = `${sa.projectId}:${sa.clientEmail}`;
  if (tokenCache.key === key && tokenCache.accessToken
      && tokenCache.expiresAt > nowMs + TOKEN_SKEW_MS) {
    return tokenCache.accessToken;
  }
  if (tokenCache.key === key && tokenCache.pending) return tokenCache.pending;
  const pending = (async () => {
    const jwt = await serviceAccountJwt(sa, {
      subtle: deps.subtle, nowSec: Math.floor(nowMs / 1000),
    });
    const r = await fetchFn(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }).toString(),
      signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
    });
    if (!r.ok) throw new Error(`fcm token exchange failed: ${r.status}`);
    const data = await r.json().catch(() => null);
    const accessToken = typeof data?.access_token === "string" ? data.access_token : "";
    if (!accessToken) throw new Error("fcm token exchange returned no access_token");
    const ttlSec = Number.isFinite(Number(data.expires_in)) && Number(data.expires_in) > 0
      ? Number(data.expires_in) : 3600;
    tokenCache = { key, accessToken, expiresAt: nowMs + ttlSec * 1000, pending: null };
    return accessToken;
  })();
  tokenCache = { ...tokenCache, key, pending };
  try { return await pending; } catch (e) {
    if (tokenCache.pending === pending) tokenCache.pending = null;
    throw e;
  }
}

// Classify one FCM HTTP response. Pure + exported for tests.
export function classifyFcmError(status, body) {
  const err = body && typeof body === "object" ? body.error : null;
  const detail = Array.isArray(err?.details)
    ? err.details.find((d) => typeof d?.errorCode === "string") : null;
  const code = detail?.errorCode
    || (typeof err?.status === "string" ? err.status : "")
    || (status === 404 ? "UNREGISTERED" : status === 429 ? "QUOTA_EXCEEDED"
      : status === 503 ? "UNAVAILABLE" : status >= 500 ? "INTERNAL" : "UNKNOWN");
  return {
    code,
    prune: PRUNE_CODES.has(code),
    retryable: RETRY_CODES.has(code),
    auth: status === 401 || status === 403,
  };
}

function retryAfterMs(headers, nowMs) {
  const raw = headers?.get?.("retry-after");
  if (!raw) return null;
  const secs = Number(raw);
  if (Number.isFinite(secs) && secs >= 0) return secs * 1000;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? Math.max(0, at - nowMs) : null;
}

const defaultSleep = (ms) => new Promise((res) => setTimeout(res, ms));

// Send one alert. deps (tests / job wiring): { fetch, subtle, sleep, rng,
// nowMs, maxAttempts, baseDelayMs, maxDelayMs, timeoutMs }.
// Returns { ok, status?, code?, prune?, retryable?, attempts, error? }.
export async function sendFcm(env = {}, input = {}, deps = {}) {
  const status = fcmSenderStatus(env);
  if (!status.enabled) {
    return {
      ok: false, attempts: 0, prune: false, retryable: false,
      error: status.reason === "disabled" ? "fcm-disabled" : "fcm-not-configured",
    };
  }
  const payload = buildFcmMessage(input);
  if (!payload) {
    return { ok: false, attempts: 0, prune: false, retryable: false, error: "invalid-message" };
  }
  const sa = parseServiceAccount(env);
  const fetchFn = deps.fetch || fetch;
  const sleep = deps.sleep || defaultSleep;
  const rng = deps.rng || Math.random;
  const maxAttempts = Math.min(5, Math.max(1, Number(deps.maxAttempts) || 3));
  const baseDelayMs = Math.max(0, Number(deps.baseDelayMs ?? 500));
  const maxDelayMs = Math.max(baseDelayMs, Number(deps.maxDelayMs ?? 30_000));
  let authRetried = false;
  let last = { ok: false, error: "fcm-send-failed" };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let delayMs = null;
    try {
      const accessToken = await fcmAccessToken(sa, deps);
      const r = await fetchFn(
        `https://fcm.googleapis.com/v1/projects/${sa.projectId}/messages:send`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
        },
      );
      if (r.ok) {
        const data = await r.json().catch(() => null);
        return { ok: true, status: r.status, attempts: attempt, name: data?.name || null };
      }
      const body = await r.json().catch(() => null);
      const cls = classifyFcmError(r.status, body);
      last = {
        ok: false, status: r.status, code: cls.code, prune: cls.prune,
        retryable: cls.retryable, attempts: attempt, error: "fcm-send-failed",
      };
      if (cls.auth && !authRetried) {
        // Stale/revoked cached token: drop it, re-exchange, retry once.
        // Does not consume the quota-retry budget beyond this attempt.
        authRetried = true;
        resetFcmTokenCacheForTests();
        if (attempt < maxAttempts) continue;
        return last;
      }
      if (!cls.retryable || attempt === maxAttempts) return last;
      delayMs = retryAfterMs(r.headers, deps.nowMs ?? Date.now());
    } catch (e) {
      // Network/timeout/token-exchange failure: retryable, no detail leak.
      last = {
        ok: false, code: "NETWORK", prune: false, retryable: true,
        attempts: attempt, error: "fcm-send-failed",
      };
      if (attempt === maxAttempts) return last;
    }
    const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
    const wait = Math.min(maxDelayMs, delayMs ?? backoff) + Math.floor(rng() * 250);
    if (wait > 0) await sleep(wait);
  }
  return last;
}

// Batch send for one alerts-job run. Bounded concurrency; onPrune(token,
// result) is awaited for UNREGISTERED/SENDER_ID_MISMATCH so the job can
// delete dead push_tokens rows. Results keep input order; summary is
// counts only (safe to log).
export async function sendFcmBatch(env = {}, inputs = [], deps = {}) {
  const list = Array.isArray(inputs) ? inputs.slice(0, 500) : [];
  const concurrency = Math.min(10, Math.max(1, Number(deps.concurrency) || 5));
  const results = new Array(list.length);
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const i = cursor++;
      results[i] = await sendFcm(env, list[i], deps);
      if (results[i].prune && typeof deps.onPrune === "function") {
        try { await deps.onPrune(list[i]?.token, results[i]); }
        catch { results[i] = { ...results[i], pruneFailed: true }; }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  const summary = { total: list.length, sent: 0, pruned: 0, retryableFailed: 0, failed: 0 };
  for (const r of results) {
    if (r.ok) summary.sent++;
    else if (r.prune) summary.pruned++;
    else if (r.retryable) summary.retryableFailed++;
    else summary.failed++;
  }
  return { results, summary };
}
