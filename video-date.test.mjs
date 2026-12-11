// Fixture tests: node --test video-date.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { videoPublishFields, formatPublishDate } from "./video-date.js";

test("publish fields: ISO instant + Riyadh calendar date", () => {
  // 2026-12-11 06:00 Riyadh = 03:00 UTC, same calendar day.
  assert.deepEqual(videoPublishFields("2026-12-11T03:00:00.000Z"), {
    publishedAt: "2026-12-11T03:00:00.000Z", publishedDate: "2026-12-11",
  });
  // 22:30 UTC is already 01:30 next day in Riyadh: date rolls forward.
  assert.equal(videoPublishFields("2026-12-11T22:30:00Z").publishedDate, "2026-12-12");
  // Date objects (as returned by the DB driver) work too.
  assert.equal(videoPublishFields(new Date("2026-12-11T03:00:00Z")).publishedDate, "2026-12-11");
});

test("publish fields: missing/invalid date omits fields (label hides)", () => {
  for (const bad of [null, undefined, "", "not-a-date", NaN]) {
    assert.deepEqual(videoPublishFields(bad), {});
  }
});

test("label date formatting is localized, day never shifts", () => {
  assert.equal(formatPublishDate("en", "2026-12-11"), "December 11, 2026");
  assert.match(formatPublishDate("ar", "2026-12-11"), /2026|٢٠٢٦/);
  assert.match(formatPublishDate("fr", "2026-12-11"), /11 décembre 2026/);
  // Full instant late in the UTC day still shows the Riyadh day given.
  assert.equal(formatPublishDate("en", "2026-12-11T12:00:00Z"), "December 11, 2026");
});

test("label date formatting: missing/invalid hides gracefully", () => {
  for (const bad of [null, undefined, "", "garbage", 42]) {
    assert.equal(formatPublishDate("ar", bad), null);
  }
});
