// webauthn.js - minimal WebAuthn (passkey) verification for the ONE admin
// of this backend, built on node:crypto only.
//
// Why hand-rolled: package.json carries no WebAuthn library and the deploy
// pipeline installs only what is already locked there. The surface needed
// here is small and fully specified: registration with attestation "none"
// (the authenticator's attestation statement is not verified — the admin
// registers his own device while already authenticated with ADMIN_TOKEN,
// so the trust anchor is the token, not a vendor attestation chain) and
// ES256 (ECDSA P-256 + SHA-256) assertion verification, which is the
// algorithm every platform authenticator (Touch ID, Windows Hello,
// Android biometrics) offers. Only the credential PUBLIC key is stored
// (as a JWK in Postgres, see db.js); a database leak yields no secrets.
//
// Pure helpers only, so they can be unit-tested without a server:
// node test-webauthn.mjs.
import crypto from "node:crypto";

export const b64url = (buf) => Buffer.from(buf).toString("base64url");
export const fromB64url = (s) => Buffer.from(String(s), "base64url");
export const sha256 = (data) => crypto.createHash("sha256").update(data).digest();

// ---------- minimal CBOR decoder ----------
// Just what authenticator data needs: unsigned/negative integers, byte and
// text strings, arrays, maps and the simple values. Definite lengths only
// (authenticators do not emit indefinite-length items here). Throws on
// anything else instead of guessing.
export function decodeCBOR(buf, offset = 0, depth = 0) {
  // This parses attacker-controlled bytes before any signature check, so
  // every declared length is bounds-checked against the buffer actually
  // present (a truncated byte/text string must not silently clamp to
  // whatever bytes remain, and a missing length byte must not yield
  // undefined/NaN), and nesting is capped far above the ~3 levels real
  // attestation/COSE structures use so a flood of 0x81 bytes is a clean
  // rejection instead of a stack-overflow RangeError.
  if (depth > 32) throw new Error("cbor: nesting too deep");
  const first = buf[offset];
  if (first === undefined) throw new Error("cbor: unexpected end");
  const major = first >> 5, ai = first & 0x1f;
  let pos = offset + 1;
  const need = (n) => { if (pos + n > buf.length) throw new Error("cbor: truncated"); };
  const readLen = () => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); const v = buf[pos]; pos += 1; return v; }
    if (ai === 25) { need(2); const v = buf.readUInt16BE(pos); pos += 2; return v; }
    if (ai === 26) { need(4); const v = buf.readUInt32BE(pos); pos += 4; return v; }
    if (ai === 27) { need(8); const v = Number(buf.readBigUInt64BE(pos)); pos += 8; return v; }
    throw new Error("cbor: indefinite length not supported");
  };
  switch (major) {
    case 0: return { value: readLen(), next: pos };
    case 1: return { value: -1 - readLen(), next: pos };
    case 2: { const n = readLen(); need(n); const v = buf.subarray(pos, pos + n); return { value: v, next: pos + n }; }
    case 3: { const n = readLen(); need(n); const v = buf.subarray(pos, pos + n).toString("utf8"); return { value: v, next: pos + n }; }
    case 4: { const n = readLen(); need(n); const arr = []; for (let i = 0; i < n; i++) { const r = decodeCBOR(buf, pos, depth + 1); arr.push(r.value); pos = r.next; } return { value: arr, next: pos }; }
    case 5: { const n = readLen(); need(2 * n); const map = new Map(); for (let i = 0; i < n; i++) { const k = decodeCBOR(buf, pos, depth + 1); pos = k.next; const v = decodeCBOR(buf, pos, depth + 1); pos = v.next; map.set(k.value, v.value); } return { value: map, next: pos }; }
    case 7: {
      if (ai === 20) return { value: false, next: pos };
      if (ai === 21) return { value: true, next: pos };
      if (ai === 22) return { value: null, next: pos };
      if (ai === 23) return { value: undefined, next: pos };
      if (ai === 25) { need(2); pos += 2; return { value: null, next: pos }; } // float16: not used by our structures
      if (ai === 26) { need(4); const v = buf.readFloatBE(pos); return { value: v, next: pos + 4 }; }
      if (ai === 27) { need(8); const v = buf.readDoubleBE(pos); return { value: v, next: pos + 8 }; }
      throw new Error("cbor: unsupported simple value");
    }
    default: throw new Error("cbor: bad major type");
  }
}

// ---------- authenticator data ----------
// Layout: rpIdHash(32) | flags(1) | signCount(4) | [AAGUID(16) |
// credIdLen(2) | credId | COSE public key] when the AT flag is set.
export function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error("authData too short");
  const flags = buf[32];
  const out = {
    rpIdHash: buf.subarray(0, 32),
    flags: { up: !!(flags & 1), uv: !!(flags & 4), at: !!(flags & 64), ed: !!(flags & 128) },
    signCount: buf.readUInt32BE(33),
    credId: null,
    coseKey: null,
  };
  if (out.flags.at) {
    if (buf.length < 55) throw new Error("authData truncated: attested credential data header missing");
    const credLen = buf.readUInt16BE(53);
    // Credential ids are 1..1023 bytes (WebAuthn authenticator data); a
    // 0-length id would otherwise be stored as an unusable "" credential.
    if (credLen < 1 || credLen > 1023) throw new Error("authData: bad credential id length");
    if (55 + credLen > buf.length) throw new Error("authData truncated: credential id runs past end");
    out.credId = buf.subarray(55, 55 + credLen);
    const r = decodeCBOR(buf, 55 + credLen);
    out.coseKey = r.value;
  }
  return out;
}

// COSE key (map with integer keys) -> JWK for a P-256 / ES256 key.
export function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw new Error("cose: not a map");
  if (cose.get(1) !== 2 || cose.get(3) !== -7 || cose.get(-1) !== 1) throw new Error("cose: not an EC2 P-256 ES256 key");
  const x = cose.get(-2), y = cose.get(-3);
  if (!Buffer.isBuffer(x) || x.length !== 32 || !Buffer.isBuffer(y) || y.length !== 32) throw new Error("cose: bad coordinates");
  return { kty: "EC", crv: "P-256", x: b64url(x), y: b64url(y) };
}

// Attestation object (CBOR map: fmt, attStmt, authData). Only fmt "none"
// is accepted — see the file header for why that is the right trust model
// for a single-operator admin.
export function parseAttestationObject(buf) {
  const { value } = decodeCBOR(buf, 0);
  if (!(value instanceof Map)) throw new Error("attestation: not a map");
  const fmt = value.get("fmt");
  if (fmt !== "none") throw new Error(`attestation: fmt "${fmt}" not accepted (only "none")`);
  const authData = value.get("authData");
  if (!Buffer.isBuffer(authData)) throw new Error("attestation: no authData");
  return { fmt, authData: parseAuthData(authData) };
}

export function parseClientData(buf) {
  let j;
  try { j = JSON.parse(Buffer.from(buf).toString("utf8")); } catch { throw new Error("clientDataJSON: not JSON"); }
  if (!j || typeof j.type !== "string" || typeof j.challenge !== "string" || typeof j.origin !== "string") throw new Error("clientDataJSON: missing fields");
  return j;
}

// The checks every ceremony shares: client-data type, the single-use
// challenge the server issued, the exact origin, the cross-origin flag,
// the RP id hash, and the user-present flag. Throws an Error with a plain
// reason on any mismatch.
export function checkCeremony({ clientData, authData, type, challenge, origin, rpId }) {
  if (clientData.type !== type) throw new Error(`clientData type "${clientData.type}", expected "${type}"`);
  if (clientData.challenge !== challenge) throw new Error("challenge mismatch");
  if (clientData.origin !== origin) throw new Error(`origin "${clientData.origin}" not accepted`);
  // CollectedClientData.crossOrigin is true when the ceremony ran inside
  // a cross-origin iframe — the origin above still names this RP, which
  // is exactly the case the flag exists to distinguish, and the RP-side
  // verification steps require checking it. This admin ceremony is never
  // meant to run cross-origin, so anything but an explicit false (the
  // value every browser emits same-origin) fails closed.
  if (clientData.crossOrigin !== false) throw new Error("cross-origin ceremony not accepted");
  if (!crypto.timingSafeEqual(Buffer.from(authData.rpIdHash), sha256(rpId))) throw new Error("rpId hash mismatch");
  if (!authData.flags.up) throw new Error("user-presence flag not set");
}

// Registration: returns { credId (base64url), jwk, signCount } to store.
export function verifyRegistration({ attestationObject, clientDataJSON, challenge, origin, rpId }) {
  const clientData = parseClientData(clientDataJSON);
  const { authData } = parseAttestationObject(attestationObject);
  checkCeremony({ clientData, authData, type: "webauthn.create", challenge, origin, rpId });
  if (!authData.flags.at || !authData.credId || !authData.coseKey) throw new Error("attestation: no credential data");
  return { credId: b64url(authData.credId), jwk: coseToJwk(authData.coseKey), signCount: authData.signCount };
}

// Assertion: verifies the ES256 signature over
// authenticatorData || SHA-256(clientDataJSON). Returns the new sign
// count; the caller enforces counter monotonicity against the stored one.
export function verifyAssertion({ jwk, authenticatorData, clientDataJSON, signature, challenge, origin, rpId }) {
  const clientData = parseClientData(clientDataJSON);
  const authData = parseAuthData(authenticatorData);
  checkCeremony({ clientData, authData, type: "webauthn.get", challenge, origin, rpId });
  const key = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const signed = Buffer.concat([Buffer.from(authenticatorData), sha256(clientDataJSON)]);
  if (!crypto.verify("sha256", signed, key, signature)) throw new Error("signature verification failed");
  return { signCount: authData.signCount };
}

// Single-use, short-lived ceremony challenges. The browser round-trip is:
// server issues {txId, challenge} -> the authenticator signs the challenge
// -> the verify call presents txId + the signed response; take() consumes
// the entry so a captured response can never be replayed.
export function createChallengeStore(ttlMs = 5 * 60 * 1000, maxPending = 256) {
  const pending = new Map(); // txId -> { challenge, purpose, exp }
  const sweepExpired = () => { const t = Date.now(); for (const [k, v] of pending) if (v.exp < t) pending.delete(k); };
  return {
    issue(purpose) {
      // Bounded: login/options is unauthenticated by design (it is how the
      // admin starts sign-in) and answers 200, so the admin-fail throttle
      // never counts it — every call minted an entry kept until the
      // 10-minute sweep, i.e. unbounded Map growth under a flood. Sweep
      // expired entries on issue and cap the store, evicting oldest first
      // (Map insertion order): a flooded-out legitimate challenge simply
      // retries, while refusing new issues would let a flood lock the
      // admin out for the whole TTL. 256 is far above any real ceremony
      // concurrency for a single-admin store.
      sweepExpired();
      while (pending.size >= maxPending) pending.delete(pending.keys().next().value);
      const txId = b64url(crypto.randomBytes(16));
      const challenge = b64url(crypto.randomBytes(32));
      pending.set(txId, { challenge, purpose, exp: Date.now() + ttlMs });
      return { txId, challenge };
    },
    size() { return pending.size; },
    take(txId, purpose) {
      const e = pending.get(txId);
      if (e) pending.delete(txId);
      if (!e || e.purpose !== purpose || e.exp < Date.now()) return null;
      return e.challenge;
    },
    sweep: sweepExpired,
  };
}
