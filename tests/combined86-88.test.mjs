// combined86-88: plans prototype-plan bypass, brief poisoned daily rows,
// news feed item bounds. Each test fails on the pre-fix code.
import test from "node:test";
import assert from "node:assert/strict";
import { effectiveLimits, isGrandfathered, validateScopes } from "../plans.js";
import { buildBrief, buildWeeklyBrief } from "../brief.js";
import { parseFeed } from "../news.js";

// 86: a plan name that collides with Object.prototype ("constructor",
// "toString", "__proto__") used to resolve to an inherited member instead
// of a plan: effectiveLimits returned NO limits at all (every cap check
// against undefined passes = unlimited), validateScopes accepted "all",
// and isGrandfathered said yes. Unknown plans must fall back / reject
// exactly like any other unknown plan string.
test("86 prototype plan names get free limits, never unlimited", () => {
  for (const plan of ["constructor", "toString", "__proto__", "hasOwnProperty", "nope", "", null, undefined]) {
    const lim = effectiveLimits(plan, "2020-01-01T00:00:00Z");
    assert.equal(lim.name, "Free", `plan=${String(plan)}`);
    assert.ok(Number.isFinite(lim.daily) && lim.daily > 0);
    assert.ok(Number.isFinite(lim.perMin) && lim.perMin > 0);
    assert.ok(Number.isFinite(lim.monthly) && lim.monthly > 0);
    assert.equal(lim.grandfathered, false);
    assert.equal(isGrandfathered(plan, "2020-01-01T00:00:00Z"), false);
  }
  // Real plans unchanged, grandfathering included.
  assert.equal(effectiveLimits("pro").name, "Pro");
  assert.equal(effectiveLimits("pro", "2020-01-01T00:00:00Z").grandfathered, true);
});

test("86 validateScopes rejects prototype plans/assets and non-string scopes without throwing", () => {
  const bySym = { GOLD: { sym: "GOLD", kind: "precious" } };
  assert.match(validateScopes("constructor", ["all"], bySym), /choose/);
  assert.match(validateScopes("free", ["sym:constructor"], bySym), /unknown asset/);
  assert.match(validateScopes("free", ["sym:__proto__"], bySym), /unknown asset/);
  for (const bad of [[42], [null], [{}], [["all"]], [true]]) {
    assert.equal(typeof validateScopes("free", bad, bySym), "string", JSON.stringify(bad));
  }
  assert.equal(validateScopes("free", ["sym:GOLD"], bySym), null);
  assert.equal(validateScopes("free", ["all"], bySym), null);
});

// 87: the daily brief trusted history rows verbatim (the weekly variant
// already filtered): a boolean value became price:true with a fabricated
// -99% move, NaN poisoned changePct and the 1y high, and impossible
// dates sorted as if real. Poisoned rows must be dropped, never priced.
const catalog = [
  { sym: "GOLD", name: "Gold", kind: "x" },
  { sym: "SILVER", name: "Silver", kind: "x" },
];
const bySym = Object.fromEntries(catalog.map((c) => [c.sym, c]));

test("87 daily brief drops boolean/NaN/impossible-date rows instead of pricing them", async () => {
  const dailyHistory = async (sym, days) => {
    if (days > 30) {
      // A full year of closes: a "1y high" needs >=300d span/120 rows.
      const rows = Array.from({ length: 340 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 0, 15 + i)).toISOString().slice(0, 10),
        value: 100 + (i % 20),
      }));
      rows.push({ date: "2026-12-20", value: 120 }, { date: "2026-12-21", value: NaN });
      return rows;
    }
    if (sym === "GOLD") return [
      { date: "2026-12-19", value: 100 },
      { date: "2026-13-40", value: 99999 }, // impossible date
      { date: "2026-12-20", value: true },  // boolean is not a price
    ];
    return [
      { date: "2026-12-19", value: "50" },  // numeric string stays valid
      { date: "2026-12-20", value: 55 },
    ];
  };
  const out = await buildBrief({
    getOverview: async () => ({ updated: "t", items: { GOLD: { price: NaN } } }),
    dailyHistory, catalog, bySym,
  });
  const gold = out.levels.find((l) => l.sym === "GOLD");
  assert.equal(gold.price, null, "no valid GOLD close and a NaN overview price => null, not true/NaN");
  assert.equal(gold.changePct, null);
  assert.ok(!out.losers.some((m) => m.sym === "GOLD"), "fabricated -99% loser must not appear");
  assert.ok(!out.gainers.some((m) => m.sym === "GOLD"));
  const silver = out.levels.find((l) => l.sym === "SILVER");
  assert.equal(silver.price, 55);
  assert.equal(silver.changePct, 10);
  assert.ok(Number.isFinite(out.goldHigh.high1y), "NaN row must not poison the 1y high");
  assert.equal(out.goldHigh.price, 120);
  assert.ok(Number.isFinite(out.goldHigh.belowPct));
  assert.ok(!JSON.stringify(out).includes("true"));
});

test("87 weekly brief also rejects boolean closes", async () => {
  const dailyHistory = async () => [
    { date: "2026-12-13", value: 100 },
    { date: "2026-12-20", value: true },
  ];
  const out = await buildWeeklyBrief({
    getOverview: async () => ({ updated: "t", items: {} }),
    dailyHistory, catalog, bySym,
  });
  assert.equal(out.moverCount, 0);
  assert.equal(out.levels[0].price, null);
});

// 88: parseFeed retained every item with unbounded title/link and trusted
// feed dates: one feed could pin a year-2999 item to the top of /api/news
// and make the cached response carry megabyte titles on every request
// (the body cap bounds the download, not what is retained and re-served).
test("88 parseFeed bounds item count, title and link, and distrusts far-future dates", () => {
  const big = "x".repeat(100_000);
  const xml = `<rss>${Array.from({ length: 500 }, (_, i) =>
    `<item><title>${big}${i}</title><link>https://example.com/${i}</link><pubDate>Mon, 21 Dec 2999 00:00:00 GMT</pubDate></item>`).join("")}</rss>`;
  const items = parseFeed(xml, "S", Date.parse("2026-12-21T00:00:00Z"));
  assert.ok(items.length <= 100, `items=${items.length}`);
  assert.ok(items[0].title.length <= 300, `title=${items[0].title.length}`);
  assert.equal(items[0].date, null, "far-future date is not trusted for sorting");
});

test("88 parseFeed drops duplicate/credentialed/oversize links, keeps normal items intact", () => {
  const long = `https://example.com/${"a".repeat(5000)}`;
  const xml = `<rss>
    <item><title>One</title><link>https://example.com/1</link><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate></item>
    <item><title>Dup</title><link>https://example.com/1</link><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate></item>
    <item><title>Creds</title><link>https://user:pass@example.com/2</link></item>
    <item><title>Long</title><link>${long}</link></item>
    <item><title>Two</title><link>https://example.com/3</link><pubDate>Mon, 21 Dec 2026 01:00:00 GMT</pubDate></item>
  </rss>`;
  const items = parseFeed(xml, "S", Date.parse("2026-12-21T12:00:00Z"));
  assert.deepEqual(items.map((i) => i.title), ["One", "Two"]);
  assert.equal(items[0].date, "2026-12-21T00:00:00.000Z");
});
