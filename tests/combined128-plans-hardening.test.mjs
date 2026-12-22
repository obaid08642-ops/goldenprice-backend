import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANS, creditCostFor, effectiveLimits, inScope, isGrandfathered, validateScopes } from "../plans.js";

const compare = (symbols) =>
  creditCostFor("/mcp", { method: "tools/call", params: { name: "compare_assets", arguments: { symbols } } });

test("128 compare_assets charges unique normalized symbols, like the handler dedupes", () => {
  assert.equal(compare(["GOLD", "gold", "SILVER"]), 2);
  assert.equal(compare(Array(10000).fill("GOLD")), 1);
  assert.equal(compare(["GOLD", "SILVER", "BTC"]), 3);
  assert.equal(compare([]), 1);
  assert.equal(compare("GOLD"), 1);
  assert.equal(compare([null, "NULL", "BTC"]), 2); // handler String(s).toUpperCase()s then dedupes
});

test("128 grandfathering needs a real approval instant, not a truthy poison value", () => {
  assert.equal(isGrandfathered("pro", true), false);
  assert.equal(isGrandfathered("pro", []), false);
  assert.equal(isGrandfathered("pro", {}), false);
  assert.equal(isGrandfathered("pro", 0), false);
  assert.equal(isGrandfathered("pro", "2026-12-10T00:00:00Z"), true);
  assert.equal(isGrandfathered("pro", Date.parse("2026-12-10T00:00:00Z")), true);
  assert.equal(isGrandfathered("pro", new Date("2026-12-10T00:00:00Z")), true);
  assert.equal(isGrandfathered("pro", "2026-12-12T00:00:00Z"), false);
  assert.equal(isGrandfathered("pro", "2026-12-10T00:00:00Z", true), false);
});

test("128 inScope never throws on a missing catalog item", () => {
  assert.equal(inScope(["kind:crypto"], null), false);
  assert.equal(inScope(["kind:crypto"], undefined), false);
  assert.equal(inScope(["all"], null), true);
  assert.equal(inScope(["kind:crypto"], { sym: "BTC", kind: "crypto" }), true);
  assert.equal(inScope(null, { sym: "BTC", kind: "crypto" }), false);
});

test("128 effectiveLimits does not share the plan kinds array", () => {
  const lim = effectiveLimits("starter");
  lim.kinds.push("industrial");
  assert.deepEqual(PLANS.starter.kinds, ["precious", "crypto", "energy", "forex"]);
  assert.deepEqual(effectiveLimits("starter").kinds, ["precious", "crypto", "energy", "forex"]);
});

test("128 validateScopes: localCountries must be a real list, duplicate syms count once", () => {
  assert.match(validateScopes("local", ["cc:EG"], {}, 123), /no local dataset/);
  assert.match(validateScopes("local", ["cc:EG"], {}, "XEGX"), /no local dataset/);
  assert.equal(validateScopes("local", ["cc:EG"], {}, ["EG", "SA"]), null);
  const bySym = { GOLD: { kind: "precious" } };
  assert.equal(validateScopes("starter", Array(26).fill("sym:GOLD"), bySym), null);
  const many = {};
  const scopes = [];
  for (let i = 0; i < 26; i++) { many["S" + i] = { kind: "crypto" }; scopes.push("sym:S" + i); }
  assert.match(validateScopes("starter", scopes, many), /up to 25/);
});
