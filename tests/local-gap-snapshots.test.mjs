// Contract tests for local-gap-snapshots.js — append-only daily local-gap
// series rows. Run: node --test tests/local-gap-snapshots.test.mjs
// No database needed: a fake tagged-template sql emulates the table's
// UNIQUE (country, asset, snapshot_date, series_version) DO NOTHING
// semantics and the series SELECT, mirroring local-history.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOCAL_GAP_SERIES_VERSION, TROY_OZ_G, TOLA_G,
  parseSnapshotDate, premiumsBySize, boardLeg, globalLeg,
  buildSnapshotRow, collectSnapshotRows, insertSnapshotRows,
  ingestLocalGapSnapshots, localGapSeries, localGapGlobalInput,
} from "../local-gap-snapshots.js";

const DAY = "2026-12-24";
const GLOBAL = { goldUsdPerOz: 4500, globalDate: "2026-12-24", fxPerUsd: { EGP: 50, PKR: 280 }, fxDate: "2026-12-24" };
const retailEG = {
  country: "EG", verifiedAt: "2026-12-11", confidence: "medium",
  gold: {
    vatJewelryPct: 14, vatBullionPct: null, importDutyPct: null,
    makingPct: { typical: 3 },
    barPremiumPct: { "1g": 7.3, "0.5g": 10, "100g": 5.6, junk: "9", "5g": true },
    barBuybackDiscountPct: null, usedGoldDiscountPct: { typical: 2.5 },
  },
  sources: [{ url: "https://example.eg/a" }, { url: "https://example.eg/b" }],
};
const boardEG = {
  cur: "EGP", date: "2026-12-23", src: "Gold board", url: "https://example.eg/gold",
  quote: "verbatim evidence, never stored", includesMaking: false,
  grams: { "21": 5640, "24": 6440 },
};

test("board-vs-global row carries both legs, dates, ages and the page's gap math", () => {
  const row = buildSnapshotRow({ country: "EG", retail: retailEG, board: boardEG, global: GLOBAL, snapshotDate: DAY });
  const globalGram = (4500 / TROY_OZ_G) * 50; // 24K gram in EGP
  assert.equal(row.snapshotDate, DAY);
  assert.equal(row.seriesVersion, LOCAL_GAP_SERIES_VERSION);
  assert.equal(row.asset, "gold");
  assert.equal(row.boardPrice, 6440, "highest karat printed wins");
  assert.equal(row.boardKarat, 24);
  assert.equal(row.boardUnit, "gram");
  assert.equal(row.boardAgeDays, 1, "board date is not dressed as same-day");
  assert.equal(row.globalAgeDays, 0);
  assert.ok(Math.abs(row.globalUnitValue - globalGram) < 0.001);
  assert.ok(Math.abs(row.gapPct - ((6440 - globalGram) / globalGram) * 100) < 0.001);
  assert.equal(row.gapBasis, "board-vs-global");
  assert.equal(row.basis, "researched");
  assert.equal(row.confidence, "medium");
  assert.equal(row.verifiedAt, "2026-12-11");
  assert.equal(row.sourcesCount, 2);
  assert.deepEqual(row.premiumsBySize, { "0.5": 10, "1": 7.3, "100": 5.6 },
    "size keys normalised to grams, coerced values dropped");
  assert.match(row.boardQuoteHash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(row).includes("verbatim evidence"), "quote never stored, hash only");
});

test("tola boards compare against the tola global value, never the gram value", () => {
  const boardPK = { cur: "PKR", date: "2026-12-10", quotedUnit: "tola", includesMaking: false, grams: { "24": 400636 } };
  const row = buildSnapshotRow({ country: "PK", retail: null, board: boardPK, global: GLOBAL, snapshotDate: DAY });
  const globalTola = (4500 / TROY_OZ_G) * 280 * TOLA_G;
  assert.equal(row.boardUnit, "tola");
  assert.ok(Math.abs(row.globalUnitValue - globalTola) < 0.01);
  assert.ok(Math.abs(row.gapPct) < 200, "unit-correct gap is plausible, not rejected");
  assert.equal(row.basis, "board-only", "no retail record: confidence is null, never invented");
  assert.equal(row.confidence, null);
  assert.equal(row.premiumsBySize, null);
});

test("premium-only and low-confidence rows snapshot with honest basis labels", () => {
  const low = { ...retailEG, country: "AF", confidence: "low" };
  const row = buildSnapshotRow({ country: "AF", retail: low, board: null, global: GLOBAL, snapshotDate: DAY });
  assert.equal(row.gapPct, null);
  assert.equal(row.gapBasis, "premium-only");
  assert.equal(row.basis, "research-note", "mirrors the CSV: low confidence is not citable as researched");
  assert.ok(row.premiumsBySize["1"] === 7.3);
});

test("a board country without a global leg skips the day instead of burning its slot", () => {
  const noFx = { ...GLOBAL, fxPerUsd: {} };
  assert.equal(buildSnapshotRow({ country: "EG", retail: retailEG, board: boardEG, global: noFx, snapshotDate: DAY }), null);
  assert.equal(buildSnapshotRow({ country: "EG", retail: retailEG, board: boardEG, global: null, snapshotDate: DAY }), null);
  const { rows, census } = collectSnapshotRows({
    global: noFx, snapshotDate: DAY,
    retailByCc: { EG: retailEG, AF: { ...retailEG, country: "AF" } },
    boardByCc: { EG: boardEG },
  });
  assert.equal(rows.length, 1, "only the premium-only country lands");
  assert.equal(census.skippedNoGlobal, 1);
  assert.equal(census.withGap, 0);
});

test("future-dated legs and poison values never enter the series", () => {
  assert.equal(parseSnapshotDate("2026-02-31"), null);
  assert.equal(parseSnapshotDate("2026-12-24junk"), null);
  assert.equal(boardLeg({ ...boardEG, date: "2026-12-25" }, DAY), null, "future board rejected");
  assert.equal(globalLeg({ ...GLOBAL, globalDate: "2026-12-25" }, "EGP", DAY), null, "future global rejected");
  assert.equal(globalLeg({ ...GLOBAL, goldUsdPerOz: true }, "EGP", DAY), null, "no Number() coercion");
  assert.equal(globalLeg({ ...GLOBAL, fxPerUsd: { EGP: "50" } }, "EGP", DAY), null);
  assert.equal(boardLeg({ ...boardEG, grams: { "24": true } }, DAY), null);
  // Future board + retail present: premium curve still snapshots, board leg absent.
  const row = buildSnapshotRow({ country: "EG", retail: retailEG, board: { ...boardEG, date: "2027-01-01" }, global: GLOBAL, snapshotDate: DAY });
  assert.equal(row.gapBasis, "premium-only");
  assert.equal(row.boardPrice, null);
  assert.equal(premiumsBySize({ "1g": 99999 }), null, "implausible premium dropped");
  assert.equal(buildSnapshotRow({ country: "eg", retail: retailEG, board: null, global: GLOBAL, snapshotDate: DAY }), null);
  assert.equal(buildSnapshotRow({ country: "EG", retail: null, board: null, global: GLOBAL, snapshotDate: DAY }), null);
});

test("implausible gap is nulled with legs retained, never published as a figure", () => {
  const row = buildSnapshotRow({
    country: "EG", retail: retailEG, global: GLOBAL, snapshotDate: DAY,
    board: { ...boardEG, grams: { "24": 64400 } }, // 10x: gram/tola-class unit error
  });
  assert.equal(row.gapPct, null);
  assert.equal(row.gapBasis, "rejected-implausible-gap");
  assert.equal(row.boardPrice, 64400, "legs retained for audit");
  assert.ok(row.globalUnitValue > 0);
});

// --- fake sql with real daily-unique semantics ---
const KEYS = ["country", "asset", "snapshotDate", "seriesVersion", "boardPrice", "boardCurrency",
  "boardDate", "boardKarat", "boardUnit", "boardIncludesMaking", "boardSourceName", "boardSourceUrl",
  "boardQuoteHash", "boardAgeDays", "globalUsdPerOz", "globalDate", "fxPerUsd", "fxDate",
  "globalAgeDays", "globalUnitValue", "gapPct", "gapBasis", "premiumsJson", "buybackDiscountPct",
  "usedDiscountPct", "makingPct", "vatJewelryPct", "vatBullionPct", "importDutyPct", "confidence",
  "basis", "verifiedAt", "sourcesCount"];
function fakeDb() {
  const stored = new Map();
  const sql = (strings, ...values) => {
    const q = strings.join("?");
    if (q.includes("CREATE")) return Promise.resolve([]);
    if (q.includes("INSERT INTO local_gap_snapshots")) {
      const arrays = values.filter(Array.isArray);
      assert.equal(arrays.length, KEYS.length, "insert binds one array per column");
      let inserted = 0;
      arrays[0].forEach((_, i) => {
        const row = Object.fromEntries(KEYS.map((k, j) => [k, arrays[j][i]]));
        const key = [row.country, row.asset, row.snapshotDate, row.seriesVersion].join("|");
        if (stored.has(key)) return; // first capture of the day wins
        stored.set(key, row);
        inserted++;
      });
      return Promise.resolve(Array.from({ length: inserted }, () => ({ "?column?": 1 })));
    }
    if (q.includes("FROM local_gap_snapshots")) {
      const [country, asset, , since, , until, , limit] = values;
      const rows = [...stored.values()]
        .filter((r) => r.country === country && r.asset === asset)
        .filter((r) => !since || r.snapshotDate >= since)
        .filter((r) => !until || r.snapshotDate <= until)
        .sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate))
        .slice(0, limit);
      return Promise.resolve(rows);
    }
    throw new Error("unexpected query: " + q.slice(0, 80));
  };
  return { sql, stored };
}

test("daily insert is idempotent; the next day appends; history is never rewritten", async () => {
  const { sql, stored } = fakeDb();
  const fixtures = { retailByCc: { EG: retailEG }, boardByCc: { EG: boardEG } };
  const now = Date.parse("2026-12-24T13:00:00Z");
  const first = await ingestLocalGapSnapshots(sql, { global: GLOBAL, now, ...fixtures });
  assert.equal(first.snapshotDate, DAY, "snapshot day is the UTC capture day — no backfill parameter exists");
  assert.equal(first.inserted, 1);
  assert.equal(first.withGap, 1);

  // Same day, moved global price: re-run is a no-op, first capture stands.
  const moved = { ...GLOBAL, goldUsdPerOz: 4600 };
  const second = await ingestLocalGapSnapshots(sql, { global: moved, now: now + 3600000, ...fixtures });
  assert.equal(second.inserted, 0);
  assert.equal([...stored.values()][0].globalUsdPerOz, 4500);

  // Next UTC day appends a new row; the old row is untouched.
  const third = await ingestLocalGapSnapshots(sql, {
    global: { ...moved, globalDate: "2026-12-25", fxDate: "2026-12-25" },
    now: Date.parse("2026-12-25T01:00:00Z"), ...fixtures,
  });
  assert.equal(third.inserted, 1);
  assert.equal(stored.size, 2);

  const series = await localGapSeries(sql, { country: "EG" });
  assert.deepEqual(series.map((r) => r.snapshotDate), ["2026-12-24", "2026-12-25"], "oldest first");
  const ranged = await localGapSeries(sql, { country: "EG", since: "2026-12-25", limit: 99999 });
  assert.equal(ranged.length, 1, "since filter; limit clamped, not trusted");
  assert.deepEqual(await localGapSeries(sql, { country: "EG", since: "junk" }), []);
});

test("ingest fail-safe: no database / no global inputs / broken database", async () => {
  assert.deepEqual(await ingestLocalGapSnapshots(null, { global: GLOBAL }), { skipped: "no database" });
  const { sql, stored } = fakeDb();
  assert.deepEqual(await ingestLocalGapSnapshots(sql, {}), { skipped: "no global inputs" });
  assert.equal(stored.size, 0, "unwired capture writes nothing");
  const broken = () => Promise.reject(new Error("boom"));
  assert.match((await ingestLocalGapSnapshots(broken, { global: GLOBAL })).error, /boom/);
  assert.equal(await localGapSeries(null, { country: "EG" }), null);
});

test("one failing chunk does not block the chunks after it", async () => {
  let calls = 0;
  const flaky = (strings) => {
    if (!strings.join("?").includes("INSERT INTO")) return Promise.resolve([]);
    calls++;
    return calls === 1 ? Promise.reject(new Error("chunk boom")) : Promise.resolve([{ "?column?": 1 }]);
  };
  const row = buildSnapshotRow({ country: "EG", retail: retailEG, board: null, global: GLOBAL, snapshotDate: DAY });
  const many = Array.from({ length: 201 }, () => row);
  assert.equal(await insertSnapshotRows(flaky, many), 1);
  assert.equal(calls, 2);
});

test("server wiring input: fresh GOLD + FX basket builds the global leg, anything else fails closed", () => {
  const now = Date.parse("2026-12-24T17:00:00Z");
  const rates = { updated: now - 3600000, rates: { EGP: 50, EUR: 0.86, SAR: 3.75, junk: "x", USD: 1 } };
  for (let i = 0; i < 60; i++) rates.rates["A" + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))] = 2;
  const gold = { price: 4500, unit: "usd", t: now - 60000 };
  const input = localGapGlobalInput({ gold, rates, now });
  assert.equal(input.goldUsdPerOz, 4500);
  assert.equal(input.globalDate, "2026-12-24");
  assert.equal(input.fxDate, "2026-12-24");
  assert.equal(input.fxPerUsd.EGP, 50);
  assert.equal(input.fxPerUsd.junk, undefined, "poison FX values dropped, never coerced");
  // Fail-closed legs: capture retries later and writes nothing.
  assert.equal(localGapGlobalInput({ gold: null, rates, now }), null);
  assert.equal(localGapGlobalInput({ gold: { ...gold, unit: "egp" }, rates, now }), null);
  assert.equal(localGapGlobalInput({ gold: { ...gold, price: 145 }, rates, now }), null, "per-gram figure rejected by flagship bounds");
  assert.equal(localGapGlobalInput({ gold: { ...gold, price: true }, rates, now }), null);
  assert.equal(localGapGlobalInput({ gold: { ...gold, t: now - 49 * 3600000 }, rates, now }), null, "stale GOLD leg");
  assert.equal(localGapGlobalInput({ gold: { ...gold, t: now + 3600000 }, rates, now }), null, "future GOLD stamp");
  assert.equal(localGapGlobalInput({ gold, rates: { ...rates, updated: now - 49 * 3600000 }, now }), null, "stale FX basket");
  assert.equal(localGapGlobalInput({ gold, rates: { updated: now, rates: { EGP: 50 } }, now }), null, "thin basket is not a basket");
  assert.equal(localGapGlobalInput({ gold, rates: null, now }), null);
  // Yesterday's honest leg keeps yesterday's date, never dressed as today.
  const yday = localGapGlobalInput({ gold: { ...gold, t: Date.parse("2026-12-23T23:00:00Z") }, rates, now });
  assert.equal(yday.globalDate, "2026-12-23");
});
