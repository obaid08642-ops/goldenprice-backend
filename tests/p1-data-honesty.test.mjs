// Phase 1 slice C — data honesty proofs with worked examples.
// Freshness taxonomy, unified write gate, FX acceptance, brief and
// forecast honesty. Run: node --test tests/p1-data-honesty.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyStatus, priceModel, staleWindowMs, validatePrice, evaluateWrite, effectiveRange } from "../data-quality.js";
import { validateFxTable, fxTablesAgree, fxSourceUpdatedAt } from "../fx-table.js";
import { forecastSummary, partitionForecasts, medianOf, horizonEndMs } from "../forecast-honesty.js";
import { buildBrief } from "../brief.js";
import { BY_SYM, CATALOG } from "../catalog.js";

const H = 3600 * 1000, D = 24 * H;
// Monday 2026-12-07 12:00 UTC; gold frozen Friday 16:00 CT (~21:00 UTC).
const MON = Date.UTC(2026, 11, 7, 12, 0, 0);
const FRI_CLOSE = Date.UTC(2026, 11, 4, 21, 0, 0);

test("freshness: gold frozen over the weekend is delayed+stale, never near-real-time", () => {
  const entry = { price: 4500, unit: "usd", src: "feed", t: FRI_CLOSE };
  const sun = Date.UTC(2026, 11, 6, 12, 0, 0); // ~39 h later
  assert.equal(classifyStatus(entry, BY_SYM.GOLD, sun), "delayed");
  assert.equal(priceModel("GOLD", entry, sun).stale, true);
  assert.equal(classifyStatus(entry, BY_SYM.GOLD, MON), "delayed");
  // Inside 3x the 5-minute cadence it may still say near-real-time.
  assert.equal(classifyStatus({ ...entry, t: MON - 10 * 60 * 1000 }, BY_SYM.GOLD, MON), "near-real-time");
  assert.equal(classifyStatus({ ...entry, t: MON - 16 * 60 * 1000 }, BY_SYM.GOLD, MON), "delayed");
});

test("freshness: windows are per asset class (3x promised cadence)", () => {
  assert.equal(staleWindowMs({ src: "stream", t: MON }, "BTC"), 60_000);
  assert.equal(staleWindowMs({ src: "feed", t: MON }, "SOL"), 15 * 60 * 1000); // alt crypto 5 min
  assert.equal(staleWindowMs({ src: "feed", t: MON }, "BRENT"), 45 * 60 * 1000); // energy 15 min
  assert.equal(staleWindowMs({ src: "feed", t: MON }, "AAPL"), 45 * 60 * 1000); // stock 15 min
  assert.equal(staleWindowMs({ src: "feed", t: MON }, "EURUSD"), 45 * 60 * 1000); // forex pair 15 min
  assert.equal(staleWindowMs({ src: "scrape", t: MON }, "NICKEL"), 9 * H); // manual-scrape 3 h
  assert.equal(staleWindowMs({ src: "manual", t: MON }, "GOLD"), 2 * D);
  assert.equal(staleWindowMs({ src: "rates-cross", t: MON }, "EURUSD"), 36 * H);
  // A 2.9-day-old stock was near-real-time under the flat window.
  const old = { price: 200, unit: "usd", src: "feed", t: MON - 2.9 * D };
  assert.equal(classifyStatus(old, BY_SYM.AAPL, MON), "delayed");
  assert.equal(priceModel("AAPL", old, MON).stale, true);
});

test("freshness: derived cross-rate from an old FX table degrades to delayed", () => {
  const fresh = { price: 48, unit: "fx", src: "rates-cross", t: MON - 2 * H };
  const old = { ...fresh, t: MON - 3 * D };
  assert.equal(classifyStatus(fresh, BY_SYM.USDEGP, MON), "derived");
  assert.equal(classifyStatus(old, BY_SYM.USDEGP, MON), "delayed");
});

test("write gate: bad BTC tick via a direct-put path is held, not published", () => {
  const prev = { price: 100_000, src: "feed", t: MON };
  const r = evaluateWrite({ c: BY_SYM.BTC, sym: "BTC", value: 1_000_000, unit: "usd", src: "feed", prev, now: MON });
  assert.equal(r.action, "hold"); // +900% jump, unconfirmed
  assert.equal(r.pending.count, 1);
});

test("write gate: jump acceptance needs 3 AGREEING reports, no ratchet", () => {
  // Audit example: 100 -> 140 -> 190 -> 260 must NOT accept at +160%.
  let pending = null;
  const prev = { price: 100, src: "feed", t: MON };
  for (const v of [140, 190, 260]) {
    const r = evaluateWrite({ c: BY_SYM.SOL, sym: "SOL", value: v, unit: "usd", src: "feed", prev, pending, now: MON });
    assert.equal(r.action, "hold", String(v));
    pending = r.pending;
  }
  assert.equal(pending.count, 1); // each disagreed, count kept resetting
  // Three agreeing reports around a real new level do accept.
  pending = null;
  let last;
  for (const v of [140, 141, 139.5]) {
    last = evaluateWrite({ c: BY_SYM.SOL, sym: "SOL", value: v, unit: "usd", src: "feed", prev, pending, now: MON });
    pending = last.pending;
  }
  assert.equal(last.action, "accept");
  assert.equal(last.confirmedJump, true);
});

test("write gate: range coverage now spans crypto/index/stock/forex", () => {
  const noBand = CATALOG.filter((c) => c.min == null);
  assert.ok(noBand.length > 90, "fixture: most of the catalog had no band");
  for (const c of CATALOG) assert.ok(effectiveRange(c), c.sym);
  // Index points x1000, stock at zero, FX pair at 48000: all rejected.
  assert.ok(validatePrice(BY_SYM.SP500, 6_000_000, { unit: "points" }).reasons.includes("out-of-range"));
  assert.ok(validatePrice(BY_SYM.AAPL, 0, { unit: "usd" }).reasons.includes("non-positive"));
  assert.ok(validatePrice(BY_SYM.USDEGP, 48_000, { unit: "rate" }).reasons.includes("out-of-range"));
  assert.ok(validatePrice(BY_SYM.SHIB, 5_000_000, { unit: "usd" }).reasons.includes("out-of-range"));
  // Sane values in native units still pass (KRW listing, JPY listing).
  assert.equal(validatePrice(BY_SYM.SAMSUNG, 60_000, { unit: "krw" }).ok, true);
  assert.equal(validatePrice(BY_SYM.TOYOTA, 3_000, { unit: "jpy" }).ok, true);
});

test("write gate: per-class jump thresholds (FX 10%, energy 20%, crypto 30%)", () => {
  const fxPrev = { price: 48, src: "feed", t: MON };
  assert.equal(evaluateWrite({ c: BY_SYM.USDEGP, sym: "USDEGP", value: 54, unit: "rate", src: "feed", prev: fxPrev, now: MON }).action, "hold"); // +12.5%
  assert.equal(evaluateWrite({ c: BY_SYM.USDEGP, sym: "USDEGP", value: 50, unit: "rate", src: "feed", prev: fxPrev, now: MON }).action, "accept"); // +4.2%
  const oilPrev = { price: 80, src: "feed", t: MON };
  assert.equal(evaluateWrite({ c: BY_SYM.BRENT, sym: "BRENT", value: 100, unit: "usd", src: "feed", prev: oilPrev, now: MON }).action, "hold"); // +25%
  // Manual/forced correction path bypasses; expired pending cannot bless.
  assert.equal(evaluateWrite({ c: BY_SYM.BTC, sym: "BTC", value: 1, unit: "usd", src: "manual", prev: { price: 100_000, t: MON }, now: MON }).action, "accept");
  const stalePending = { value: 140, count: 2, firstAt: MON - 7 * H, lastAt: MON - 7 * H };
  const r = evaluateWrite({ c: BY_SYM.SOL, sym: "SOL", value: 140, unit: "usd", src: "feed", prev: { price: 100, src: "feed", t: MON }, pending: stalePending, now: MON });
  assert.equal(r.action, "hold");
  assert.equal(r.pending.count, 1);
});

// A realistic 166-currency table fixture (generated, pegs exact).
function fxTable(overrides = {}) {
  const t = { USD: 1, EUR: 0.92, GBP: 0.79, JPY: 150, CHF: 0.88, CAD: 1.36, AUD: 1.52, CNY: 7.2, EGP: 48, SAR: 3.75, AED: 3.6725, KWD: 0.3094 };
  for (let i = 0; i < 160; i++) {
    const code = String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + (Math.floor(i / 26) % 26)) + "Q";
    if (!(code in t)) t[code] = 1 + i / 10;
  }
  return { ...t, ...overrides };
}

test("FX gate: corrupt EGP=480 table is held before publish (69,446 vs 6,945 EGP gram)", () => {
  const prev = fxTable();
  const bad = fxTable({ EGP: 480 });
  const v = validateFxTable(bad, prev);
  assert.equal(v.ok, false);
  assert.ok(v.breaches.some((b) => b.cur === "EGP" && b.kind === "deviation"));
  // Worked example from the audit: 24K gram at $4,500/oz.
  const gram = (egp) => (4500 / 31.1035) * egp;
  assert.ok(Math.abs(gram(48) - 6945) < 5);
  assert.ok(Math.abs(gram(480) - 69446) < 50);
});

test("FX gate: shape, string/negative rates, USD!=1, peg break, coverage loss all hold", () => {
  const prev = fxTable();
  assert.equal(validateFxTable(fxTable(), prev).ok, true);
  assert.equal(validateFxTable({ EUR: 0.92, EGP: 48 }, prev).ok, false); // too few
  assert.equal(validateFxTable(fxTable({ EGP: "48" }), prev).ok, false); // string rate
  assert.equal(validateFxTable(fxTable({ EGP: -48 }), prev).ok, false);
  assert.equal(validateFxTable(fxTable({ USD: 2 }), prev).ok, false);
  const peg = validateFxTable(fxTable({ SAR: 4.5 }), prev);
  assert.equal(peg.ok, false);
  assert.ok(peg.breaches.some((b) => b.cur === "SAR" && b.kind === "peg"));
  const shrunk = fxTable();
  for (const k of Object.keys(shrunk).slice(20, 60)) delete shrunk[k];
  assert.equal(validateFxTable(shrunk, prev).ok, false);
});

test("FX gate: a real devaluation confirms by agreement, a corrupt table does not", () => {
  const prev = fxTable();
  const devalued = fxTable({ EGP: 62 }); // +29% — held on first sight
  assert.equal(validateFxTable(devalued, prev).ok, false);
  const secondSource = fxTable({ EGP: 61.8, EUR: 0.921 });
  assert.equal(fxTablesAgree(secondSource, devalued), true);
  assert.equal(fxTablesAgree(fxTable(), devalued), false); // old level does not confirm
});

test("FX gate: source timestamp is the table's own, not fetch time", () => {
  const payload = { rates: fxTable(), time_last_update_unix: Math.floor((MON - D) / 1000) };
  assert.equal(fxSourceUpdatedAt(payload, MON), MON - D);
  assert.equal(fxSourceUpdatedAt({ date: "2026-12-06" }, MON), Date.UTC(2026, 11, 6));
  assert.equal(fxSourceUpdatedAt({ time_last_update_unix: Math.floor((MON + D) / 1000) }, MON), null); // future rejected
  assert.equal(fxSourceUpdatedAt({}, MON), null);
});

test("brief: monthly move is not a daily mover; 10-day gap is not daily", async () => {
  const catalog = [
    { sym: "GOLD", name: "Gold", kind: "precious" },
    { sym: "TEA", name: "Tea", kind: "agri", monthly: true },
    { sym: "SOL", name: "Solana", kind: "crypto" },
  ];
  const bySym = Object.fromEntries(catalog.map((c) => [c.sym, c]));
  const hist = {
    GOLD: [{ date: "2026-12-04", value: 4500 }, { date: "2026-12-07", value: 4545 }], // Fri->Mon +1%
    TEA: [{ date: "2026-11-01", value: 1.0 }, { date: "2026-12-01", value: 1.08 }], // +8% MoM
    SOL: [{ date: "2026-11-27", value: 100 }, { date: "2026-12-07", value: 120 }], // +20% over 10d
  };
  const out = await buildBrief({
    getOverview: async () => ({ updated: MON, items: { GOLD: { price: 4600 } } }),
    dailyHistory: async (sym) => hist[sym] || [],
    catalog, bySym,
  });
  assert.deepEqual(out.gainers.map((m) => m.sym), ["GOLD"]);
  assert.equal(out.gainers[0].changePct, 1);
  // Headline level is the live price, not Friday's close.
  assert.equal(out.levels.find((l) => l.sym === "GOLD").price, 4600);
  // 31 sparse rows do not make a 1-year high.
  assert.equal(out.goldHigh, null);
});

test("brief: goldHigh requires a year of evidence", async () => {
  const catalog = [{ sym: "GOLD", name: "Gold", kind: "precious" }];
  const bySym = { GOLD: catalog[0] };
  const year = Array.from({ length: 250 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 11, 8) + i * 1.46 * D).toISOString().slice(0, 10),
    value: 4000 + i,
  }));
  const out = await buildBrief({
    getOverview: async () => ({ updated: MON, items: {} }),
    dailyHistory: async (sym, days) => (days > 30 ? year : year.slice(-2)),
    catalog, bySym,
  });
  assert.ok(out.goldHigh);
  assert.equal(out.goldHigh.high1y, 4249);
  assert.ok(out.goldHigh.spanDays >= 300);
});

const FC = [
  { bank: "A", horizonKey: "q42026", targetUSD: 6000 },
  { bank: "A", horizonKey: "end2027", targetUSD: 6300 },
  { bank: "B", horizonKey: "end2026", targetUSD: 4900 },
  { bank: "C", horizonKey: "end2026", targetUSD: 5500 },
  { bank: "D", horizonKey: "h22026", targetUSD: 5200 },
];

test("forecast: expired horizons are partitioned out, never future upside", () => {
  const dec31 = Date.UTC(2026, 11, 31, 12, 0, 0);
  const { current, expired } = partitionForecasts(FC, dec31);
  assert.deepEqual(expired, []); // H2/end-2026/Q4 all end 31 Dec 23:59
  assert.equal(current.length, 5);
  const jan1 = Date.UTC(2027, 0, 1, 0, 0, 1);
  assert.deepEqual(
    partitionForecasts(FC, jan1).expired.map((e) => e.horizonKey).sort(),
    ["end2026", "end2026", "h22026", "q42026"],
  );
  const jan15 = Date.UTC(2027, 0, 15);
  const later = partitionForecasts(FC, jan15);
  assert.deepEqual(later.current.map((e) => e.horizonKey), ["end2027"]);
  assert.equal(horizonEndMs("nonsense"), null);
  assert.equal(partitionForecasts([{ horizonKey: "nonsense", targetUSD: 1 }], dec31).expired.length, 1);
});

test("forecast: median is per-horizon, proper even-count median", () => {
  assert.equal(medianOf([4900, 5500]), 5200); // not the upper element 5500
  const s = forecastSummary(FC, Date.UTC(2026, 11, 31, 12, 0, 0));
  // Headline = largest current group = end2026 (4900, 5500) -> 5200.
  // The old mixed median over all five was 5500, owned by no horizon.
  assert.equal(s.headline.horizonKey, "end2026");
  assert.equal(s.headline.median, 5200);
  assert.equal(s.headline.low, 4900);
  assert.equal(s.headline.high, 5500);
  assert.ok(Math.abs(s.headline.dispersionPct - (600 / 5200) * 100) < 1e-9);
  assert.equal(s.byHorizon.length, 4); // end2026, q42026, h22026, end2027
});
