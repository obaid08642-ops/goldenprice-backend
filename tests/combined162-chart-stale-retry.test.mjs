// 162: chart stale-retry race — showChart() defers via rAF while the box
// has no layout size. A deferred call must never draw over a NEWER
// showChart() (range/unit switch while hidden) nor after hideChart()
// (failed/empty fetch): the old closure used to fire last and repaint
// the stale series. Normal deferral (box gains size, nothing newer)
// and the 60-frame cap must keep working.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const drawn = [];
const fakeSeries = {
  setData: (d) => drawn.push(d.map((p) => p.value ?? p.close)),
  update: (p) => drawn.push([p.value ?? p.close]),
  applyOptions: () => {},
  priceToCoordinate: () => 0,
};
globalThis.__fakeChart = () => ({
  applyOptions: () => {},
  addSeries: () => fakeSeries,
  removeSeries: () => {},
  remove: () => {},
  subscribeCrosshairMove: () => {},
  timeScale: () => ({
    subscribeVisibleLogicalRangeChange: () => {},
    fitContent: () => {},
    setVisibleLogicalRange: () => {},
    getVisibleLogicalRange: () => null,
    timeToCoordinate: () => 0,
  }),
});

const rafQueue = [];
globalThis.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
const flush = (n = 1) => { for (let i = 0; i < n && rafQueue.length; i++) rafQueue.shift()(); };
const flushAll = () => { let guard = 0; while (rafQueue.length && guard++ < 500) rafQueue.shift()(); };

const el = () => ({
  style: {}, dataset: {}, className: "", textContent: "",
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  setAttribute: () => {}, append: () => {}, addEventListener: () => {},
});
globalThis.document = {
  documentElement: { dir: "ltr", style: {} },
  createElement: el,
  getElementById: () => null,
  addEventListener: () => {},
};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#123456", fontFamily: "sans" });
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.MutationObserver = class { observe() {} disconnect() {} };
globalThis.matchMedia = () => ({ addEventListener: () => {} });

let src = readFileSync(new URL("../web/src/scripts/chart.ts", import.meta.url), "utf8");
src = src.replace(/import \{[\s\S]*?\} from "lightweight-charts";/, `
const createChart = () => globalThis.__fakeChart();
const CandlestickSeries = {}, AreaSeries = {};
const ColorType = { Solid: "solid" };
const LineStyle = { Dashed: 2 };
const TickMarkType = { Time: 0, TimeWithSeconds: 1, DayOfMonth: 2, Month: 3, Year: 4 };
`);
src = src.replace(/import \{ track \} from "\.\/analytics";/, "const track = () => {};");
const dir = mkdtempSync(join(tmpdir(), "chart162-"));
const file = join(dir, "chart.mts");
writeFileSync(file, src);
const { showChart, hideChart } = await import(file);

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const view = (key, v) => ({
  points: [{ x: 1000, v }, { x: 2000, v: v + 1 }],
  mode: "area", plain: false, intraday: false, lang: "en",
  unitLabel: "", format: String, viewKey: key,
});
const box = { clientWidth: 0, clientHeight: 200, style: {}, innerHTML: "", append: () => {}, addEventListener: () => {} }; // #938 wheel guard listens on the box
const last = () => drawn[drawn.length - 1];

// stale retry must not repaint over a newer draw
drawn.length = 0; box.clientWidth = 0;
showChart(box, view("A", 11));            // deferred (no size)
box.clientWidth = 800;
showChart(box, view("B", 22));            // newer draw wins
flushAll();                               // A's rAF fires late
is("newer draw kept", last(), [22, 23]);

// hideChart cancels a pending deferred draw
drawn.length = 0; box.clientWidth = 0;
showChart(box, view("C", 33));
hideChart(box);
box.clientWidth = 800;
flushAll();
is("hidden draw cancelled", drawn.length, 0);

// normal deferral still draws once the box gains size
drawn.length = 0; box.clientWidth = 0;
showChart(box, view("D", 44));
box.clientWidth = 800;
flushAll();
is("deferred draw lands", last(), [44, 45]);

// cap: a permanently unsized box still draws after the retry budget
drawn.length = 0; box.clientWidth = 0;
showChart(box, view("E", 55));
flushAll();
is("cap draw lands", last(), [55, 56]);

console.log(`162 chart-stale-retry: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
