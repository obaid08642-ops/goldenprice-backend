// Phase 10: API keys + status tokens hashed at rest.
// Keys are high-entropy (144-bit) random tokens, so a fast SHA-256 digest
// is the right at-rest form (no password-style KDF needed: offline brute
// force of a 144-bit secret is infeasible regardless of hash speed).
// Plaintext is shown/emailed exactly once at issuance/rotation and never
// stored. Legacy plaintext rows are backfilled by db.js initDb, then the
// plaintext columns are nulled; lookups accept hash OR (pre-migration)
// plaintext so a deploy mid-migration never locks a client out.
import crypto from "node:crypto";

export const sha256Hex = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const hashApiKey = (key) => sha256Hex(`radar:api-key:v1:${key}`);
export const hashStatusToken = (token) => sha256Hex(`radar:status-token:v1:${token}`);
export const keyPrefix = (key) => String(key || "").slice(0, 10); // gp_ + 7 hex: support identification only

const safeEq = (a, b) => {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
};
/** True when `presented` matches a stored hash (or legacy plaintext). */
export const apiKeyMatches = (presented, row) =>
  !!presented && (safeEq(hashApiKey(presented), row?.api_key_hash) || safeEq(presented, row?.api_key));
export const statusTokenMatches = (presented, row) =>
  !!presented && (safeEq(hashStatusToken(presented), row?.status_token_hash) || safeEq(presented, row?.status_token));

/** Rotation grace: previous key stays valid until prev_expires_at. */
export function rotationFields(newKey, prevHash, graceHours = 24, now = Date.now()) {
  return {
    api_key_hash: hashApiKey(newKey),
    api_key_prefix: keyPrefix(newKey),
    prev_api_key_hash: prevHash || null,
    prev_expires_at: prevHash ? new Date(now + Math.max(0, graceHours) * 3600 * 1000) : null,
    key_rotated_at: new Date(now),
  };
}
export const prevKeyStillValid = (row, now = Date.now()) =>
  !!(row?.prev_api_key_hash && row?.prev_expires_at && new Date(row.prev_expires_at).getTime() > now);
