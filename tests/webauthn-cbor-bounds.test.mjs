// webauthn-cbor-bounds.test.mjs — malformed-input bounds for webauthn.js.
//
// decodeCBOR parses attacker-controlled bytes BEFORE any signature check
// (login/verify -> parseAuthData with the AT flag set, register/verify ->
// parseAttestationObject), but it trusted declared lengths: a byte string
// declaring 0xffffffff bytes with 2 present returned those 2 bytes and a
// `next` of 4294967300, a text string declaring 100 chars returned "none",
// a missing ai=24 length byte yielded value `undefined` / next `NaN`, and
// ~10k nested arrays recursed into a RangeError stack overflow instead of
// a clean rejection. parseAuthData likewise accepted a 0-byte and a
// 2000-byte credential id (spec range is 1..1023) and threw a raw
// RangeError on a truncated attested-credential header. These tests pin
// clean `cbor:`/`authData` rejections for malformed input and unchanged
// decoding for well-formed input.
import test from "node:test";
import assert from "node:assert/strict";
import { decodeCBOR, parseAuthData, sha256 } from "../webauthn.js";

test("truncated byte/text strings are rejected, not silently clamped", () => {
  // Declares 0xffffffff bytes, 2 present.
  assert.throws(() => decodeCBOR(Buffer.from([0x5a, 0xff, 0xff, 0xff, 0xff, 1, 2])), /cbor: truncated/);
  // Declares 100 chars, "none" present.
  assert.throws(() => decodeCBOR(Buffer.concat([Buffer.from([0x78, 100]), Buffer.from("none")])), /cbor: truncated/);
  // Exact-length strings still decode unchanged.
  assert.deepEqual([...decodeCBOR(Buffer.from([0x42, 1, 2])).value], [1, 2]);
  assert.equal(decodeCBOR(Buffer.from([0x64, ...Buffer.from("none")])).value, "none");
});

test("missing/truncated length prefixes are rejected, not undefined/NaN/RangeError", () => {
  assert.throws(() => decodeCBOR(Buffer.from([0x18])), /cbor: truncated/); // uint, ai=24, no length byte
  assert.throws(() => decodeCBOR(Buffer.from([0x58])), /cbor: truncated/); // bytes, ai=24, no length byte
  assert.throws(() => decodeCBOR(Buffer.from([0x19, 0x01])), /cbor: truncated/); // ai=25, 1 of 2 bytes
  assert.throws(() => decodeCBOR(Buffer.from([0x1a, 0x01, 0x02])), /cbor: truncated/); // ai=26, 2 of 4 bytes
  assert.throws(() => decodeCBOR(Buffer.from([0x1b, 0x01, 0x02, 0x03])), /cbor: truncated/); // ai=27, 3 of 8 bytes
});

test("nesting depth is capped with a clean error; legit depth still decodes", () => {
  const deep = Buffer.concat([Buffer.alloc(10000, 0x81), Buffer.from([0x01])]); // 10k nested 1-arrays
  assert.throws(() => decodeCBOR(deep), /cbor: nesting too deep/);
  // Attestation/COSE structures nest ~3 deep; 8 must keep working.
  const ok8 = Buffer.concat([Buffer.alloc(8, 0x81), Buffer.from([0x01])]);
  let v = decodeCBOR(ok8).value;
  for (let i = 0; i < 8; i++) v = v[0];
  assert.equal(v, 1);
});

const base = (flags) => Buffer.concat([sha256("rp.example"), Buffer.from([flags]), Buffer.from([0, 0, 0, 1])]);
const withCred = (cred) => {
  const len = Buffer.alloc(2);
  len.writeUInt16BE(cred.length, 0);
  return Buffer.concat([base(0x41), Buffer.alloc(16), len, cred, Buffer.from([0xa0])]); // AT|UP, empty COSE map
};

test("parseAuthData: truncated attested header is a clean rejection", () => {
  assert.throws(() => parseAuthData(base(0x41)), /authData truncated/); // 37 bytes, AT set, no AAGUID/credLen
  assert.throws(() => parseAuthData(Buffer.concat([base(0x41), Buffer.alloc(17)])), /authData truncated/); // 54 bytes
});

test("parseAuthData: credential id length must be 1..1023 and inside the buffer", () => {
  assert.throws(() => parseAuthData(withCred(Buffer.alloc(0))), /authData: bad credential id length/);
  assert.throws(() => parseAuthData(withCred(Buffer.alloc(1024))), /authData: bad credential id length/);
  assert.equal(parseAuthData(withCred(Buffer.alloc(1023))).credId.length, 1023);
  assert.equal(parseAuthData(withCred(Buffer.alloc(16))).credId.length, 16);
  // credLen declares 500 but only 11 bytes follow.
  const len = Buffer.alloc(2);
  len.writeUInt16BE(500, 0);
  assert.throws(
    () => parseAuthData(Buffer.concat([base(0x41), Buffer.alloc(16), len, Buffer.alloc(10), Buffer.from([0xa0])])),
    /authData truncated/,
  );
});
