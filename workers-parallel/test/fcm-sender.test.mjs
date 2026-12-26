// FCM sender tests: mocked fetch, real WebCrypto RSA keypair generated
// in-test (no fixture secret anywhere). Run: node --test test/fcm-sender.test.mjs
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  parseServiceAccount, fcmSenderStatus, buildFcmMessage, classifyFcmError,
  serviceAccountJwt, sendFcm, sendFcmBatch, resetFcmTokenCacheForTests,
} from "../src/fcm-sender.js";

const pair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true, ["sign", "verify"],
);
const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----\n`;
const SA = {
  type: "service_account", project_id: "radarprice-test",
  client_email: "fcm@radarprice-test.iam.gserviceaccount.com", private_key: pem,
};
const envOn = { FCM_SENDER_ENABLED: "1", FCM_SERVICE_ACCOUNT_JSON: JSON.stringify(SA) };
const msg = {
  token: "device-token-0123456789abcdef", title: "Gold alert",
  body: "Gold crossed 4500", url: "https://radarprice.org/en/gold/",
  data: { symbol: "GOLD", url: "https://evil.example/" }, collapseKey: "gold-alert", ttlSec: 3600,
};
const jsonRes = (status, body, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", ...headers },
});
const fcmErr = (status, errorCode, headers) => jsonRes(status, {
  error: {
    code: status, status: errorCode,
    details: [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode }],
  },
}, headers);
const noSleep = async () => {};
beforeEach(() => resetFcmTokenCacheForTests());

test("disabled by default and fail-closed without service account: zero fetches", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; throw new Error("must not fetch"); };
  assert.deepEqual(fcmSenderStatus({}), { enabled: false, reason: "disabled" });
  assert.equal((await sendFcm({}, msg, { fetch: fetchFn })).error, "fcm-disabled");
  assert.equal((await sendFcm({ FCM_SENDER_ENABLED: "1" }, msg, { fetch: fetchFn })).error, "fcm-not-configured");
  assert.equal((await sendFcm(
    { FCM_SENDER_ENABLED: "1", FCM_SERVICE_ACCOUNT_JSON: "{broken" }, msg, { fetch: fetchFn },
  )).error, "fcm-not-configured");
  assert.equal(calls, 0);
});

test("parseServiceAccount: raw + base64 accepted, bad project/email/key rejected", () => {
  assert.equal(parseServiceAccount(envOn).projectId, "radarprice-test");
  const b64 = Buffer.from(JSON.stringify(SA)).toString("base64");
  assert.equal(parseServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: b64 }).clientEmail, SA.client_email);
  for (const bad of [
    { ...SA, project_id: "Bad_Project!" }, { ...SA, client_email: "x@example.com" },
    { ...SA, private_key: "nope" },
  ]) {
    assert.equal(parseServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: JSON.stringify(bad) }), null);
  }
});

test("buildFcmMessage: alerts payload shape, url allowlist, data.url cannot be overridden", () => {
  const m = buildFcmMessage(msg).message;
  assert.equal(m.notification.title, "Gold alert");
  assert.equal(m.data.url, "https://radarprice.org/en/gold/");
  assert.equal(m.data.symbol, "GOLD");
  assert.equal(m.android.notification.channel_id, "price_alerts");
  assert.equal(m.android.collapse_key, "gold-alert");
  assert.equal(m.android.ttl, "3600s");
  for (const bad of [
    { ...msg, url: "https://evil.example/" }, { ...msg, url: "http://radarprice.org/" },
    { ...msg, token: "short" }, { ...msg, title: " " },
  ]) assert.equal(buildFcmMessage(bad), null);
});

test("serviceAccountJwt: RS256 signature verifies with the public key, claims exact", async () => {
  const sa = parseServiceAccount(envOn);
  const jwt = await serviceAccountJwt(sa, { nowSec: 1_700_000_000 });
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  assert.equal(claims.iss, SA.client_email);
  assert.equal(claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
  assert.equal(claims.exp - claims.iat, 3600);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", pair.publicKey,
    Buffer.from(s, "base64url"), new TextEncoder().encode(`${h}.${c}`),
  );
  assert.equal(ok, true);
});

function routedFetch(sendResponses, calls) {
  let i = 0;
  return async (url, opts) => {
    calls.push({ url: String(url), opts });
    if (String(url).includes("oauth2.googleapis.com")) {
      return jsonRes(200, { access_token: `tok-${calls.filter((c) => c.url.includes("oauth2")).length}`, expires_in: 3600 });
    }
    const r = sendResponses[Math.min(i++, sendResponses.length - 1)];
    return typeof r === "function" ? r() : r.clone ? r.clone() : r;
  };
}

test("send ok + access token cached across sends (1 exchange, 2 sends)", async () => {
  const calls = [];
  const fetchFn = routedFetch([jsonRes(200, { name: "projects/radarprice-test/messages/1" })], calls);
  const a = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep });
  const b = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep });
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  assert.equal(calls.filter((c) => c.url.includes("oauth2")).length, 1);
  const sends = calls.filter((c) => c.url.includes("fcm.googleapis.com"));
  assert.equal(sends.length, 2);
  assert.equal(sends[0].url, "https://fcm.googleapis.com/v1/projects/radarprice-test/messages:send");
  assert.equal(sends[0].opts.headers.authorization, "Bearer tok-1");
  // JWT assertion was really signed and sent form-encoded
  assert.match(calls[0].opts.body, /grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer/);
});

test("UNREGISTERED -> prune, no retry; batch onPrune receives the dead token", async () => {
  const calls = [];
  const fetchFn = routedFetch([fcmErr(404, "UNREGISTERED")], calls);
  const pruned = [];
  const { results, summary } = await sendFcmBatch(envOn, [msg], {
    fetch: fetchFn, sleep: noSleep, onPrune: async (t) => pruned.push(t),
  });
  assert.equal(results[0].prune, true);
  assert.equal(results[0].attempts, 1);
  assert.deepEqual(pruned, [msg.token]);
  assert.deepEqual(summary, { total: 1, sent: 0, pruned: 1, retryableFailed: 0, failed: 0 });
});

test("QUOTA_EXCEEDED retries with backoff honoring Retry-After, then succeeds", async () => {
  const calls = [], sleeps = [];
  const fetchFn = routedFetch([
    fcmErr(429, "QUOTA_EXCEEDED", { "retry-after": "2" }),
    fcmErr(503, "UNAVAILABLE"),
    jsonRes(200, { name: "projects/radarprice-test/messages/2" }),
  ], calls);
  const r = await sendFcm(envOn, msg, {
    fetch: fetchFn, sleep: async (ms) => sleeps.push(ms), rng: () => 0,
  });
  assert.equal(r.ok, true);
  assert.equal(r.attempts, 3);
  assert.equal(sleeps[0], 2000); // Retry-After wins over 500ms base backoff
  assert.equal(sleeps[1], 1000); // exponential: 500 * 2^1
});

test("quota exhausted after maxAttempts -> retryable failure, bounded attempts", async () => {
  const calls = [];
  const fetchFn = routedFetch([fcmErr(429, "QUOTA_EXCEEDED")], calls);
  const r = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep, rng: () => 0 });
  assert.deepEqual(
    { ok: r.ok, code: r.code, retryable: r.retryable, attempts: r.attempts },
    { ok: false, code: "QUOTA_EXCEEDED", retryable: true, attempts: 3 },
  );
});

test("401 drops cached token and retries once with a fresh exchange", async () => {
  const calls = [];
  const fetchFn = routedFetch([
    jsonRes(401, { error: { status: "UNAUTHENTICATED" } }),
    jsonRes(200, { name: "projects/radarprice-test/messages/3" }),
  ], calls);
  const r = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep });
  assert.equal(r.ok, true);
  assert.equal(calls.filter((c) => c.url.includes("oauth2")).length, 2);
  const sends = calls.filter((c) => c.url.includes("fcm.googleapis.com"));
  assert.equal(sends[1].opts.headers.authorization, "Bearer tok-2");
});

test("INVALID_ARGUMENT is final (no retry, no prune); classify table exact", async () => {
  assert.deepEqual(classifyFcmError(404, null), { code: "UNREGISTERED", prune: true, retryable: false, auth: false });
  assert.equal(classifyFcmError(400, { error: { details: [{ errorCode: "SENDER_ID_MISMATCH" }] } }).prune, true);
  assert.equal(classifyFcmError(500, null).retryable, true);
  const calls = [];
  const fetchFn = routedFetch([fcmErr(400, "INVALID_ARGUMENT")], calls);
  const r = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep });
  assert.equal(r.attempts, 1);
  assert.equal(r.prune, false);
  assert.equal(r.retryable, false);
});

test("network failure retries then reports NETWORK without leaking detail", async () => {
  let sends = 0;
  const fetchFn = async (url) => {
    if (String(url).includes("oauth2")) return jsonRes(200, { access_token: "t", expires_in: 3600 });
    sends++; throw new Error("boom-secret-detail");
  };
  const r = await sendFcm(envOn, msg, { fetch: fetchFn, sleep: noSleep, rng: () => 0, maxAttempts: 2 });
  assert.equal(sends, 2);
  assert.equal(r.code, "NETWORK");
  assert.ok(!JSON.stringify(r).includes("boom-secret-detail"));
  assert.ok(!JSON.stringify(r).includes(msg.token));
});
