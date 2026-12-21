// combined100-webauthn-crossorigin.test.mjs — the shared ceremony check
// must reject a cross-origin clientData. CollectedClientData.crossOrigin
// is true when the ceremony ran in a cross-origin iframe; the RP-side
// verification steps require checking it, but checkCeremony verified
// type/challenge/origin/rpIdHash/user-presence only, so a crossOrigin:true
// assertion/registration passed every check (origin still names the RP,
// which is exactly the case the flag exists to distinguish).
import test from "node:test";
import assert from "node:assert/strict";
import { checkCeremony, parseAuthData, sha256 } from "../webauthn.js";

const RP_ID = "radarprice.org";
const ORIGIN = "https://radarprice.org";
const CHALLENGE = "test-challenge";

function authData() {
  const buf = Buffer.alloc(37);
  sha256(RP_ID).copy(buf, 0);
  buf[32] = 1; // user-present flag
  return parseAuthData(buf);
}
const ceremony = (clientData) => () =>
  checkCeremony({ clientData, authData: authData(), type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN, rpId: RP_ID });
const clientData = (extra) => ({ type: "webauthn.get", challenge: CHALLENGE, origin: ORIGIN, ...extra });

test("ceremony: same-origin clientData (crossOrigin false) passes", () => {
  assert.doesNotThrow(ceremony(clientData({ crossOrigin: false })));
});

test("ceremony: crossOrigin true is rejected", () => {
  assert.throws(ceremony(clientData({ crossOrigin: true })), /cross-origin/i);
});

test("ceremony: missing or non-boolean crossOrigin is rejected (fail closed)", () => {
  assert.throws(ceremony(clientData({})), /cross-origin/i);
  assert.throws(ceremony(clientData({ crossOrigin: "false" })), /cross-origin/i);
  assert.throws(ceremony(clientData({ crossOrigin: 0 })), /cross-origin/i);
});

test("ceremony: the other checks still fire (challenge mismatch)", () => {
  const bad = { type: "webauthn.get", challenge: "other", origin: ORIGIN, crossOrigin: false };
  assert.throws(ceremony(bad), /challenge mismatch/);
});
