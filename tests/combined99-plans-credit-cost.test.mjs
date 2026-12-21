// combined99-plans-credit-cost.test.mjs — creditCostFor must price the
// route Express actually serves. The app sets neither "case sensitive
// routing" nor "strict routing", so Express matches /V1/OVERVIEW and
// /v1/overview/ to the overview handler — but creditCostFor matched the
// path literally, so those spellings were charged the 1-credit single
// price for a 25-credit overview (likewise rates/symbols/local/MCP).
import test from "node:test";
import assert from "node:assert/strict";
import { creditCostFor, CREDIT_COSTS } from "../plans.js";

test("credit cost: canonical spellings keep their prices", () => {
  assert.equal(creditCostFor("/v1/overview"), CREDIT_COSTS.overview);
  assert.equal(creditCostFor("/v1/chart/GOLD"), CREDIT_COSTS.chart);
  assert.equal(creditCostFor("/v1/rates"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/currencies"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/symbols"), CREDIT_COSTS.symbols);
  assert.equal(creditCostFor("/v1/local"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/local/EG"), CREDIT_COSTS.local);
  assert.equal(creditCostFor("/v1/price/GOLD"), CREDIT_COSTS.single);
  assert.equal(creditCostFor("/v1/usage"), CREDIT_COSTS.single);
});

test("credit cost: trailing slash does not discount the route", () => {
  assert.equal(creditCostFor("/v1/overview/"), CREDIT_COSTS.overview);
  assert.equal(creditCostFor("/v1/rates/"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/currencies/"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/symbols/"), CREDIT_COSTS.symbols);
  assert.equal(creditCostFor("/v1/local/"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/local/EG/"), CREDIT_COSTS.local);
  assert.equal(creditCostFor("/v1/chart/GOLD/"), CREDIT_COSTS.chart);
});

test("credit cost: letter case does not discount the route", () => {
  assert.equal(creditCostFor("/V1/OVERVIEW"), CREDIT_COSTS.overview);
  assert.equal(creditCostFor("/V1/Rates"), CREDIT_COSTS.rates);
  assert.equal(creditCostFor("/v1/SYMBOLS"), CREDIT_COSTS.symbols);
  assert.equal(creditCostFor("/V1/LOCAL/eg"), CREDIT_COSTS.local);
  assert.equal(creditCostFor("/V1/CHART/gold"), CREDIT_COSTS.chart);
  assert.equal(creditCostFor("/V1/Overview/"), CREDIT_COSTS.overview);
});

test("credit cost: MCP spelling variants price by tool, not as single", () => {
  const call = (name, args) => ({ method: "tools/call", params: { name, arguments: args } });
  assert.equal(creditCostFor("/mcp", call("get_prices")), CREDIT_COSTS.overview);
  assert.equal(creditCostFor("/MCP", call("get_prices")), CREDIT_COSTS.overview);
  assert.equal(creditCostFor("/mcp/", call("get_history")), CREDIT_COSTS.chart);
  assert.equal(creditCostFor("/Mcp/", call("list_symbols")), CREDIT_COSTS.symbols);
  assert.equal(creditCostFor("/mcp", call("get_price")), CREDIT_COSTS.single);
});

test("credit cost: unknown and empty paths stay single, never free", () => {
  assert.equal(creditCostFor("/v1/nope"), CREDIT_COSTS.single);
  assert.equal(creditCostFor("/"), CREDIT_COSTS.single);
  assert.equal(creditCostFor(""), CREDIT_COSTS.single);
  assert.equal(creditCostFor(undefined), CREDIT_COSTS.single);
  assert.equal(creditCostFor("/v1/overview/extra"), CREDIT_COSTS.single);
});
