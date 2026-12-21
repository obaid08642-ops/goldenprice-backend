// test-webauthn.mjs — fixture tests for webauthn.js's pure helpers.
// Run from the repo root AFTER applying the patch:  node test-webauthn.mjs
// No network, no server: a throwaway P-256 keypair plays the authenticator.
import assert from "node:assert";
import crypto from "node:crypto";
import { b64url, fromB64url, sha256, decodeCBOR, parseAuthData, coseToJwk, parseAttestationObject, verifyRegistration, verifyAssertion, createChallengeStore } from "./webauthn.js";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

const RP_ID = "goldenprice-backend.onrender.com";
const ORIGIN = "https://goldenprice-backend.onrender.com";

// --- tiny CBOR encoder for fixtures (definite lengths, the types we emit) ---
const head = (major, n) => {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b;
};
const enc = (v) => {
  if (typeof v === "number") return v >= 0 ? Buffer.concat([head(0, v)]) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === "string") { const b = Buffer.from(v, "utf8"); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(enc)]);
  if (v instanceof Map) { const parts = [head(5, v.size)]; for (const [k, val] of v) parts.push(enc(k), enc(val)); return Buffer.concat(parts); }
  throw new Error("enc: unsupported");
};

const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const pubJwk = publicKey.export({ format: "jwk" });
const credIdRaw = crypto.randomBytes(16);
const coseKey = new Map([[1, 2], [3, -7], [-1, 1], [-2, fromB64url(pubJwk.x)], [-3, fromB64url(pubJwk.y)]]);

function buildAuthData({ withCred = false, signCount = 7 } = {}) {
  const flags = withCred ? 0x01 | 0x40 : 0x01; // UP | AT
  const base = Buffer.concat([sha256(RP_ID), Buffer.from([flags]), Buffer.from([0, 0, 0, signCount])]);
  if (!withCred) return base;
  const len = Buffer.alloc(2); len.writeUInt16BE(credIdRaw.length, 0);
  return Buffer.concat([base, Buffer.alloc(16), len, credIdRaw, enc(coseKey)]);
}
const clientData = (type, challenge, origin = ORIGIN) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));

ok("CBOR roundtrip: nested map with int keys, bytes and text", () => {
  const src = new Map([[1, 2], [-2, Buffer.from([1, 2, 3])], ["fmt", "none"]]);
  const { value } = decodeCBOR(enc(src), 0);
  assert.equal(value.get(1), 2);
  assert.deepEqual([...value.get(-2)], [1, 2, 3]);
  assert.equal(value.get("fmt"), "none");
});

ok("registration: attestation 'none' parses to the stored credential", () => {
  const store = createChallengeStore();
  const { txId, challenge } = store.issue("register");
  const attObj = enc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", buildAuthData({ withCred: true })]]));
  const taken = store.take(txId, "register");
  assert.equal(taken, challenge);
  const out = verifyRegistration({ attestationObject: attObj, clientDataJSON: clientData("webauthn.create", challenge), challenge, origin: ORIGIN, rpId: RP_ID });
  assert.equal(out.credId, b64url(credIdRaw));
  assert.equal(out.jwk.x, pubJwk.x);
  assert.equal(out.jwk.y, pubJwk.y);
  assert.equal(out.signCount, 7);
});

ok("registration rejects a foreign attestation format and a wrong origin", () => {
  const attObj = enc(new Map([["fmt", "packed"], ["attStmt", new Map()], ["authData", buildAuthData({ withCred: true })]]));
  assert.throws(() => parseAttestationObject(attObj), /not accepted/);
  const attNone = enc(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", buildAuthData({ withCred: true })]]));
  assert.throws(() => verifyRegistration({ attestationObject: attNone, clientDataJSON: clientData("webauthn.create", "abc", "https://evil.example"), challenge: "abc", origin: ORIGIN, rpId: RP_ID }), /origin/);
});

ok("assertion: a genuine ES256 signature verifies and returns the counter", () => {
  const store = createChallengeStore();
  const { challenge } = store.issue("login");
  const authData = buildAuthData({ signCount: 9 });
  const cd = clientData("webauthn.get", challenge);
  const sig = crypto.sign("sha256", Buffer.concat([authData, sha256(cd)]), privateKey);
  const out = verifyAssertion({ jwk: pubJwk, authenticatorData: authData, clientDataJSON: cd, signature: sig, challenge, origin: ORIGIN, rpId: RP_ID });
  assert.equal(out.signCount, 9);
});

ok("assertion rejects a tampered payload and a replayed challenge", () => {
  const store = createChallengeStore();
  const { txId, challenge } = store.issue("login");
  const authData = buildAuthData({ signCount: 9 });
  const cd = clientData("webauthn.get", challenge);
  const sig = crypto.sign("sha256", Buffer.concat([authData, sha256(cd)]), privateKey);
  const tampered = Buffer.from(authData); tampered[10] ^= 1; // inside rpIdHash -> rpId check fires first
  assert.throws(() => verifyAssertion({ jwk: pubJwk, authenticatorData: tampered, clientDataJSON: cd, signature: sig, challenge, origin: ORIGIN, rpId: RP_ID }), /rpId/);
  assert.equal(store.take(txId, "login"), challenge, "first take succeeds");
  assert.equal(store.take(txId, "login"), null, "second take (replay) returns null");
  assert.equal(store.take(txId, "register"), null, "wrong purpose returns null");
});

ok("challenge store is bounded: a flood evicts oldest, never grows past the cap", () => {
  const store = createChallengeStore(60_000, 3);
  const issued = [];
  for (let i = 0; i < 1000; i++) issued.push(store.issue("login"));
  assert.equal(store.size(), 3, "pending must stay at the cap under flood");
  assert.equal(store.take(issued[0].txId, "login"), null, "oldest challenge was evicted");
  assert.equal(store.take(issued[999].txId, "login"), issued[999].challenge, "newest challenge still works");
});

ok("challenge store sweeps expired entries on issue (no waiting for the interval)", () => {
  const store = createChallengeStore(-1, 256); // already-expired TTL
  store.issue("login"); store.issue("login");
  assert.equal(store.size(), 1, "the second issue swept the first expired entry");
});

console.log(`\n${n} test groups passed`);
