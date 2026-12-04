// test-admin-session.mjs — fixture tests for admin-session.js's pure helpers.
// Run from the repo root AFTER applying the patch:  node test-admin-session.mjs
// No network, no server: only sign/verify behaviour.
import assert from "node:assert";
import { signSession, verifySession, SESSION_COOKIE, SESSION_TTL_SEC } from "./admin-session.js";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

const TOKEN = "test-token-123";
const T0 = 1_800_000_000_000; // fixed "now" (ms) so the tests are deterministic

ok("cookie name and lifetime are the spec'd values", () => {
  assert.equal(SESSION_COOKIE, "rp_admin");
  assert.equal(SESSION_TTL_SEC, 30 * 24 * 3600);
});

ok("sign/verify roundtrip: a fresh cookie verifies at the same epoch", () => {
  const v = signSession(TOKEN, 0, T0);
  assert.match(v, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, "base64url '.' base64url");
  assert.equal(verifySession(TOKEN, 0, v, T0), true);
  assert.equal(verifySession(TOKEN, 0, v, T0 + 29 * 24 * 3600 * 1000), true, "still valid near the end of its 30 days");
});

ok("expired cookie is rejected", () => {
  const v = signSession(TOKEN, 0, T0);
  assert.equal(verifySession(TOKEN, 0, v, T0 + (30 * 24 * 3600 + 1) * 1000), false);
});

ok("tampered cookie is rejected (payload, signature, truncation)", () => {
  const v = signSession(TOKEN, 0, T0);
  const [exp, mac] = v.split(".");
  const flippedMac = (mac[0] === "A" ? "B" : "A") + mac.slice(1);
  assert.equal(verifySession(TOKEN, 0, `${exp}.${flippedMac}`, T0), false);
  // A forged later expiry reuses the old MAC, which no longer matches.
  const laterExp = Buffer.from(String(Math.floor(T0 / 1000) + 999999), "utf8").toString("base64url");
  assert.equal(verifySession(TOKEN, 0, `${laterExp}.${mac}`, T0), false);
  assert.equal(verifySession(TOKEN, 0, v.slice(0, -2), T0), false);
  assert.equal(verifySession(TOKEN, 0, "not-a-cookie", T0), false);
  assert.equal(verifySession(TOKEN, 0, "", T0), false);
  assert.equal(verifySession(TOKEN, 0, null, T0), false);
});

ok("wrong epoch is rejected (revoke-all invalidates minted cookies)", () => {
  const v = signSession(TOKEN, 0, T0);
  assert.equal(verifySession(TOKEN, 1, v, T0), false);
  const v2 = signSession(TOKEN, 1, T0);
  assert.equal(verifySession(TOKEN, 1, v2, T0), true);
  assert.equal(verifySession(TOKEN, 0, v2, T0), false);
});

ok("wrong token is rejected (ADMIN_TOKEN rotation kills every cookie)", () => {
  const v = signSession(TOKEN, 0, T0);
  assert.equal(verifySession("some-other-token", 0, v, T0), false);
  assert.equal(verifySession("", 0, v, T0), false);
});

console.log(`\n${n} test groups passed`);
