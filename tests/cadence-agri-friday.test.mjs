// Agri overnight session must run into Friday morning.
// Regression: the overnight windows were Sun 19:00-24:00 CT plus
// Mon-Thu 00:00-07:45 CT and Mon-Thu 19:00-24:00 CT, so the Thursday
// evening session was cut at midnight — Friday 00:00-07:45 CT (the
// second half of that same overnight session, trade date Friday)
// read as closed, and scheduleCadence slept from any Friday-morning
// tick straight to the 08:30 day session, leaving agri prices stale
// through the Friday overnight session. CME/FX windows already carry
// their Friday mornings; agri was the asymmetric one.
// Run: node --test tests/cadence-agri-friday.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpen, msUntilOpen } from "../cadence.js";

// December: America/Chicago is CST (UTC-6), so 02:00 CT = 08:00Z.
test("agri: Friday overnight session (Thu evening -> Fri 07:45 CT) is open", () => {
  assert.equal(isOpen("agri", new Date("2026-12-18T01:00:00Z")), true); // Thu 19:00 CT, session start
  assert.equal(isOpen("agri", new Date("2026-12-18T06:00:00Z")), true); // Fri 00:00 CT
  assert.equal(isOpen("agri", new Date("2026-12-18T08:00:00Z")), true); // Fri 02:00 CT
  assert.equal(isOpen("agri", new Date("2026-12-18T13:44:00Z")), true); // Fri 07:44 CT
  assert.equal(msUntilOpen("agri", new Date("2026-12-18T08:00:00Z")), 0);
});

test("agri: Friday halt and weekend stay closed", () => {
  assert.equal(isOpen("agri", new Date("2026-12-18T13:45:00Z")), false); // Fri 07:45 CT halt
  assert.equal(isOpen("agri", new Date("2026-12-18T14:30:00Z")), true); // Fri 08:30 CT day session
  assert.equal(isOpen("agri", new Date("2026-12-19T08:00:00Z")), false); // Sat 02:00 CT
  assert.equal(isOpen("agri", new Date("2026-12-20T08:00:00Z")), false); // Sun 02:00 CT
  assert.equal(isOpen("agri", new Date("2026-12-21T01:00:00Z")), true); // Sun 19:00 CT reopen
});

test("agri: Mon-Thu overnight mornings unchanged; summer Friday too", () => {
  for (const d of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"])
    assert.equal(isOpen("agri", new Date(`${d}T08:00:00Z`)), true, `${d} 02:00 CT`);
  // July: CDT (UTC-5), Friday 02:00 CT = 07:00Z.
  assert.equal(isOpen("agri", new Date("2026-07-17T07:00:00Z")), true);
});
