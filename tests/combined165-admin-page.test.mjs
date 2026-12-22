// Package 165: backend admin page (public/admin.html) hardening.
// Behavioral: extract the pure helpers from the page script and run them.
// Static: pin the interpolation/persistence contracts that need a DOM.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const path = process.env.ADMIN_HTML || new URL("../public/admin.html", import.meta.url);
const html = readFileSync(path, "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];

let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log("ok -", name); };

// --- esc: every HTML-significant character, incl. single quote ---
const escSrc = script.match(/const esc = .*;/)[0];
const esc = eval(escSrc.replace("const esc =", ""));
t("esc escapes & < > \" '", () => {
  assert.equal(esc(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&#39;f");
  assert.equal(esc(null), "");
  assert.equal(esc(0), "0");
});

// --- bufToB64: chunked, no argument-spread overflow on large buffers ---
const b64Src = script.match(/const bufToB64 = .*;/)[0];
const bufToB64 = eval(b64Src.replace("const bufToB64 =", ""));
t("bufToB64 round-trips small and 300k buffers", () => {
  const small = new Uint8Array([0, 1, 2, 250, 251, 252]);
  assert.equal(bufToB64(small.buffer), Buffer.from(small).toString("base64url"));
  const big = new Uint8Array(300000);
  for (let i = 0; i < big.length; i++) big[i] = i % 251;
  assert.equal(bufToB64(big.buffer), Buffer.from(big).toString("base64url"));
});

// --- setManual: non-finite prices rejected before any request ---
t("setManual rejects non-finite price", () => {
  assert.match(script, /Number\.isFinite\(price\)/);
  assert.doesNotMatch(script, /if \(!price \|\| price <= 0\)/);
});

// --- token persistence: only after a successful response, never on failure ---
t("api() persists token only after success", () => {
  const api = script.match(/async function api\([\s\S]*?\n\}/)[0];
  const storeAt = api.indexOf('localStorage.setItem("adm"');
  const okAt = api.indexOf("if (!r.ok)");
  assert.ok(storeAt > okAt && okAt !== -1, "setItem must come after the !r.ok throw");
});

// --- interpolations: server-shaped values escaped in class/badge/options ---
t("state/plan/id interpolations escaped", () => {
  assert.doesNotMatch(script, /class="card " \+ i\.state/);
  assert.doesNotMatch(script, /badge \$\{i\.state\}/);
  assert.doesNotMatch(script, /" \(" \+ i\.state \+ "\)"/);
  assert.doesNotMatch(script, />\$\{p\}<\/option>/);
  assert.doesNotMatch(script, /<b>#\$\{k\.id\}/);
});

console.log(`combined165 admin-page: ${pass}/5 pass`);
