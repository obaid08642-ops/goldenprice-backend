// Accept-Encoding negotiation (slice 89): an explicit gzip refusal
// (gzip;q=0) must never be served Content-Encoding: gzip, on either
// origin-gzip path — gzipJson (api-limits.js, /v1 + /mcp res.json) or
// sendSnapshot (snapshot-cache.js, pre-gzipped shared snapshots).
// q values, "*" and "identity" are honoured; ETag/Vary/Cache-Control
// semantics are unchanged across the identity and gzip variants.
// Run: node --test tests/gzip-accept-encoding-q0.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { gzipJson } from "../api-limits.js";
import { SnapshotCache, sendSnapshot } from "../snapshot-cache.js";

const payload = {
  items: Object.fromEntries(
    Array.from({ length: 164 }, (_, i) => [`SYM${i}`, { price: i * 1.5, spark: [1, 2, 3, 4, 5, 6, 7, 8] }]),
  ),
};
const jsonBuf = Buffer.from(JSON.stringify(payload));

// [Accept-Encoding header (undefined = absent), expectGzip, why]
const CASES = [
  ["gzip", true, "plain gzip"],
  ["gzip, deflate, br", true, "browser list"],
  ["gzip;q=0.5", true, "fractional q still accepts"],
  ["gzip;q=1.0", true, "q=1.0"],
  ["gzip;q=0", false, "explicit refusal"],
  ["gzip;q=0.0", false, "explicit refusal, decimal zero"],
  ["gzip;q=0.000", false, "explicit refusal, three decimals"],
  ["GZIP ; Q=0", false, "case/space-insensitive refusal"],
  ["GZIP", true, "coding tokens are case-insensitive"],
  ["gzip ; q = 0", false, "whitespace around q parameter"],
  ["gzip;q=0, deflate, br", false, "refusal among other codings"],
  ["deflate, br, gzip;q=0", false, "refusal last in list"],
  ["gzip;q=0, *;q=1", false, "explicit refusal beats wildcard"],
  ["gzip;q=1, gzip;q=0", false, "duplicate: a refusal anywhere wins"],
  ["x-gzip;q=0", false, "x-gzip alias refusal"],
  ["x-gzip", true, "x-gzip alias accepts"],
  ["xgzip", false, "look-alike token is not gzip"],
  ["gzip2", false, "look-alike token is not gzip"],
  ["*", true, "wildcard accepts gzip"],
  ["*;q=0.5", true, "wildcard fractional q"],
  ["*;q=0", false, "wildcard refusal"],
  ["*;q=0, gzip;q=0.5", true, "explicit gzip beats wildcard refusal"],
  ["*;q=0, identity;q=1", false, "only identity acceptable"],
  ["identity", false, "identity only"],
  ["identity;q=1, gzip;q=0", false, "identity preferred, gzip refused"],
  ["identity;q=0, gzip", true, "identity refused, gzip accepted"],
  ["identity;q=0, *;q=0.5", true, "identity refused, wildcard allows gzip"],
  ["gzip;q=0.2, identity;q=0.8", false, "identity explicitly preferred over gzip"],
  ["gzip;q=0.8, identity;q=0.2", true, "gzip explicitly preferred over identity"],
  ["gzip;q=0.8, identity;q=0.8", true, "tie: gzip (egress saving), both acceptable"],
  ["gzip;q=0.2, *;q=0.8", false, "identity inherits wildcard q above explicit gzip q"],
  ["gzip;q=abc", false, "malformed q fails closed to identity"],
  ["gzip;foo=bar;q=0", false, "q honoured among other parameters"],
  ["", false, "empty header: identity only"],
  [undefined, false, "absent header: identity (unchanged legacy behaviour)"],
];

function fakeRes() {
  return {
    headers: {}, statusCode: 200, body: null,
    set(k, v) { if (typeof k === "object") Object.assign(this.headers, k); else this.headers[k] = v; return this; },
    get(k) { return this.headers[k]; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = Buffer.from(JSON.stringify(b)); return this; },
    end(b) { this.body = b ?? Buffer.alloc(0); return this; },
  };
}

for (const [accept, expectGzip, why] of CASES) {
  test(`gzipJson Accept-Encoding ${JSON.stringify(accept)} -> ${expectGzip ? "gzip" : "identity"} (${why})`, () => {
    const req = {
      headers: accept === undefined ? {} : { "accept-encoding": accept },
      reported: 0,
      onApiBytes(n) { this.reported = n; },
    };
    const res = fakeRes();
    gzipJson(req, res, () => {});
    res.json(payload);
    assert.equal(res.headers.Vary, "Accept-Encoding");
    assert.equal(Number(res.headers["Content-Length"]), res.body.length);
    assert.equal(req.reported, res.body.length, "bytes reported are bytes sent");
    if (expectGzip) {
      assert.equal(res.headers["Content-Encoding"], "gzip");
      assert.deepEqual(JSON.parse(zlib.gunzipSync(res.body).toString()), payload);
    } else {
      assert.equal(res.headers["Content-Encoding"], undefined);
      assert.deepEqual(res.body, jsonBuf);
    }
  });
}

test("sendSnapshot honours the same Accept-Encoding matrix, ETag/cache headers identical per variant", async () => {
  const cache = new SnapshotCache();
  const got = await cache.get("ov", 10000, async () => payload);
  assert.ok(got.entry.gz.length < got.entry.json.length);
  for (const [accept, expectGzip, why] of CASES) {
    let reported = 0;
    const req = {
      headers: accept === undefined ? {} : { "accept-encoding": accept },
      onApiBytes(n) { reported = n; },
    };
    const res = fakeRes();
    sendSnapshot(req, res, got, 10);
    const label = `${JSON.stringify(accept)} (${why})`;
    // Cache semantics do not depend on the negotiated coding: same ETag,
    // same Cache-Control, Vary always names Accept-Encoding.
    assert.equal(res.headers.ETag, got.entry.etag, label);
    assert.equal(res.headers["Cache-Control"], "private, max-age=10", label);
    assert.equal(res.headers.Vary, "Accept-Encoding", label);
    assert.equal(Number(res.headers["Content-Length"]), res.body.length, label);
    assert.equal(reported, res.body.length, label);
    if (expectGzip) {
      assert.equal(res.headers["Content-Encoding"], "gzip", label);
      assert.equal(res.body, got.entry.gz, label);
    } else {
      assert.equal(res.headers["Content-Encoding"], undefined, label);
      assert.equal(res.body, got.entry.json, label);
    }
  }
});

test("sendSnapshot: If-None-Match still 304s (no body, no bytes) when gzip is refused", async () => {
  const cache = new SnapshotCache();
  const got = await cache.get("ov", 10000, async () => payload);
  for (const accept of ["gzip;q=0", "gzip", "*;q=0"]) {
    let reported = 0;
    const res = fakeRes();
    sendSnapshot(
      { headers: { "accept-encoding": accept, "if-none-match": got.entry.etag }, onApiBytes(n) { reported = n; } },
      res, got, 10,
    );
    assert.equal(res.statusCode, 304, accept);
    assert.equal(res.body.length, 0, accept);
    assert.equal(res.headers["Content-Encoding"], undefined, accept);
    assert.equal(res.headers.ETag, got.entry.etag, accept);
    assert.equal(reported, 0, accept);
  }
});
