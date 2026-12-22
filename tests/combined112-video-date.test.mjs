import test from "node:test";
import assert from "node:assert/strict";
import { videoPublishFields, formatPublishDate } from "../video-date.js";

test("impossible calendar dates do not roll forward", () => {
  assert.deepEqual(videoPublishFields("2026-02-31"), {});
  assert.deepEqual(videoPublishFields("2026-02-29"), {}); // 2026 not leap
  assert.equal(formatPublishDate("en", "2026-02-31"), null);
  assert.equal(formatPublishDate("en", "2024-02-29"), "February 29, 2024");
});
test("non-date inputs never become a 1970 label", () => {
  assert.deepEqual(videoPublishFields(true), {});
  assert.deepEqual(videoPublishFields(0), {});
  assert.deepEqual(videoPublishFields({}), {});
});
test("real instants still format in Riyadh", () => {
  const f = videoPublishFields("2026-12-11T21:30:00Z"); // 00:30 Riyadh next day
  assert.equal(f.publishedDate, "2026-12-12");
  assert.equal(formatPublishDate("en", "2026-12-11"), "December 11, 2026");
});
