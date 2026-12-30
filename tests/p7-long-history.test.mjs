import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cleanRows, parseWindow, filterWindow, downsample, summarize, lookupOnDate, toCsv, qualityReport } from "../long-history.js";

const rows = [
  { date: "2016-01-04", value: 1060, open: 1050, high: 1070, low: 1040, src: "radarprice" },
  { date: "2016-01-05", value: 1070, open: 1070, high: 1070, low: 1070, src: "radarprice" },
  { date: "2016-03-01", value: 1200, open: 1190, high: 1210, low: 1180, src: "radarprice" },
  { date: "2026-01-02", value: 2600, open: 2590, high: 2610, low: 2580, src: "radarprice" },
];

test("cleanRows dedupes, drops and counts invalid", () => {
  const { rows: r, invalid, duplicates } = cleanRows([...rows, rows[0], { date: "bad", value: 1 }, { date: "2020-01-01", value: -5 }]);
  assert.equal(r.length, 4); assert.equal(invalid, 2); assert.equal(duplicates, 1);
});

test("parseWindow caps at 10y and rejects bad input", () => {
  const now = Date.parse("2026-01-10T00:00:00Z");
  assert.equal(parseWindow({ years: 50 }, now).years, 10);
  assert.equal(parseWindow({ years: "max" }, now).years, 10);
  assert.throws(() => parseWindow({ years: 0 }, now), RangeError);
  assert.throws(() => parseWindow({ from: "2010-01-01", to: "2026-01-01" }, now), /exceeds 10/);
  assert.throws(() => parseWindow({ from: "2026-02-30" }, now), RangeError);
});

test("summarize states actual coverage and gaps, no interpolation", () => {
  const s = summarize(rows, { now: Date.parse("2026-01-05T00:00:00Z") });
  assert.equal(s.firstDay, "2016-01-04"); assert.equal(s.points, 4);
  assert.ok(s.spanYears > 9.9 && s.gapCount >= 2 && s.largestGapDays > 3000);
  assert.equal(s.flatShare, 0.25);
});

test("lookupOnDate exact, previous-close with distance, never future", () => {
  assert.equal(lookupOnDate(rows, "2016-01-05").exact, true);
  const hit = lookupOnDate(rows, "2016-01-10");
  assert.equal(hit.date, "2016-01-05"); assert.equal(hit.daysBefore, 5); assert.equal(hit.exact, false);
  assert.equal(lookupOnDate(rows, "2015-12-31"), null);
  assert.throws(() => lookupOnDate(rows, "10/01/2016"), RangeError);
});

test("downsample monthly keeps last real close and bucket OHLC", () => {
  const m = downsample(rows, "monthly");
  assert.equal(m[0].period, "2016-01"); assert.equal(m[0].value, 1070);
  assert.equal(m[0].high, 1070); assert.equal(m[0].days, 2);
  assert.throws(() => downsample(rows, "hourly"), RangeError);
});

test("CSV export shape and escaping", () => {
  const csv = toCsv(rows, "GOLD");
  assert.ok(csv.startsWith("symbol,date,open,high,low,close,source\nGOLD,2016-01-04,1050,1070,1040,1060,radarprice\n"));
  assert.equal(csv.trim().split("\n").length, 5);
});

test("qualityReport grades and counts 10y/5y honestly", () => {
  const now = Date.parse("2026-01-05T00:00:00Z");
  const rep = qualityReport([
    { symbol: "GOLD", summary: summarize(rows, { now }) },
    { symbol: "EMPTY", summary: summarize([]) },
  ]);
  assert.equal(rep.symbols, 2); assert.equal(rep.with10y, 1); // 9.99y span, >=9.5y tolerance
  assert.equal(rep.byGrade.missing, 1);
  assert.ok(rep.attention.some((r) => r.symbol === "EMPTY"));
});

test("server wiring pins: long, on-date, csv, admin data-quality", () => {
  const src = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  for (const pin of ["/api/history/:symbol/long", "/api/history/:symbol/on/:date", "/api/admin/data-quality", "text/csv", "okAdmin(req)"])
    assert.ok(src.includes(pin), pin);
  const page = fs.readFileSync(new URL("../web/src/pages/[lang]/history.astro", import.meta.url), "utf8");
  assert.ok(page.includes("/long?years=") && page.includes("/on/"));
});
