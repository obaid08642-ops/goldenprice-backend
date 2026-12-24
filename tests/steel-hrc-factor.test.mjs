// STEELHRC unit contract: the CME HRC contract is quoted in USD per
// SHORT ton, while the catalog canonical unit is USD per metric ton
// (U.ton()). Without a feed factor the short-ton quote shipped labelled
// "per metric ton" — live 2026-12-24 the page showed 1,492 USD/metric
// ton for a 1,493 USD/short-ton quote (true metric value ~1,646), i.e.
// ~9.3% low. SOYMEAL (CME ZM, also USD/short ton) already carries the
// 1.10231 short->metric factor; HRC must carry the same.
// Run: node --test tests/steel-hrc-factor.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BY_SYM } from "../catalog.js";

const hrc = BY_SYM.STEELHRC;

test("STEELHRC feed factor converts short ton to metric tonne", () => {
  assert.equal(hrc.factor, 1.10231);
  assert.equal(hrc.factor, BY_SYM.SOYMEAL.factor);
});

test("a 1,493 USD/short-ton quote canonicalises to ~1,646 USD/metric ton", () => {
  const canonical = 1493 * hrc.factor;
  assert.ok(Math.abs(canonical - 1645.75) < 0.5, String(canonical));
  assert.ok(canonical > hrc.min && canonical < hrc.max);
});

test("shortton display unit round-trips back to the quoted figure", () => {
  const short = hrc.units.find((u) => u.key === "shortton");
  assert.ok(short);
  const canonical = 1493 * hrc.factor;
  assert.ok(Math.abs(canonical * short.f - 1493) < 0.5);
  assert.equal(hrc.units.find((u) => u.key === "ton").f, 1);
});
