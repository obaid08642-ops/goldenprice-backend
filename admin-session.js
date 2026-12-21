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

function mac(adminToken, exp, epoch) {
  return crypto.createHmac("sha256", String(adminToken)).update(`rp-admin-session:${exp}:${epoch}`).digest();
}

// Mint a cookie value. `now` is milliseconds since the epoch (Date.now()).
export function signSession(adminToken, epoch, now = Date.now()) {
  const exp = Math.floor(now / 1000) + SESSION_TTL_SEC;
  return `${Buffer.from(String(exp), "utf8").toString("base64url")}.${mac(adminToken, exp, epoch).toString("base64url")}`;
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
const CANONICAL_FORM = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

// Verify a cookie value against the CURRENT epoch: canonical form,
// expiry, then a timing-safe HMAC comparison. Any malformation —
// including a non-canonical spelling of an otherwise valid cookie —
// is simply false.
export function verifySession(adminToken, epoch, value, now = Date.now()) {
  if (!adminToken || typeof value !== "string" || !CANONICAL_FORM.test(value)) return false;
  const dot = value.indexOf(".");
  const expSeg = value.slice(0, dot);
  const macSeg = value.slice(dot + 1);
  const expBuf = Buffer.from(expSeg, "base64url");
  const given = Buffer.from(macSeg, "base64url");
  // Re-encode equality: rejects non-canonical trailing bits and segment
  // lengths no encoder would emit, which the charset check cannot see.
  if (expBuf.toString("base64url") !== expSeg || given.toString("base64url") !== macSeg) return false;
  const expStr = expBuf.toString("utf8");
  const exp = Number(expStr);
  // The expiry segment must decode to the canonical decimal string
  // signSession encoded — no leading zeros/sign/space/decimal/exponent.
  if (!/^[0-9]+$/.test(expStr) || String(exp) !== expStr) return false;
  if (exp <= Math.floor(now / 1000)) return false;
  const want = mac(adminToken, exp, epoch);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}
