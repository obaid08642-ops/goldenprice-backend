// /v1 401 shape + ItemList numberOfItems contract (audit 2026-12-25).
// Source-level (like the other contract tests): clients.js imports the
// DB/plans graph, and the .astro templates need a build, so the pins
// read the sources; the 401 helper itself is also run functionally.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiKeyUnauthorized, API_DOCS_URL } from "../clients.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("401 helper: status, challenge, no-store, code+docs, legacy error", () => {
  assert.equal(API_DOCS_URL, "https://radarprice.org/en/developers/");
  for (const [code, error] of [
    ["missing_or_invalid_api_key", "missing or invalid x-api-key"],
    ["api_key_not_active", "key not active (pending, expired or disabled)"],
  ]) {
    const res = { headers: {}, code: 0, body: null,
      set(h) { Object.assign(this.headers, h); return this; },
      status(c) { this.code = c; return this; },
      json(b) { this.body = b; return this; } };
    apiKeyUnauthorized(res, code, error);
    assert.equal(res.code, 401);
    assert.equal(res.headers["Cache-Control"], "no-store");
    // Honest scheme: this API accepts x-api-key only, never Bearer.
    assert.equal(res.headers["WWW-Authenticate"],
      'ApiKey realm="Radar Price API", header="x-api-key"');
    assert.deepEqual(res.body, { error, code, docs: API_DOCS_URL });
  }
});

test("both requireKey 401 branches go through the helper", () => {
  const src = read("clients.js");
  assert.ok(src.includes(
    'apiKeyUnauthorized(res, "missing_or_invalid_api_key", "missing or invalid x-api-key")'));
  assert.ok(src.includes(
    'apiKeyUnauthorized(res, "api_key_not_active", "key not active (pending, expired or disabled)")'));
  assert.ok(!/res\.status\(401\)\.json\(\{ error: "(missing or invalid|key not active)/
    .test(src), "bare {error} 401 returned to requireKey");
});

test("hub/compare/currencies numberOfItems numeric, same array as elements", () => {
  const cases = [
    ["web/src/pages/[lang]/p/index.astro",
     "numberOfItems: TAIL.length, itemListElement: TAIL.map("],
    ["web/src/pages/[lang]/compare/index.astro",
     "numberOfItems: COMPARISONS.length, itemListElement: COMPARISONS.map("],
    ["web/src/pages/[lang]/currencies.astro",
     "numberOfItems: rows.length, itemListElement: rows.map("],
  ];
  for (const [path, needle] of cases) {
    const src = read(path);
    assert.ok(src.includes(needle), `${path}: ${needle}`);
    for (const expr of src.matchAll(/numberOfItems:\s*(.+?)(?=, itemListElement|\s*})/g))
      assert.ok(/\.length$/.test(expr[1].trim()) && !/["'`]|String\(/.test(expr[1]),
        `${path}: numberOfItems must be numeric .length, got ${expr[1]}`);
  }
});

test("currencies: title/description and ItemList count the same rows array", () => {
  const src = read("web/src/pages/[lang]/currencies.astro");
  // rows = codes minus USD (the unit of account). Title/description
  // substitute rows.length; the ItemList must enumerate that same
  // array, not codes incl. USD (the 160-vs-161 split).
  assert.ok(src.includes(
    'const withBoardCount = (s: string) => s.replaceAll("166", String(rows.length));'));
  assert.ok(!src.includes("numberOfItems: codes.length"));
  assert.ok(!/ItemList[^\n]*codes\.map/.test(src));
  assert.ok(src.includes(
    "numberOfItems: rows.slice(0, 12).length, itemListElement: rows.slice(0, 12).map("));
  // USD stays a selectable converter leg via codes.
  assert.ok(src.includes("codes.map((c) => (<option"));
});
