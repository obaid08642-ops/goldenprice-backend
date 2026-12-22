// Slice 107: market/exchange lookups by caller-supplied name inherited
// Object.prototype members. isOpen("constructor") read .windows off a
// function and threw TypeError instead of failing open like any unknown
// market; classFor returned market=[Function: Object] for a stock
// slugged "constructor". Prototype names are unknown markets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpen, msUntilOpen, classFor } from "../cadence.js";

const PROTO = ["constructor", "toString", "valueOf", "__proto__", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString"];

test("prototype market names fail open, never throw", () => {
  for (const k of PROTO) {
    assert.equal(isOpen(k), true, k);
    assert.equal(msUntilOpen(k), 0, k);
  }
});

test("prototype slugs fall back to nyse, never a function", () => {
  for (const k of PROTO) {
    assert.equal(classFor({ slug: k, kind: "stock" }).market, "nyse", k);
    assert.equal(classFor({ slug: k, kind: "index" }).market, "nyse", k);
  }
});

test("real markets and mappings unchanged", () => {
  assert.equal(isOpen("crypto"), true);
  assert.equal(classFor({ slug: "saudi-aramco", kind: "stock" }).market, "tadawul");
  assert.equal(classFor({ slug: "sp500", kind: "index" }).market, "nyse");
  assert.equal(classFor({ slug: "gold" }).market, "cme");
  assert.equal(isOpen("no-such-market"), true);
  assert.equal(msUntilOpen("no-such-market"), 0);
});
