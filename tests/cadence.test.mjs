// cadence.test.mjs — market-hours calendar, class mapping, egress guardrail.
// Run: node --test tests/cadence.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpen, msUntilOpen, classFor, CADENCE_B, EgressGuard, egressSeedFromEnv, scheduleCadence } from "../cadence.js";

// December 2026: US on CST (UTC-6), Egypt UTC+2, Riyadh UTC+3.
test("CME weekend: closed Sat, opens Sun 17:00 CT = Mon 01:00 Cairo", () => {
  assert.equal(isOpen("cme", new Date("2026-12-12T12:00:00Z")), false); // Saturday
  assert.equal(isOpen("cme", new Date("2026-12-13T22:30:00Z")), false); // Sun 16:30 CT
  assert.equal(isOpen("cme", new Date("2026-12-13T23:30:00Z")), true); // Sun 17:30 CT
  assert.equal(isOpen("cme", new Date("2026-12-11T21:30:00Z")), true); // Fri 15:30 CT
  assert.equal(isOpen("cme", new Date("2026-12-11T22:30:00Z")), false); // Fri 16:30 CT, closed
});

test("CME daily halt 16:00-17:00 CT", () => {
  assert.equal(isOpen("cme", new Date("2026-12-09T21:30:00Z")), true); // Wed 15:30 CT
  assert.equal(isOpen("cme", new Date("2026-12-09T22:30:00Z")), false); // Wed 16:30 CT halt
  assert.equal(isOpen("cme", new Date("2026-12-09T23:30:00Z")), true); // Wed 17:30 CT
});

test("FX opens an hour before CME on Sunday", () => {
  assert.equal(isOpen("fx", new Date("2026-12-13T22:30:00Z")), true); // Sun 17:30 ET
  assert.equal(isOpen("cme", new Date("2026-12-13T22:30:00Z")), false);
  assert.equal(isOpen("fx", new Date("2026-12-12T12:00:00Z")), false); // Saturday
});

test("crypto never closes", () => {
  assert.equal(isOpen("crypto", new Date("2026-12-12T12:00:00Z")), true);
  assert.equal(isOpen("crypto", new Date("2026-12-13T03:00:00Z")), true);
});

test("Tadawul/EGX trade Sun-Thu, rest Fri-Sat (mirror of the West)", () => {
  // Sunday 2026-12-13 08:00 UTC = 11:00 Riyadh / 10:00 Cairo
  assert.equal(isOpen("tadawul", new Date("2026-12-13T08:00:00Z")), true);
  assert.equal(isOpen("egx", new Date("2026-12-13T08:30:00Z")), true);
  // Friday 2026-12-11 same clock: both closed while NYSE will open later
  assert.equal(isOpen("tadawul", new Date("2026-12-11T08:00:00Z")), false);
  assert.equal(isOpen("egx", new Date("2026-12-11T08:30:00Z")), false);
  // After close Sunday 13:00 UTC = 16:00 Riyadh
  assert.equal(isOpen("tadawul", new Date("2026-12-13T13:00:00Z")), false);
});

test("NYSE session and DST: July open is 13:30 UTC, December 14:30 UTC", () => {
  assert.equal(isOpen("nyse", new Date("2026-12-09T14:00:00Z")), false); // 09:00 EST
  assert.equal(isOpen("nyse", new Date("2026-12-09T15:00:00Z")), true); // 10:00 EST
  assert.equal(isOpen("nyse", new Date("2026-07-08T14:00:00Z")), true); // 10:00 EDT
  assert.equal(isOpen("nyse", new Date("2026-07-08T13:00:00Z")), false); // 09:00 EDT
});

test("DST transition weeks: CME close tracks Chicago, not a fixed offset", () => {
  // US DST ends Sun 2026-11-01; Fri 2026-10-30 close 16:00 CDT = 21:00 UTC,
  // Fri 2026-11-06 close 16:00 CST = 22:00 UTC.
  assert.equal(isOpen("cme", new Date("2026-10-30T20:30:00Z")), true);
  assert.equal(isOpen("cme", new Date("2026-10-30T21:30:00Z")), false);
  assert.equal(isOpen("cme", new Date("2026-11-06T21:30:00Z")), true);
  assert.equal(isOpen("cme", new Date("2026-11-06T22:30:00Z")), false);
});

test("unknown market fails open", () => {
  assert.equal(isOpen("nope", new Date("2026-12-12T12:00:00Z")), true);
});

test("class mapping covers the plan classes", () => {
  assert.equal(classFor({ slug: "gold", kind: "precious" }).cls, "gold");
  assert.equal(classFor({ slug: "silver", kind: "precious" }).critical, true);
  assert.equal(classFor({ slug: "platinum", kind: "precious" }).cls, "pgm");
  assert.equal(classFor({ slug: "bitcoin", kind: "crypto" }).cls, "crypto-major");
  assert.equal(classFor({ slug: "solana", kind: "crypto" }).cls, "crypto-alt");
  assert.equal(classFor({ slug: "copper", kind: "industrial" }).cls, "industrial-yahoo");
  assert.equal(classFor({ slug: "nickel", kind: "industrial" }).cls, "industrial-scrape");
  assert.equal(classFor({ slug: "wti-oil", kind: "energy" }).cls, "energy");
  assert.equal(classFor({ slug: "coal", kind: "energy" }).cls, "coal");
  assert.equal(classFor({ slug: "wheat", kind: "agri" }).cls, "agri");
  assert.equal(classFor({ slug: "urea", kind: "industrial" }).cls, "pinksheet");
  assert.deepEqual(classFor({ slug: "saudi-aramco", kind: "stock" }), { cls: "stock", market: "tadawul" });
  assert.deepEqual(classFor({ slug: "cib-egypt", kind: "stock" }), { cls: "stock", market: "egx" });
  assert.deepEqual(classFor({ slug: "tasi", kind: "index" }), { cls: "index", market: "tadawul" });
  assert.equal(classFor({ slug: "eur-usd", kind: "forex" }).cls, "fx-pair");
  for (const cls of ["gold", "silver", "pgm", "crypto-major", "crypto-alt", "industrial-yahoo", "industrial-scrape", "energy", "coal", "agri", "stock", "index", "fx-pair", "pinksheet", "fx-table"]) {
    assert.ok(CADENCE_B[cls], `CADENCE_B missing ${cls}`);
  }
});

test("egress guard: projection, alarm slow-down, month reset", () => {
  const g = new EgressGuard({});
  const mid = new Date("2026-12-16T00:00:00Z"); // half of December elapsed
  g.record(2.4e9, "upstream", mid);
  assert.ok(g.projected(mid) > 4.5e9 && g.projected(mid) < 5e9);
  assert.equal(g.slowFactor(mid), 2);
  g.record(0.2e9, "http", mid);
  assert.ok(g.projected(mid) > 5e9);
  assert.equal(g.slowFactor(mid), 4);
  // January resets the counter
  g.record(1000, "http", new Date("2027-01-01T01:00:00Z"));
  assert.equal(g.bytes, 1000);
  assert.equal(g.slowFactor(new Date("2027-01-01T01:00:00Z")), 1);
  // Normal pace stays at factor 1
  const g2 = new EgressGuard({});
  g2.record(1.5e9, "upstream", mid);
  assert.equal(g2.slowFactor(mid), 1);
});

test("scheduler pauses to heartbeat in closure and resumes", async () => {
  // Real-clock smoke: crypto market is always open, tiny intervals.
  let runs = 0;
  const stop = scheduleCadence({
    name: "test", market: "crypto", openMs: 15, closedMs: 15,
    fn: async () => { runs++; }, log: { warn() {}, error() {} },
  });
  await new Promise((r) => setTimeout(r, 250));
  stop();
  assert.ok(runs >= 3, `expected >=3 runs, got ${runs}`);
});

test("egress seed: December baseline, no double-count on restore, January clean", () => {
  const seed = egressSeedFromEnv({});
  assert.equal(seed.month, "2026-12");
  // Guard deployed Dec 10 having counted only ~5.7 MB (old state shape).
  const g = new EgressGuard({
    state: { month: "2026-12", bytes: 5.7e6, byKind: { upstream: 4e6, http: 1.7e6 } },
    seed,
  });
  assert.ok(Math.abs(g.bytes - (1.908e9 + 5.7e6)) < 1);
  assert.ok(Math.abs(g.byKind.upstream - (1.06e9 + 4e6)) < 1);
  assert.ok(Math.abs(g.byKind.http - (0.848e9 + 1.7e6)) < 1);
  // Restart: serialized state + same env seed must not add the seed twice.
  const g2 = new EgressGuard({ state: g.serialize(), seed: egressSeedFromEnv({}) });
  assert.equal(g2.bytes, g.bytes);
  // Env correction replaces the seed portion, counted bytes untouched.
  const g3 = new EgressGuard({ state: g.serialize(), seed: egressSeedFromEnv({ EGRESS_SEED_BYTES: "2000000000" }) });
  assert.ok(Math.abs(g3.bytes - (2e9 + 5.7e6)) < 1);
  assert.equal(egressSeedFromEnv({ EGRESS_SEED: "off" }), null);
  // January resets clean: no seed carried over.
  g.record(1000, "http", new Date("2027-01-01T01:00:00Z"));
  assert.equal(g.bytes, 1000);
  assert.equal(g.seed, null);
  assert.equal(g.slowFactor(new Date("2027-01-01T01:00:00Z")), 1);
});

test("egress seed: projection uses counted rate since counting start", () => {
  const g = new EgressGuard({
    state: { month: "2026-12", bytes: 0, byKind: {} },
    seed: egressSeedFromEnv({}),
  });
  // Two days of counting at 0.13 GB/day after the Dec 10 seed.
  const dec12 = new Date("2026-12-12T00:00:00Z");
  g.record(0.26e9, "upstream", dec12);
  // 1.908 seed + 0.26 counted + 0.13/day x 20 remaining days = 4.768 GB.
  const p = g.projected(dec12);
  assert.ok(Math.abs(p - 4.768e9) < 0.01e9, `projected ${p}`);
  assert.equal(g.slowFactor(dec12), 2); // alarms this month, as intended
  // At the pre-seed pace the projection would have been ~5.9 GB (x4);
  // a slower counted rate brings it back under the alarm.
  const gSlow = new EgressGuard({
    state: { month: "2026-12", bytes: 0, byKind: {} },
    seed: egressSeedFromEnv({}),
  });
  gSlow.record(0.1e9, "upstream", dec12); // 0.05 GB/day
  assert.ok(gSlow.projected(dec12) < 4.5e9);
  assert.equal(gSlow.slowFactor(dec12), 1);
});

test("msUntilOpen: heartbeat never sleeps past the reopen", () => {
  // CME daily halt Wed 16:30 CT (22:30 UTC) -> reopen 17:00 CT = 30 min,
  // not the 6 h closed heartbeat.
  assert.equal(msUntilOpen("cme", new Date("2026-12-09T22:30:00Z")), 30 * 60_000);
  // CME weekend: Fri 16:30 CT close (22:30 UTC) -> Sun 17:00 CT (23:00 UTC)
  // = 48.5 h (the ~49 h weekend), discovered at the open, not 6 h later.
  assert.equal(msUntilOpen("cme", new Date("2026-12-11T22:30:00Z")), 48.5 * 3600_000);
  // FX opens Sun 17:00 ET (22:00 UTC), an hour before CME.
  assert.equal(msUntilOpen("fx", new Date("2026-12-13T21:00:00Z")), 3600_000);
  // Europe: Fri 17:00 UTC -> Mon 08:00 London = 63 h.
  assert.equal(msUntilOpen("europe", new Date("2026-12-11T17:00:00Z")), 63 * 3600_000);
  // Tadawul rests Fri-Sat: Fri 08:00 UTC -> Sun 10:00 Riyadh (07:00 UTC).
  assert.equal(msUntilOpen("tadawul", new Date("2026-12-11T08:00:00Z")), 47 * 3600_000);
  // Open now / always open / unknown market = 0.
  assert.equal(msUntilOpen("cme", new Date("2026-12-09T21:30:00Z")), 0);
  assert.equal(msUntilOpen("crypto", new Date("2026-12-12T12:00:00Z")), 0);
  assert.equal(msUntilOpen("nope", new Date("2026-12-12T12:00:00Z")), 0);
});

test("ASML/SAP fetch in the Europe session, not NYSE hours", () => {
  assert.deepEqual(classFor({ slug: "asml", kind: "stock" }), { cls: "stock", market: "europe" });
  assert.deepEqual(classFor({ slug: "sap", kind: "stock" }), { cls: "stock", market: "europe" });
});
