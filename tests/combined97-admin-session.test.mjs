// combined97-admin-session.test.mjs — canonical-form enforcement for
// admin-session.js session cookies.
//
// Defect: verifySession split on the FIRST "." and handed both segments to
// Node's lenient base64url decoder, which silently ignores characters
// outside the alphabet (and accepts "=" padding and the standard-base64
// "+" / "/" aliases). The expiry segment was then parsed with Number(),
// which accepts leading zeros, a leading "+", surrounding space, "…​.0"
// and scientific notation. So many mutated spellings of one issued cookie
// verified: trailing "." / "!!!" / "==", junk embedded in either segment,
// whitespace, a standard-base64 MAC, non-canonical trailing bits in the
// last character of either segment, and re-encoded non-canonical expiry
// strings. The MAC itself was still required (not an auth bypass), but a
// bearer token must have exactly one accepted spelling — anything else
// breaks token-identity assumptions (denylists, log correlation, equality
// checks) built on the cookie value.
//
// Fix pinned here: only the exact form signSession issues verifies —
// two unpadded base64url segments, each re-encoding to itself byte-for-
// byte, the expiry segment decoding to the canonical decimal string of
// the expiry, and the MAC segment decoding to exactly the 32-byte HMAC,
// compared with crypto.timingSafeEqual. Legitimately issued tokens
// (including ones minted before the fix, same format) keep verifying.
import test from "node:test";
import assert from "node:assert/strict";
import { signSession, verifySession } from "../admin-session.js";

const TOKEN = "test-token-123";
const T0 = 1_800_000_000_000; // fixed "now" (ms), deterministic
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const b64url = (s) => Buffer.from(s, "utf8").toString("base64url");

// Flip only the discarded low bits of a segment's last character: the
// segment decodes to the identical bytes but is not the canonical spelling.
const flipTrailingBits = (seg) =>
  seg.slice(0, -1) + ALPHABET[ALPHABET.indexOf(seg.at(-1)) ^ 1];

test("legitimately issued tokens keep verifying (exp.kind.mac format, Phase 6)", () => {
  for (const [epoch, now] of [[0, T0], [1, T0], [7, T0 + 86_400_000], [0, Date.now()]]) {
    const v = signSession(TOKEN, epoch, now);
    assert.match(v, /^[A-Za-z0-9_-]+\.token\.[A-Za-z0-9_-]+$/, "exp.kind.mac");
    assert.equal(verifySession(TOKEN, epoch, v, now), true);
    assert.equal(verifySession(TOKEN, epoch, v, now + 29 * 24 * 3600 * 1000), true);
  }
  // Pre-Phase-6 cookies (exp.mac, no kind) are rejected by design:
  // one re-login, no legacy downgrade path for MFA enforcement.
  assert.equal(
    verifySession(TOKEN, 0, "MTgwMjU5MjAwMA.fZKrHWMQGpL8sNE-z98PGP2qNqavdzprPiPlbzZyD4U", T0),
    false,
  );
});

test("trailing junk after the MAC is rejected", () => {
  const v = signSession(TOKEN, 0, T0);
  for (const mutated of [`${v}.`, `${v}!!!`, `${v}==`, `${v}=`, `${v}\n`, `${v} `, `${v}.!!!`, ` ${v}`]) {
    assert.equal(verifySession(TOKEN, 0, mutated, T0), false, JSON.stringify(mutated));
  }
});

test("junk embedded in either segment is rejected", () => {
  const [exp, kind, mac] = signSession(TOKEN, 0, T0).split(".");
  const mutated = [
    `${exp}.${kind}.${mac.slice(0, 5)}!!!${mac.slice(5)}`,
    `${exp}.${kind}.${mac.slice(0, 5)} ${mac.slice(5)}`,
    `${exp}!!!.${kind}.${mac}`,
    `${exp}==.${kind}.${mac}`,
    `${exp}=.${kind}.${mac}`,
    `.${exp}.${kind}.${mac}`,
    `${exp}..${kind}.${mac}`,
    `${exp}.${kind}.${mac}.AAAA`,
  ];
  for (const m of mutated) assert.equal(verifySession(TOKEN, 0, m, T0), false, JSON.stringify(m));
});

test("standard-base64 spelling of the MAC is rejected", () => {
  const [exp, kind, mac] = signSession(TOKEN, 0, T0).split(".");
  const std = Buffer.from(mac, "base64url").toString("base64"); // '+'/'/' and '=' padding
  assert.notEqual(std, mac);
  assert.equal(verifySession(TOKEN, 0, `${exp}.${kind}.${std}`, T0), false);
});

test("non-canonical trailing bits in either segment are rejected", () => {
  const [exp, kind, mac] = signSession(TOKEN, 0, T0).split(".");
  // Same decoded bytes, different spelling.
  assert.deepEqual(Buffer.from(flipTrailingBits(mac), "base64url"), Buffer.from(mac, "base64url"));
  assert.deepEqual(Buffer.from(flipTrailingBits(exp), "base64url"), Buffer.from(exp, "base64url"));
  assert.equal(verifySession(TOKEN, 0, `${exp}.${kind}.${flipTrailingBits(mac)}`, T0), false);
  assert.equal(verifySession(TOKEN, 0, `${flipTrailingBits(exp)}.${mac}`, T0), false);
});

test("non-canonical expiry spellings reusing the real MAC are rejected", () => {
  const [exp, kind, mac] = signSession(TOKEN, 0, T0).split(".");
  const expStr = Buffer.from(exp, "base64url").toString("utf8");
  const variants = [
    `0${expStr}`, // leading zero
    `+${expStr}`,
    ` ${expStr}`,
    `${expStr} `,
    `${expStr}.0`,
    `${Number(expStr) / 1e9}e9`, // scientific notation, same number
    `0x${Number(expStr).toString(16)}`,
  ];
  for (const s of variants) {
    assert.equal(Number(s), Number(expStr), `variant ${JSON.stringify(s)} is the same expiry`);
    assert.equal(verifySession(TOKEN, 0, `${b64url(s)}.${kind}.${mac}`, T0), false, JSON.stringify(s));
  }
});

test("canonical form does not weaken the existing checks", () => {
  const v = signSession(TOKEN, 0, T0);
  const [exp, kind, mac] = v.split(".");
  const flippedMac = (mac[0] === "A" ? "B" : "A") + mac.slice(1);
  assert.equal(verifySession(TOKEN, 0, `${exp}.${kind}.${flippedMac}`, T0), false, "wrong MAC");
  assert.equal(verifySession(TOKEN, 1, v, T0), false, "wrong epoch");
  assert.equal(verifySession("some-other-token", 0, v, T0), false, "wrong token");
  assert.equal(verifySession("", 0, v, T0), false, "empty token");
  assert.equal(verifySession(TOKEN, 0, v, T0 + (30 * 24 * 3600 + 1) * 1000), false, "expired");
  assert.equal(verifySession(TOKEN, 0, v.slice(0, -2), T0), false, "truncated MAC");
  assert.equal(verifySession(TOKEN, 0, `${exp}.${kind}.${mac}A`, T0), false, "extended MAC");
  assert.equal(verifySession(TOKEN, 0, "not-a-cookie", T0), false);
  assert.equal(verifySession(TOKEN, 0, "", T0), false);
  assert.equal(verifySession(TOKEN, 0, null, T0), false);
  assert.equal(verifySession(TOKEN, 0, undefined, T0), false);
  assert.equal(verifySession(TOKEN, 0, 42, T0), false);
});
