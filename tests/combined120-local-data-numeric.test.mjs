// Package 120 (local-data numeric/shape hardening).
// Defects on the base module:
//  1. fileMaxBytes: Infinity disabled the per-file byte cap entirely (one
//     oversized retail JSON read+parsed whole at preload); NaN/a string
//     rejected every file (stat size <= NaN is false), silently emptying
//     the whole local dataset.
//  2. stripEvidence recursed without a depth bound: a deeply nested (but
//     under the byte cap) file overflowed the stack, the RangeError was
//     swallowed, and the country's whole dataset vanished as null.
//  3. coverage() passed verifiedAt/confidence through unchecked: object/
//     array values from a malformed file leaked structured internals into
//     the public coverage shape instead of string|null.
//  4. load(Object.create(null)) threw TypeError from String(cc) instead of
//     returning null like any other non-country input.
// Run: node --test tests/combined120-local-data-numeric.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalData, LOCAL_FILE_MAX_BYTES } from "../local-data.js";

const row = (extra = {}) => JSON.stringify({
  country: "AA", verifiedAt: "2026-12-01", confidence: "high",
  gold: { vatPct: 15 }, silver: { vatPct: 15 },
  sources: [{ name: "Official", quote: "verbatim evidence" }],
  ...extra,
});

// Injected fs seams: one allowlisted country AA whose stat size and body
// the test controls, with a read counter.
function seam({ size, body }) {
  let reads = 0;
  return {
    reads: () => reads,
    opts: {
      dir: new URL("file:///fixture/"),
      readdir: () => ["AA.json"],
      stat: () => ({ size }),
      readFile: () => { reads++; return body; },
    },
  };
}

test("fileMaxBytes Infinity/NaN/string fall back to the documented cap", () => {
  for (const bad of [Infinity, NaN, "256k", -1, 0, null]) {
    // Oversized file must never be read, whatever the cap input was.
    const big = seam({ size: LOCAL_FILE_MAX_BYTES + 1, body: row() });
    const apiBig = createLocalData({ ...big.opts, fileMaxBytes: bad });
    assert.equal(apiBig.load("AA"), null, `cap=${String(bad)} must not admit oversized file`);
    assert.equal(big.reads(), 0, `cap=${String(bad)} oversized file must not be read`);
    // A normal file must still load: a malformed cap is not "reject all".
    const small = seam({ size: 1024, body: row() });
    const apiSmall = createLocalData({ ...small.opts, fileMaxBytes: bad });
    assert.ok(apiSmall.load("AA")?.gold, `cap=${String(bad)} must fall back, not empty the dataset`);
  }
  // A real smaller cap is still honoured exactly.
  const s = seam({ size: 2048, body: row() });
  assert.equal(createLocalData({ ...s.opts, fileMaxBytes: 1024 }).load("AA"), null);
  assert.equal(s.reads(), 0);
});

test("deeply nested file loads with the deep branch cut, quote still stripped", () => {
  const depth = 5000;
  const nested = "[".repeat(depth) + "1" + "]".repeat(depth);
  const body = `{"country":"AA","verifiedAt":"2026-12-01","confidence":"high",`
    + `"gold":{"vatPct":15,"deep":${nested}},"silver":{"vatPct":15},`
    + `"sources":[{"name":"Official","quote":"verbatim evidence"}]}`;
  const s = seam({ size: body.length, body });
  const api = createLocalData(s.opts);
  const d = api.load("AA");
  assert.ok(d?.gold, "country dataset must survive a deep branch");
  assert.equal(d.gold.vatPct, 15);
  assert.equal(d.sources[0].quote, undefined, "evidence quote never leaves the server");
  // The retained structure is depth-bounded (walk it iteratively).
  let cur = d.gold.deep, levels = 0;
  while (Array.isArray(cur)) { levels++; cur = cur[0]; }
  assert.ok(levels <= 64, `retained depth ${levels} must be bounded`);
  assert.ok(Object.isFrozen(d.gold));
});

test("coverage verifiedAt/confidence are bounded strings or null", () => {
  const body = row({ verifiedAt: { quote: "x", nested: [1, 2] }, confidence: ["high"] });
  const s = seam({ size: body.length, body });
  const [cov] = createLocalData(s.opts).coverage();
  assert.equal(cov.verifiedAt, null);
  assert.equal(cov.confidence, null);
  assert.deepEqual(cov.metals, ["gold", "silver"]);

  const long = row({ verifiedAt: "2026-12-01" + "x".repeat(500), confidence: "y".repeat(500) });
  const s2 = seam({ size: long.length, body: long });
  const [cov2] = createLocalData(s2.opts).coverage();
  assert.ok(typeof cov2.verifiedAt === "string" && cov2.verifiedAt.length <= 64);
  assert.ok(typeof cov2.confidence === "string" && cov2.confidence.length <= 64);

  const ok = seam({ size: 1024, body: row() });
  const [cov3] = createLocalData(ok.opts).coverage();
  assert.equal(cov3.verifiedAt, "2026-12-01");
  assert.equal(cov3.confidence, "high");
});

test("load of non-string junk returns null, never throws", () => {
  const s = seam({ size: 1024, body: row() });
  const api = createLocalData(s.opts);
  for (const junk of [Object.create(null), Symbol("AA"), { toString() { throw new Error("boom"); } }, 42, null, undefined, ["AA"]]) {
    assert.equal(api.load(junk), null, `load(${typeof junk}) must be null`);
  }
  assert.ok(api.load("aa")?.gold, "normal path unchanged");
});
