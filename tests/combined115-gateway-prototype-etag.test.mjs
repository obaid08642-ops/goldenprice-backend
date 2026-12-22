// Package 115 (local only): gateway snapshot prototype symbols + ETag "*".
import test from "node:test";
import assert from "node:assert/strict";
import { catalogEntry, priceFor, overviewFor, etagMatches } from "../gateway/src/snapshot.js";

const SNAP = {
  updated: "2026-12-22T00:00:00Z",
  items: { GOLD: { price: 2600 } },
  catalog: [{ sym: "GOLD", name: "Gold", kind: "precious" }],
  catalogBySym: { GOLD: { sym: "GOLD", name: "Gold", kind: "precious" } },
};
const REC = { plan: "starter", scopes: ["all"] };

test("prototype names are unknown symbols (404), never inherited entries", () => {
  for (const sym of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
    assert.equal(catalogEntry(SNAP, sym), undefined, sym);
    assert.equal(priceFor(SNAP, sym).status, 404, sym);
  }
});

test("real symbols still resolve; overview unchanged", () => {
  assert.equal(catalogEntry(SNAP, "GOLD").kind, "precious");
  assert.equal(priceFor(SNAP, "GOLD").body.price, 2600);
  assert.deepEqual(Object.keys(overviewFor(SNAP, REC).items), ["GOLD"]);
  assert.equal(priceFor(SNAP, "NOPE").status, 404);
});

test("If-None-Match: * matches any current representation (RFC 9110)", () => {
  assert.ok(etagMatches("*", '"abc"'));
  assert.ok(etagMatches(' "x" , * ', '"abc"'));
  assert.ok(etagMatches('W/"abc"', '"abc"'));
  assert.ok(!etagMatches('"def"', '"abc"'));
  assert.ok(!etagMatches("", '"abc"'));
  assert.ok(!etagMatches(null, '"abc"'));
});
