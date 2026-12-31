import { test } from "node:test";
import assert from "node:assert/strict";
import { sparklineSvg } from "./embed-chart.js";

test("sparkline: daily history rows render a polyline", () => {
  const svg = sparklineSvg([{ date: "2026-12-29", value: 100 }, { date: "2026-12-30", value: 110 }, { date: "2026-12-31", value: 105 }]);
  assert.match(svg, /<svg/);
  assert.match(svg, /<polyline/);
  assert.match(svg, /#3fb97f/); // ends above start
});

test("sparkline: down trend, flat series, junk filtered", () => {
  assert.match(sparklineSvg([10, 9, 8]), /#e5604f/);
  assert.match(sparklineSvg([5, 5, 5]), /<polyline/);
  assert.match(sparklineSvg([1, "x", null, 2]), /<polyline/);
});

test("sparkline: fewer than two usable points renders nothing", () => {
  assert.equal(sparklineSvg([]), "");
  assert.equal(sparklineSvg([42]), "");
  assert.equal(sparklineSvg(null), "");
  assert.equal(sparklineSvg("nope"), "");
  assert.equal(sparklineSvg([{ value: "x" }, {}]), "");
});

test("sparkline: long history capped, size clamped, no script", () => {
  const svg = sparklineSvg(Array.from({ length: 500 }, (_, i) => i), { width: 99999, height: 99999 });
  const points = svg.match(/points="([^"]+)"/)[1].split(" ");
  assert.ok(points.length <= 62, `points=${points.length}`);
  assert.match(svg, /width="600"/);
  assert.doesNotMatch(svg, /<script|on\w+=/);
});
