// combined96-egress.test.mjs — validator-cache key semantics, Headers
// instances, and retry bounds in egress-fetch.js.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchTextCached } from "../egress-fetch.js";

const enc = new TextEncoder();
let seq = 0;
const url = () => `https://example.invalid/c96/${++seq}`; // unique: no cache bleed

function resp(body, { status = 200, headers = {} } = {}) {
  const chunks = body ? [enc.encode(body)] : [];
  let i = 0;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(headers),
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }),
        cancel: async () => {},
      }),
    },
    text: async () => body,
  };
}

// Case-insensitive view of whatever header shape reached fetchFn.
function sentHeaders(opts) {
  const out = {};
  const h = opts.headers || {};
  const pairs = typeof h.entries === "function" && typeof h.get === "function"
    ? [...h.entries()]
    : Array.isArray(h) ? h : Object.entries(h);
  for (const [k, v] of pairs) (out[k.toLowerCase()] ||= []).push(String(v));
  return out;
}

test("validator cache is keyed by variant headers, not URL only", async () => {
  const u = url();
  const seen = [];
  // Upstream uses one version ETag for every language variant and 304s
  // whenever it is echoed back — a URL-only key then serves the wrong
  // language body for the second variant.
  const fetchFn = async (_u, opts) => {
    const h = sentHeaders(opts);
    seen.push(h);
    if (h["if-none-match"]?.[0] === '"v1"') return resp("", { status: 304 });
    const lang = h["accept-language"]?.[0] || "en";
    return resp(`body-${lang}`, { headers: { etag: '"v1"', vary: "Accept-Language" } });
  };
  assert.equal(await fetchTextCached(u, { headers: { "Accept-Language": "en" } }, 0, fetchFn), "body-en");
  assert.equal(await fetchTextCached(u, { headers: { "Accept-Language": "ar" } }, 0, fetchFn), "body-ar");
  assert.equal(seen[1]["if-none-match"], undefined, "en validator must not revalidate the ar variant");
  // Same variant again: conditional revalidation still works.
  assert.equal(await fetchTextCached(u, { headers: { "Accept-Language": "ar" } }, 0, fetchFn), "body-ar");
  assert.equal(seen[2]["if-none-match"]?.[0], '"v1"');
});

test("Authorization/Cookie requests bypass the validator cache both ways", async () => {
  const u = url();
  const seen = [];
  const fetchFn = async (_u, opts) => {
    const h = sentHeaders(opts);
    seen.push(h);
    if (h["if-none-match"]) return resp("", { status: 304 });
    const who = h.authorization?.[0] || h.cookie?.[0] || "anon";
    return resp(`body-${who}`, { headers: { etag: '"v1"' } });
  };
  assert.equal(await fetchTextCached(u, { headers: { Authorization: "Bearer a" } }, 0, fetchFn), "body-Bearer a");
  assert.equal(await fetchTextCached(u, { headers: { Authorization: "Bearer b" } }, 0, fetchFn), "body-Bearer b");
  assert.equal(seen[1]["if-none-match"], undefined, "one credential's validator must not serve another");
  assert.equal(await fetchTextCached(u, { headers: { Cookie: "s=1" } }, 0, fetchFn), "body-s=1");
  assert.equal(seen[2]["if-none-match"], undefined);
  // Nothing from the credentialed responses was stored for anonymous use.
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-anon");
  assert.equal(seen[3]["if-none-match"], undefined);
});

test("response Cache-Control: no-store and Vary: * are never stored", async () => {
  for (const extra of [{ "cache-control": "no-store" }, { vary: "*" }]) {
    const u = url();
    let n = 0;
    const seen = [];
    const fetchFn = async (_u, opts) => {
      seen.push(sentHeaders(opts));
      if (sentHeaders(opts)["if-none-match"]) return resp("", { status: 304 });
      return resp(`fresh-${++n}`, { headers: { etag: '"v1"', ...extra } });
    };
    assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "fresh-1");
    assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "fresh-2");
    assert.equal(seen[1]["if-none-match"], undefined, `${JSON.stringify(extra)} must not be cached`);
  }
});

test("request Cache-Control: no-store bypasses read and write", async () => {
  const u = url();
  const seen = [];
  let n = 0;
  const fetchFn = async (_u, opts) => {
    const h = sentHeaders(opts);
    seen.push(h);
    if (h["if-none-match"]?.[0] === '"v1"') return resp("", { status: 304 });
    n++;
    return resp(`body-${n}`, { headers: { etag: n === 1 ? '"v1"' : '"v2"' } });
  };
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-1");
  assert.equal(
    await fetchTextCached(u, { headers: { "Cache-Control": "no-store" } }, 0, fetchFn),
    "body-2",
  );
  assert.equal(seen[1]["if-none-match"], undefined, "no-store request must not revalidate from cache");
  // The no-store response was not stored either: next plain request still
  // revalidates with the original validator and gets the original body.
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-1");
  assert.equal(seen[2]["if-none-match"]?.[0], '"v1"');
});

test("a 200 without validators evicts the stale entry for that key", async () => {
  const u = url();
  const seen = [];
  let n = 0;
  const fetchFn = async (_u, opts) => {
    const h = sentHeaders(opts);
    seen.push(h);
    n++;
    if (n === 1) return resp("body-1", { headers: { etag: '"v1"' } });
    if (n === 2) return resp("body-2"); // changed, no validators any more
    if (h["if-none-match"]) return resp("", { status: 304 });
    return resp("body-3");
  };
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-1");
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-2");
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-3");
  assert.equal(seen[2]["if-none-match"], undefined, "stale validator must not be replayed");
});

test("non-GET and caller-conditional requests bypass the cache", async () => {
  const u = url();
  const seen = [];
  const fetchFn = async (_u, opts) => {
    const h = sentHeaders(opts);
    seen.push({ method: opts.method || "GET", h });
    if (h["if-none-match"]?.[0] === '"v1"') return resp("", { status: 304 });
    if ((opts.method || "GET") === "POST") return resp("posted", { headers: { etag: '"v9"' } });
    if (h["if-none-match"]) return resp("caller-fresh", { headers: { etag: '"v8"' } });
    return resp("body-1", { headers: { etag: '"v1"' } });
  };
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-1");
  assert.equal(await fetchTextCached(u, { method: "POST", body: "x" }, 0, fetchFn), "posted");
  assert.equal(seen[1].h["if-none-match"], undefined, "POST must not carry the GET validator");
  assert.equal(
    await fetchTextCached(u, { headers: { "If-None-Match": '"caller"' } }, 0, fetchFn),
    "caller-fresh",
  );
  assert.equal(seen[2].h["if-none-match"]?.[0], '"caller"', "caller's own validator must not be overwritten");
  // Neither bypassed response overwrote the stored GET entry.
  assert.equal(await fetchTextCached(u, {}, 0, fetchFn), "body-1");
  assert.equal(seen[3].h["if-none-match"]?.[0], '"v1"');
});

test("Headers instance and pair-array headers survive intact", async () => {
  const seen = [];
  const fetchFn = async (_u, opts) => { seen.push(sentHeaders(opts)); return resp("ok"); };
  await fetchTextCached(url(), { headers: new Headers({ "X-Custom": "yes", Accept: "text/html" }) }, 0, fetchFn);
  assert.equal(seen[0]["x-custom"]?.[0], "yes", "spreading a Headers instance must not lose headers");
  assert.equal(seen[0].accept?.[0], "text/html");
  await fetchTextCached(url(), { headers: [["X-Pair", "1"], ["Accept", "application/json"]] }, 0, fetchFn);
  assert.equal(seen[1]["x-pair"]?.[0], "1");
  assert.equal(seen[1].accept?.[0], "application/json");
});

test("caller Accept-Encoding overrides the default exactly once, any casing", async () => {
  const seen = [];
  const fetchFn = async (_u, opts) => { seen.push(sentHeaders(opts)); return resp("ok"); };
  await fetchTextCached(url(), { headers: { "accept-encoding": "identity" } }, 0, fetchFn);
  assert.deepEqual(seen[0]["accept-encoding"], ["identity"]);
  await fetchTextCached(url(), {}, 0, fetchFn);
  assert.deepEqual(seen[1]["accept-encoding"], ["gzip, deflate"]);
});

test("retries are capped: retries=10 makes at most 4 attempts", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return resp("", { status: 503 }); };
  await assert.rejects(fetchTextCached(url(), {}, 10, fetchFn), /HTTP 503/);
  assert.equal(calls, 4, "1 initial attempt + at most 3 retries");
});

test("retries=Infinity is capped too", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return resp("", { status: 503 }); };
  await assert.rejects(fetchTextCached(url(), {}, Infinity, fetchFn), /HTTP 503/);
  assert.equal(calls, 4);
});

test("invalid retry counts make exactly one attempt and throw the real error", async () => {
  for (const retries of [NaN, -1, -Infinity]) {
    let calls = 0;
    const fetchFn = async () => { calls++; return resp("", { status: 503 }); };
    await assert.rejects(fetchTextCached(url(), {}, retries, fetchFn), /HTTP 503/);
    assert.equal(calls, 1, `retries=${retries}`);
  }
});

test("normal retry contract unchanged: retries=1 retries 5xx once, 0 does not", async () => {
  let c = 0;
  const flaky = async () => { c++; return c === 1 ? resp("", { status: 503 }) : resp("ok"); };
  assert.equal(await fetchTextCached(url(), {}, 1, flaky), "ok");
  assert.equal(c, 2);
  let c0 = 0;
  const down = async () => { c0++; return resp("", { status: 503 }); };
  await assert.rejects(fetchTextCached(url(), {}, 0, down), /HTTP 503/);
  assert.equal(c0, 1);
});
