// combined93: admin-fail spray scan scale + prototype-poisoned lookup
// tables (catalog / partners). Each test fails on the pre-fix code.
import test from "node:test";
import assert from "node:assert/strict";
import { AdminFailTracker } from "../server-hardening.js";
import {
  BY_SYM, BY_SLUG, COUNTRY_DEFAULT_UNIT, COUNTRY_ASSET_DEFAULT_UNIT,
  FUEL_UNIT_BY_COUNTRY, AGRI_UNIT_BY_COUNTRY, defaultUnitFor,
} from "../catalog.js";
import { defaultPartnerConfig, publicPartnerConfig } from "../partners.js";

// 93a: once the fail map hit its cap, recordFailure for every NEW ip
// scanned the whole map looking for an expired record before evicting
// the oldest. Client IPs come from the first X-Forwarded-For entry, so
// one host can spray distinct IPs: fill the 10k cap, then every further
// 401 paid an O(maxKeys) scan (~0.5ms CPU/req measured at 10k keys,
// 2000 sprays = ~1.05s) — the memory bound itself became a CPU DoS.
// Insertion order is expiry order (until = creation + windowMs, and a
// refreshed record re-inserts at the end), so the oldest record is the
// earliest to expire and evicting it directly preserves the semantics
// in O(1). Counted deterministically via an instrumented Map, not timed.
test("93a admin-fail spray at the cap is O(1), not a full-map scan", () => {
  const a = new AdminFailTracker({ maxKeys: 10000, threshold: 10, windowMs: 900000 });
  const t0 = 5_000_000;
  for (let i = 0; i < 10000; i++) a.recordFailure("ip" + i, t0);
  assert.equal(a.size, 10000);

  class CountingMap extends Map {
    constructor(entries) { super(entries); this.scanned = 0; }
    *[Symbol.iterator]() { for (const e of super[Symbol.iterator]()) { this.scanned += 1; yield e; } }
    *entries() { for (const e of super.entries()) { this.scanned += 1; yield e; } }
  }
  const counting = new CountingMap(a.fails);
  a.fails = counting;
  for (let i = 0; i < 100; i++) a.recordFailure("spray" + i, t0 + 1000);
  assert.equal(a.size, 10000); // still bounded
  assert.ok(counting.scanned <= 100,
    `spray scanned ${counting.scanned} records for 100 new IPs (full-map scan = 1,000,000)`);
});

test("93a eviction semantics: expired first, sub-threshold before locked, lock survives spray", () => {
  const a = new AdminFailTracker({ maxKeys: 3, threshold: 2, windowMs: 1000 });
  a.recordFailure("old", 0);              // until 1000
  a.recordFailure("locked", 500);
  a.recordFailure("locked", 501);         // locked until 1500
  a.recordFailure("third", 600);          // cap reached
  assert.equal(a.locked("locked", 700), true);
  a.recordFailure("new", 1200);           // "old" expired by now: it is evicted
  assert.equal(a.size, 3);
  assert.equal(a.locked("locked", 1200), true); // lock not evicted
  a.recordFailure("newer", 1250);         // none expired: oldest sub-threshold ("third") evicted, lock survives
  assert.equal(a.size, 3);
  assert.equal(a.fails.has("third"), false);
  assert.equal(a.locked("locked", 1250), true); // spray cannot unlock a locked IP while sub-threshold records exist
});

// 93b: the catalog lookup tables were plain objects, so a poisoned key
// resolved to an inherited Object.prototype member instead of "unknown":
// BY_SLUG["constructor"] was a function, BY_SLUG["__proto__"] was
// Object.prototype itself — truthy, so every `if (!asset) 404`-style
// guard downstream (server.js / clients.js / data-quality.js read
// BY_SYM[sym] exactly that way) treated it as a real asset. Same class
// as the plans.js prototype bypass (86), in the tables themselves.
// Unknown keys must be undefined; real keys unchanged.
test("93b catalog lookup tables reject prototype-poisoned keys", () => {
  for (const key of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", "nope"]) {
    assert.equal(BY_SYM[key], undefined, `BY_SYM[${key}]`);
    assert.equal(BY_SLUG[key], undefined, `BY_SLUG[${key}]`);
    assert.equal(COUNTRY_DEFAULT_UNIT[key], undefined, `COUNTRY_DEFAULT_UNIT[${key}]`);
    assert.equal(FUEL_UNIT_BY_COUNTRY[key], undefined, `FUEL_UNIT_BY_COUNTRY[${key}]`);
    assert.equal(COUNTRY_ASSET_DEFAULT_UNIT[key], undefined, `COUNTRY_ASSET_DEFAULT_UNIT[${key}]`);
    assert.equal(AGRI_UNIT_BY_COUNTRY[key], undefined, `AGRI_UNIT_BY_COUNTRY[${key}]`);
  }
  assert.equal(COUNTRY_ASSET_DEFAULT_UNIT.IN["constructor"], undefined);
  assert.equal(AGRI_UNIT_BY_COUNTRY.IN["__proto__"], undefined);
  // Real entries and resolvers unchanged.
  assert.equal(BY_SYM.GOLD.slug, "gold");
  assert.equal(BY_SLUG.gold.sym, "GOLD");
  assert.equal(COUNTRY_DEFAULT_UNIT.EG, "gram");
  assert.equal(FUEL_UNIT_BY_COUNTRY.US, "gallon");
  assert.equal(defaultUnitFor("IN", BY_SLUG.gold), "g10");
  assert.equal(defaultUnitFor("__proto__", BY_SLUG.gold), "gram");
  assert.equal(defaultUnitFor("constructor", BY_SLUG.gasoline), "litre");
});

// 93c: same class in partners.js — publicPartnerConfig tested placement
// ids with `partners[pl.primary]`, so a poisoned stored config naming
// "constructor"/"__proto__" as a placement passed the truthiness check
// and was served publicly as a placement pointing at no partner.
// Placements may only name partners actually present in the public view.
test("93c public partner placements reject prototype-poisoned ids", () => {
  const cfg = defaultPartnerConfig();
  cfg.placements.gold = { primary: "constructor", secondary: "__proto__" };
  cfg.placements.fx = { primary: "toString", secondary: "tradingview" };
  const pub = publicPartnerConfig(cfg);
  assert.deepEqual(Object.keys(pub.partners), ["tradingview"]);
  assert.equal(pub.placements.gold.primary, "");
  assert.equal(pub.placements.gold.secondary, "");
  // Poisoned primary is unavailable, so the real secondary is promoted
  // to the top slot (2027-01-02) and cleared from secondary.
  assert.equal(pub.placements.fx.primary, "tradingview");
  assert.equal(pub.placements.fx.secondary, "");
});
