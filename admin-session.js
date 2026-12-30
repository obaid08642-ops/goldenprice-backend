// admin-session.js - signed device-session cookies for the admin dashboard.
//
// The dashboard used to make the owner retype the 35+ char ADMIN_TOKEN in
// every new tab (it was kept in sessionStorage). Instead, a successful
// token sign-in mints a 30-day httpOnly cookie whose value is
//
//   base64url(expEpochSeconds) + "." + base64url(mac)
//   mac = HMAC_SHA256(key = ADMIN_TOKEN,
//                     msg = "rp-admin-session:" + exp + ":" + epoch)
//
// ADMIN_TOKEN stays the root secret: the cookie is only a bearer proof that
// this browser once presented the token. It carries no data, cannot be read
// by page JS (httpOnly) and cannot be forged or extended without the token.
// The server-side epoch is a revocation counter: bumping it (revoke-all)
// invalidates every cookie minted so far. Rotating ADMIN_TOKEN also kills
// every cookie at once, because the HMAC key changes.
//
// Pure helpers only (sign/verify) so they can be unit-tested without a
// server: node test-admin-session.mjs.
import crypto from "node:crypto";

export const SESSION_COOKIE = "rp_admin";
export const SESSION_TTL_SEC = 30 * 24 * 3600; // 30 days

function mac(adminToken, exp, epoch, kind = "token") {
  return crypto.createHmac("sha256", String(adminToken)).update(`rp-admin-session:${exp}:${epoch}:${kind}`).digest();
}
export const SESSION_KINDS = ["token", "mfa"];

// Mint a cookie value. `now` is milliseconds since the epoch (Date.now()).
// kind: "token" (minted by presenting ADMIN_TOKEN) or "mfa" (minted by a
// WebAuthn passkey sign-in). ADMIN_MFA_REQUIRED enforcement distinguishes
// them; the kind is inside the MAC, so it cannot be upgraded client-side.
// ttlSec is clamped to (0, SESSION_TTL_SEC] so env config can only shorten.
export function signSession(adminToken, epoch, now = Date.now(), kind = "token", ttlSec = SESSION_TTL_SEC) {
  const ttl = Math.min(Math.max(Math.floor(ttlSec) || SESSION_TTL_SEC, 60), SESSION_TTL_SEC);
  const exp = Math.floor(now / 1000) + ttl;
  const k = SESSION_KINDS.includes(kind) ? kind : "token";
  return `${Buffer.from(String(exp), "utf8").toString("base64url")}.${k}.${mac(adminToken, exp, epoch, k).toString("base64url")}`;
}

// The one accepted spelling: exactly what signSession issues. Node's
// base64url decoder is lenient — it ignores characters outside the
// alphabet and accepts "=" padding and the standard-base64 "+" / "/"
// aliases — and Number() accepts "0123", "+123", " 123", "123.0" and
// "1.23e2" alike, so without a canonical-form check many mutated
// spellings of one issued cookie verified (trailing "." / "!!!" / "==",
// embedded junk, non-canonical trailing bits, re-encoded expiry
// variants). The MAC was still required, but a bearer token must have
// exactly one accepted form.
const CANONICAL_FORM = /^[A-Za-z0-9_-]+\.(token|mfa)\.[A-Za-z0-9_-]+$/;

// Verify a cookie value against the CURRENT epoch: canonical form,
// expiry, then a timing-safe HMAC comparison. Any malformation —
// including a non-canonical spelling of an otherwise valid cookie —
// is simply false.
export function verifySession(adminToken, epoch, value, now = Date.now()) {
  return verifySessionKind(adminToken, epoch, value, now) !== null;
}
// Returns the session kind ("token"|"mfa") or null. NOTE: cookies minted
// before kinds existed (exp.mac, no kind segment) no longer verify —
// one re-login after deploy, by design (no legacy downgrade path).
export function verifySessionKind(adminToken, epoch, value, now = Date.now()) {
  if (!adminToken || typeof value !== "string" || !CANONICAL_FORM.test(value)) return null;
  const [expSeg, kind, macSeg] = value.split(".");
  const expBuf = Buffer.from(expSeg, "base64url");
  const given = Buffer.from(macSeg, "base64url");
  // Re-encode equality: rejects non-canonical trailing bits and segment
  // lengths no encoder would emit, which the charset check cannot see.
  if (expBuf.toString("base64url") !== expSeg || given.toString("base64url") !== macSeg) return null;
  const expStr = expBuf.toString("utf8");
  const exp = Number(expStr);
  // The expiry segment must decode to the canonical decimal string
  // signSession encoded — no leading zeros/sign/space/decimal/exponent.
  if (!/^[0-9]+$/.test(expStr) || String(exp) !== expStr) return null;
  if (exp <= Math.floor(now / 1000)) return null;
  const want = mac(adminToken, exp, epoch, kind);
  return given.length === want.length && crypto.timingSafeEqual(given, want) ? kind : null;
}
