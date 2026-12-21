// msUntilOpen scale bound: finding the next session open must not scan
// minute-by-minute with an Intl.formatToParts per minute. Regression:
// the scan ran one formatToParts for every closed minute (NYSE Fri
// 23:00 UTC -> Mon open = 3,811 calls, ~18 ms of synchronous event-loop
// block per call; ~250 ms across all markets on a weekend boot, when
// every scheduleCadence heartbeat recomputes it). The fix coarse-scans
// in 30-minute steps, then minute-scans only the final step, so the
// result stays exact while the formatter calls drop ~24x.
// Run: node --test tests/cadence-ms-until-open-scale.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpen, msUntilOpen, MARKETS } from "../cadence.js";

const MIN = 60_000;

// Independent oracle: the original minute-by-minute scan, rebuilt from
// the exported isOpen so the equivalence check does not trust the
// implementation under test.
function bruteForceMsUntilOpen(market, from) {
  if (!MARKETS[market] || isOpen(market, from)) return 0;
  const t0 = from.getTime();
  let cand = Math.floor(t0 / MIN) * MIN + MIN;
  const limit = t0 + 8 * 24 * 3600_000;
  while (cand <= limit) {
    if (isOpen(market, new Date(cand))) return cand - t0;
    cand += MIN;
  }
  return 8 * 24 * 3600_000;
}

test("msUntilOpen: weekend scan does not format every closed minute", () => {
  const from = new Date("2026-12-18T23:00:00Z"); // Fri evening UTC, NYSE shut till Mon
  msUntilOpen("nyse", from); // warm the formatter cache before counting
  const proto = Intl.DateTimeFormat.prototype;
  const orig = proto.formatToParts;
  let calls = 0;
  proto.formatToParts = function (...args) { calls++; return orig.apply(this, args); };
  let got;
  try { got = msUntilOpen("nyse", from); } finally { proto.formatToParts = orig; }
  assert.equal(got, 63.5 * 3600_000);
  // Coarse 30-min steps over 63.5 h = 127 probes + at most 29 fine
  // minutes + the initial isOpen. The old scan needed 3,811.
  assert.ok(calls <= 200, `formatToParts calls ${calls} must stay <= 200 (minute scan was 3811)`);
});

test("msUntilOpen: exact vs brute-force minute scan, incl. DST weekends", () => {
  const starts = [
    "2026-12-18T23:00:00Z", // plain winter weekend
    "2026-12-09T22:30:00Z", // CME daily halt
    "2026-12-11T08:00:00Z", // Gulf/Egypt Fri rest
    "2026-03-06T23:00:00Z", // US spring-forward weekend (Mar 8)
    "2026-10-30T23:00:00Z", // US fall-back weekend (Nov 1)
    "2026-03-27T18:00:00Z", // EU spring-forward weekend (Mar 29)
    "2026-10-23T18:00:00Z", // EU fall-back weekend (Oct 25)
    "2026-04-03T08:00:00Z", // Sydney fall-back weekend (Apr 5)
    "2026-10-02T08:00:00Z", // Sydney spring-forward weekend (Oct 4)
    "2026-04-24T08:00:00Z", // Cairo DST start weekend
    "2026-07-17T23:00:00Z", // northern summer weekend
    "2026-12-13T21:00:00Z", // Sunday evening, FX about to open
  ];
  for (const market of ["cme", "fx", "nyse", "europe", "zurich", "tokyo", "shanghai", "tadawul", "egx", "australia"]) {
    for (const s of starts) {
      const from = new Date(s);
      assert.equal(msUntilOpen(market, from), bruteForceMsUntilOpen(market, from),
        `${market} from ${s}`);
    }
  }
});

test("msUntilOpen: coarse-step invariant — every session window is long", () => {
  // The 30-minute coarse step is exact only while no open interval can
  // hide between two probes: shortest window is 120 min, and even a
  // 1 h spring-forward inside it leaves >= 60 min of open UTC time.
  // If a shorter window is ever added, this fails and the step must shrink.
  const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  for (const [market, m] of Object.entries(MARKETS)) {
    for (const w of m.windows) {
      assert.ok(toMin(w.end) - toMin(w.start) >= 120,
        `${market} window ${w.start}-${w.end} shorter than 120 min`);
    }
  }
});
