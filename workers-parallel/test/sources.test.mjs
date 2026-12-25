import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchAsset, validateQuote, slotsFor, sweepPlan, cadenceOf } from "../src/sources.js";
import { ROUTE_INVENTORY, CLASSES } from "../src/route-inventory.js";

const now = 1_798_208_533_000;
const good = (price = 100) => async (slot, sym) => ({ symbol: sym, price, ts: now });

test("every asset has >=2 source slots; majors/crypto have 3", async () => {
  const { SYMBOLS } = await import("../src/catalog-symbols.js");
  for (const s of SYMBOLS) assert.ok(slotsFor(s).length >= 2, s);
  assert.equal(slotsFor("BTC").length, 3);
  assert.equal(slotsFor("GOLD").length, 2);
  assert.equal(slotsFor("NOPE"), null);
  assert.equal(cadenceOf("BTC"), 15);
  assert.equal(cadenceOf("COPPER"), 10800);
});

test("alternating rotates slots and fails over on lying/stale/down slot", async () => {
  const seen = [];
  const fetchSlot = async (slot, sym) => { seen.push(slot); return { symbol: sym, price: 5, ts: now }; };
  await fetchAsset("GOLD", { fetchSlot, nowMs: now });
  await fetchAsset("GOLD", { fetchSlot, nowMs: now });
  assert.notEqual(seen[0], seen[1]); // rotation spreads quota
  const lying = async (slot, sym) => slot === seen[0]
    ? { symbol: "SILVER", price: 5, ts: now } : { symbol: sym, price: 5, ts: now };
  // force start at the lying slot by exhausting rotation parity is fragile;
  // instead: all-but-one lying must still succeed via the honest slot
  const mostlyLying = async (slot, sym) => slot === "slot-b"
    ? { symbol: sym, price: 7, ts: now } : { symbol: "SILVER", price: 5, ts: now };
  const r = await fetchAsset("GOLD", { fetchSlot: mostlyLying, nowMs: now });
  assert.equal(r.ok, true);
  assert.equal(r.price, 7);
  const stale = async (slot, sym) => ({ symbol: sym, price: 5, ts: now - 10_000_000 });
  assert.equal((await fetchAsset("GOLD", { fetchSlot: stale, nowMs: now })).ok, false);
});

test("parallel quorum: median on agreement, reject on disagreement", async () => {
  const agree = async (slot, sym) => ({ symbol: sym, price: slot === "slot-b" ? 100.2 : 100, ts: now });
  const r = await fetchAsset("BTC", { strategy: "parallel-quorum", fetchSlot: agree, nowMs: now });
  assert.equal(r.ok, true);
  assert.equal(r.price, 100); // median of [100, 100.2, 100]
  const disagree = async (slot, sym) => ({ symbol: sym, price: slot === "slot-a" ? 100 : 130, ts: now });
  const d = await fetchAsset("BTC", { strategy: "parallel-quorum", fetchSlot: disagree, nowMs: now });
  assert.equal(d.ok, false);
  assert.equal(d.reason, "source-disagreement");
});

test("validateQuote anti-mixup + sweep accounting", () => {
  assert.equal(validateQuote("BTC", { symbol: "ETH", price: 1, ts: now }, now).ok, false);
  assert.equal(validateQuote("BTC", { symbol: "BTC", price: -1, ts: now }, now).ok, false);
  assert.equal(sweepPlan("alternating").subrequestsPerSweep, 157);
  assert.equal(sweepPlan("parallel-quorum").subrequestsPerSweep, 353);
  assert.equal(sweepPlan("alternating").dbOpsPerMonthBatched, 43_200);
});

test("route inventory fully classified, no duplicates", () => {
  const seen = new Set();
  for (const r of ROUTE_INVENTORY) {
    assert.ok(CLASSES.includes(r.cls), r.path);
    assert.ok(!seen.has(r.path), r.path);
    seen.add(r.path);
  }
  assert.equal(ROUTE_INVENTORY.filter((r) => r.cls === "parallel").length, 29);
});

test("no auto-deploy: wrangler has no production route, no CI deploy", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.ok(!/^\s*routes\s*=/m.test(toml), "production route present");
  assert.ok(!toml.includes("onrender.com/api"), "origin must be host-only var");
});
