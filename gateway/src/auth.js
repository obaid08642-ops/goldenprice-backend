// Edge auth primitives. The raw API key never leaves the request and is
// never stored at the edge: the KV directory is keyed by
// HMAC-SHA256(derivedPepper, apiKey), so a KV dump reveals neither keys
// nor a usable lookup table without the gateway secret.
const enc = new TextEncoder();
export const KEY_RE = /^gp_[0-9a-f]{36}$/; // same format clients.js issues

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}

/** Domain-separated derivations from the one shared GATEWAY_SECRET.
 * Phase 10: keys are hashed at rest on the origin, so the directory id
 * derives from the stored hash: HMAC(pepper, sha256("radar:api-key:v1:"+key)).
 * Backend keyIdFor(secret, api_key_hash) produces the identical id without
 * ever seeing plaintext. legacyKeyIdFor is the pre-Phase-10 derivation,
 * tried as a fallback until the first post-deploy key sync replaces KV. */
export const apiKeyHash = async (apiKey) => sha256Hex(`radar:api-key:v1:${apiKey}`);
export const keyIdFor = async (secret, apiKey) =>
  hmacHex(await hmacHex(secret, "radar-gateway:key-pepper:v1"), await apiKeyHash(apiKey));
export const legacyKeyIdFor = async (secret, apiKey) =>
  hmacHex(await hmacHex(secret, "radar-gateway:key-pepper:v1"), apiKey);

/** Signature for worker -> backend internal calls: HMAC over ts.method.path.bodyHash */
export async function signInternal(secret, ts, method, path, bodyText = "") {
  const bodyHash = hex(await crypto.subtle.digest("SHA-256", enc.encode(bodyText)));
  return hmacHex(secret, `${ts}.${method}.${path}.${bodyHash}`);
}

export const sha256Hex = async (text) => hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));

/** scopes: ["all"] | ["kind:crypto"] | ["sym:GOLD"] | ["cc:EG"] — mirrors plans.js inScope.
 *  A missing catalog item is out of scope (deny), never a throw: a corrupt
 *  snapshot entry must answer 403, not 500. */
export const inScope = (scopes, item) =>
  Array.isArray(scopes) && !!item && typeof item === "object" &&
  (scopes.includes("all") || scopes.includes(`kind:${item.kind}`) || scopes.includes(`sym:${item.sym}`));

/** A synced key record is usable only while approved and unexpired. Checked
 *  on EVERY request — auth results are never cached in the isolate.
 *  expiresAt null/undefined means no expiry (the only documented shape);
 *  anything else must parse to a future instant — a corrupt 0/"" expiry
 *  previously read as "never expires" (fail-open), and a numeric epoch-ms
 *  expiry parsed as NaN and denied a valid key. */
export function recordUsable(rec, nowMs) {
  if (!rec || rec.status !== "approved") return false;
  if (rec.expiresAt == null) return true;
  const t = typeof rec.expiresAt === "number" ? rec.expiresAt : Date.parse(rec.expiresAt);
  return Number.isFinite(t) && t > nowMs;
}
