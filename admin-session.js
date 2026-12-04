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

// Verify a cookie value against the CURRENT epoch: shape, expiry, then a
// timing-safe HMAC comparison. Any malformation is simply false.
export function verifySession(adminToken, epoch, value, now = Date.now()) {
  if (!adminToken || typeof value !== "string" || !value) return false;
  const dot = value.indexOf(".");
  if (dot <= 0 || dot === value.length - 1) return false;
  const exp = Number(Buffer.from(value.slice(0, dot), "base64url").toString("utf8"));
  if (!Number.isInteger(exp) || exp <= Math.floor(now / 1000)) return false;
  const given = Buffer.from(value.slice(dot + 1), "base64url");
  const want = mac(adminToken, exp, epoch);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}
