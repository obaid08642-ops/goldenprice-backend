import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchAsset, validateQuote, cadenceOf } from "../src/sources.js";
import { createSlotFetcher, fetchSlotOnce, parseSlotConfig, SHAPES } from "../src/adapters.js";
import { sweepOnce, scheduledFeed, dueAssets, strategyFor, toleranceFor } from "../src/fetch-sweep.js";
import { scheduled } from "../src/worker.js";
import { diffJson } from "../src/compare.js";
import { SYMBOLS } from "../src/catalog-symbols.js";
import { NOW, jsonRes, textRes, mockFetch, deps, stdEnv, chart, priceField, cryptoSimple, LME_PAGE } from "./fixtures.mjs";

// Field-by-field shape proof against the current fetchAsset output shape:
// diffJson (compare.js) must find zero differing AND zero volatile fields.
function assertShape(expected, actual) {
  const d = diffJson(expected, actual);
  assert.deepEqual(d.diffs, [], JSON.stringify(d.diffs));
  assert.equal(d.volatile.length, 0, JSON.stringify(d.volatile));
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
}

test("quorum agree: exact output shape, even-count median, attempts", async () => {
  const fetchFn = mockFetch([
    { match: "a.invalid/chart/GC%3DF", respond: () => jsonRes(chart("GC=F", 4500)) },
    { match: "b.invalid/price?symbol=GOLD", respond: () => jsonRes(priceField("GOLD", 4509)) },
  ]);
  const { fetchSlot } = createSlotFetcher(stdEnv(), deps(fetchFn));
  const r = await fetchAsset("GOLD", { strategy: "parallel-quorum", fetchSlot, nowMs: NOW });
  assertShape({
    ok: true, symbol: "GOLD", price: 4504.5, ts: NOW,
    sourceSlot: "quorum:slot-a+slot-b", strategy: "parallel-quorum",
    spreadPct: (9 / 4504.5) * 100,
    attempts: [
      { slot: "slot-a", ok: true, reason: null },
      { slot: "slot-b", ok: true, reason: null },
    ],
  }, r);
});

test("quorum disagreement >0.5% rejects all, no price field", async () => {
  const fetchFn = mockFetch([
    { match: "a.invalid", respond: () => jsonRes(chart("SI=F", 60)) },
    { match: "b.invalid", respond: () => jsonRes(priceField("SILVER", 62)) },
  ]);
  const { fetchSlot } = createSlotFetcher(stdEnv(), deps(fetchFn));
  const r = await fetchAsset("SILVER", { strategy: "parallel-quorum", fetchSlot, nowMs: NOW });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "source-disagreement");
  assert.ok(r.spreadPct > 0.5 && r.spreadPct < 3.4, String(r.spreadPct));
  assert.ok(!("price" in r));
  assert.deepEqual(Object.keys(r).sort(), ["attempts", "ok", "reason", "spreadPct", "symbol"]);
});

test("anti-mixup: chart echo for another asset fails over (alternating)", async () => {
  const fetchFn = mockFetch([
    { match: "a.invalid", respond: () => jsonRes(chart("CL=F", 999)) }, // BRENT asked, WTI code echoed
    { match: "b.invalid", respond: () => jsonRes(priceField("BRENT", 82.5)) },
  ]);
  const { fetchSlot } = createSlotFetcher(stdEnv(), deps(fetchFn));
  const r = await fetchAsset("BRENT", { strategy: "alternating", fetchSlot, nowMs: NOW });
  assertShape({
    ok: true, symbol: "BRENT", price: 82.5, ts: NOW, sourceSlot: "slot-b",
    strategy: "alternating",
    attempts: [
      { slot: "slot-a", ok: false, reason: "symbol-mismatch" },
      { slot: "slot-b", ok: true, reason: null },
    ],
  }, r);
});

test("crypto: 3-slot quorum, wrong-id response is mixup, stale payload rejected", async () => {
  const env = stdEnv();
  const okFetch = mockFetch([
    { match: "a.invalid", respond: () => jsonRes(chart("BTC-USD", 97000)) },
    { match: "b.invalid", respond: () => jsonRes(priceField("BTC", 97050)) },
    { match: "c.invalid", respond: () => jsonRes(cryptoSimple("bitcoin", 96980)) },
  ]);
  const r = await fetchAsset("BTC", {
    strategy: "parallel-quorum", fetchSlot: createSlotFetcher(env, deps(okFetch)).fetchSlot, nowMs: NOW,
  });
  assert.equal(r.ok, true);
  assert.equal(r.price, 97000); // median of 96980/97000/97050
  assert.equal(r.sourceSlot, "quorum:slot-a+slot-b+slot-c");

  const wrongId = mockFetch([{ match: "c.invalid", respond: () => jsonRes(cryptoSimple("ethereum", 3400)) }]);
  await assert.rejects(
    fetchSlotOnce(env, "slot-c", "BTC", deps(wrongId)),
    (e) => e.code === "symbol-mismatch");

  const stale = mockFetch([{ match: "c.invalid", respond: () => jsonRes(cryptoSimple("bitcoin", 97000, NOW / 1000 - 3600)) }]);
  const q = await fetchSlotOnce(env, "slot-c", "BTC", deps(stale));
  assert.equal(validateQuote("BTC", q, NOW).reason, "stale"); // majors max age 30s
});

test("race: first valid wins, slow slot abandoned not awaited", async () => {
  const fetchFn = mockFetch([
    { match: "a.invalid", respond: () => new Promise(() => {}) }, // never answers
    { match: "b.invalid", respond: () => jsonRes(priceField("ETH", 3400)) },
    { match: "c.invalid", respond: () => new Promise(() => {}) },
  ]);
  const env = stdEnv();
  const cfg = JSON.parse(env.FEED_SLOTS_JSON);
  cfg["slot-a"][0].timeoutMs = 100; cfg["slot-c"][0].timeoutMs = 100;
  env.FEED_SLOTS_JSON = JSON.stringify(cfg);
  const { fetchSlot } = createSlotFetcher(env, deps(fetchFn));
  const r = await fetchAsset("ETH", { strategy: "parallel-race", fetchSlot, nowMs: NOW });
  assertShape({
    ok: true, symbol: "ETH", price: 3400, ts: NOW, sourceSlot: "slot-b",
    strategy: "parallel-race",
    attempts: [{ slot: "slot-b", ok: true, reason: null }],
  }, r);
});

test("unit factor + sanity range: copper lb->ton, wheat cents, gold out-of-range", async () => {
  const env = stdEnv();
  const copper = mockFetch([{ match: "a.invalid", respond: () => jsonRes(chart("HG=F", 4.5)) }]);
  assert.equal((await fetchSlotOnce(env, "slot-a", "COPPER", deps(copper))).price, 4.5 * 2204.62);
  const wheat = mockFetch([{ match: "a.invalid", respond: () => jsonRes(chart("ZW=F", 550)) }]);
  assert.equal((await fetchSlotOnce(env, "slot-a", "WHEAT", deps(wheat))).price, 5.5);
  const badGold = mockFetch([{ match: "a.invalid", respond: () => jsonRes(chart("GC=F", 50)) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-a", "GOLD", deps(badGold)), (e) => e.code === "out-of-range");
});

test("fx shapes: rates-table cross, realtime echo, convert", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "fx-rates", url: "https://a.invalid/latest?base=USD" }],
      "slot-b": [{ shape: "fx-realtime", url: "https://b.invalid/query?from={base}&to={quote}", keyEnv: "SLOT_B_KEY", keyParam: "apikey" }],
      "slot-c": [{ shape: "fx-convert", url: "https://c.invalid/convert?from={base}&to={quote}" }],
    }),
    SLOT_B_KEY: "fixture-key",
  };
  const rates = mockFetch([{ match: "a.invalid", respond: () => jsonRes({ base: "USD", date: "2026-12-25", rates: { EUR: 0.92, JPY: 155 } }) }]);
  assert.ok(Math.abs((await fetchSlotOnce(env, "slot-a", "EURUSD", deps(rates))).price - 1 / 0.92) < 1e-12);
  assert.equal((await fetchSlotOnce(env, "slot-a", "USDJPY", deps(rates))).price, 155);
  await assert.rejects(fetchSlotOnce(env, "slot-a", "DXY", deps(rates)), (e) => e.code === "not-applicable");

  const rt = (from, to, v) => mockFetch([{
    match: "b.invalid",
    respond: () => jsonRes({ "Realtime Currency Exchange Rate": {
      "1. From_Currency Code": from, "3. To_Currency Code": to,
      "5. Exchange Rate": String(v), "6. Last Refreshed": "2026-12-25 12:00:00" } }),
  }]);
  assert.equal((await fetchSlotOnce(env, "slot-b", "EURUSD", deps(rt("EUR", "USD", 1.087)))).price, 1.087);
  await assert.rejects(fetchSlotOnce(env, "slot-b", "EURUSD", deps(rt("GBP", "USD", 1.27))),
    (e) => e.code === "symbol-mismatch");

  const conv = mockFetch([{ match: "c.invalid", respond: () => jsonRes({ result: 48.5, query: { from: "USD", to: "EGP" } }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-c", "USDEGP", deps(conv))).price, 48.5);
});

test("industrial shapes: commodity sentence CNY+unit, LME table, quorum", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "html-commodity", url: "https://a.invalid/commodity/{page}", requires: "page" }],
      "slot-b": [{ shape: "html-table-lme", url: "https://b.invalid/markdaten" }],
    }),
    FEED_RATES_JSON: JSON.stringify({ CNY: 7.2 }),
  };
  const fetchFn = mockFetch([
    { match: "a.invalid/commodity/nickel", respond: () => textRes("<html><body>Nickel rose to 128,000 CNY/T on Friday.</body></html>") },
    { match: "b.invalid", respond: () => textRes(LME_PAGE) },
  ]);
  const { fetchSlot } = createSlotFetcher(env, deps(fetchFn));
  const r = await fetchAsset("NICKEL", { strategy: "parallel-quorum", fetchSlot, nowMs: NOW });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.price - (128000 / 7.2 + 17800) / 2) < 1e-9, String(r.price));

  const uranium = mockFetch([{ match: "a.invalid", respond: () => textRes("<body>Uranium climbed to 82.5 USD/Lbs.</body>") }]);
  assert.equal((await fetchSlotOnce(env, "slot-a", "URANIUM", deps(uranium))).price, 82.5);
  const uraniumTon = mockFetch([{ match: "a.invalid", respond: () => textRes("<body>Uranium climbed to 182,000 USD/T.</body>") }]);
  assert.ok(Math.abs((await fetchSlotOnce(env, "slot-a", "URANIUM", deps(uraniumTon))).price - 182000 / 2204.62) < 1e-9);

  const noRate = { ...env, FEED_RATES_JSON: "{}" };
  await assert.rejects(fetchSlotOnce(noRate, "slot-a", "NICKEL", deps(fetchFn)), (e) => e.code === "rate-missing");
  await assert.rejects(fetchSlotOnce(env, "slot-b", "COBALT", deps(fetchFn)), (e) => e.code === "not-applicable");
});

test("monthly + csv shapes: factor, point ts, stale rejection", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "monthly-json", url: "https://a.invalid/monthly.json", requires: "monthly" }],
      "slot-b": [{ shape: "csv-series", url: "https://b.invalid/graph.csv?id={series}", requires: "series" }],
    }),
  };
  const monthly = (day, v) => mockFetch([{ match: "a.invalid", respond: () => jsonRes({ series: { TEA: [["2026-10-01", 3.9], [day, v]] } }) }]);
  const q = await fetchSlotOnce(env, "slot-a", "TEA", deps(monthly("2026-11-01", 4.0)));
  assert.ok(Math.abs(q.price - 4.0 * 0.45359237) < 1e-12); // catalog factor applied
  assert.equal(q.ts, Date.parse("2026-11-01"));
  assert.equal(validateQuote("TEA", q, NOW).ok, true); // monthly cadence, not 900s
  const old = await fetchSlotOnce(env, "slot-a", "TEA", deps(monthly("2026-08-01", 4.0)));
  assert.equal(validateQuote("TEA", old, NOW).reason, "stale");
  assert.equal(cadenceOf("TEA"), 35 * 86400);
  assert.equal(cadenceOf("NICKEL"), 2 * 86400);

  const csv = mockFetch([{ match: "b.invalid", respond: () => textRes("DATE,VALUE\n2026-10-01,17500\n2026-11-01,.\n2026-12-01,17800\n") }]);
  const cq = await fetchSlotOnce(env, "slot-b", "NICKEL", deps(csv));
  assert.equal(cq.price, 17800);
  assert.equal(cq.ts, Date.parse("2026-12-01"));
  // A month-old series point must not pass as a live manual quote.
  assert.equal(validateQuote("NICKEL", cq, NOW).reason, "stale");
});

test("remaining shapes: metal-spot, dex-pairs, crypto-asset, token-attr, json-path, html-anchored", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [
        { shape: "metal-spot", url: "https://a.invalid/spot?metal={slug}", kinds: ["precious", "industrial"] },
        { shape: "dex-pairs", url: "https://a.invalid/dex/{id}", kinds: ["crypto"] },
      ],
      "slot-b": [
        { shape: "crypto-asset", url: "https://b.invalid/assets/{id}", kinds: ["crypto"] },
        { shape: "json-path", url: "https://b.invalid/q/{sym}", pricePath: "data.price", symbolPath: "data.symbol" },
      ],
      "slot-c": [
        { shape: "token-attr", url: "https://c.invalid/tokens/{id}", kinds: ["crypto"] },
        { shape: "html-anchored", url: "https://c.invalid/quote/{slug}" },
      ],
    }),
  };
  const spot = mockFetch([{ match: "a.invalid/spot", respond: () => jsonRes({ metal: "platinum", currency: "USD", rate: { ask: 1550.5 } }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-a", "PLATINUM", deps(spot))).price, 1550.5);
  const spotEur = mockFetch([{ match: "a.invalid/spot", respond: () => jsonRes({ metal: "platinum", currency: "EUR", rate: { price: 1400 } }) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-a", "PLATINUM", deps(spotEur)), (e) => e.code === "not-applicable");

  const dex = mockFetch([{ match: "a.invalid/dex", respond: () => jsonRes({ pairs: [
    { priceUsd: "999", baseToken: { symbol: "OTHER" } },
    { priceUsd: "97000", baseToken: { symbol: "BTC" } },
  ] }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-a", "BTC", deps(dex))).price, 97000);
  const dexWrong = mockFetch([{ match: "a.invalid/dex", respond: () => jsonRes({ pairs: [{ priceUsd: "1", baseToken: { symbol: "OTHER" } }] }) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-a", "BTC", deps(dexWrong)), (e) => e.code === "symbol-mismatch");

  const asset = mockFetch([{ match: "b.invalid/assets", respond: () => jsonRes({ data: { id: "solana", symbol: "SOL", priceUsd: "210.5" } }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-b", "SOL", deps(asset))).price, 210.5);
  const jp = mockFetch([{ match: "b.invalid/q", respond: () => jsonRes({ data: { symbol: "SILVER", price: 60.25 } }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-b", "SILVER", deps(jp))).price, 60.25);
  const jpWrong = mockFetch([{ match: "b.invalid/q", respond: () => jsonRes({ data: { symbol: "GOLD", price: 4500 } }) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-b", "SILVER", deps(jpWrong)), (e) => e.code === "symbol-mismatch");

  const attr = mockFetch([{ match: "c.invalid/tokens", respond: () => jsonRes({ data: { attributes: { symbol: "SOL", price_usd: "211" } } }) }]);
  assert.equal((await fetchSlotOnce(env, "slot-c", "SOL", deps(attr))).price, 211);
  const anchored = mockFetch([{ match: "c.invalid/quote", respond: () => textRes(`<div>noise 12345</div><span data-test="last-price">$4,501.25</span>`) }]);
  assert.equal((await fetchSlotOnce(env, "slot-c", "GOLD", deps(anchored))).price, 4501.25);
  const unanchored = mockFetch([{ match: "c.invalid/quote", respond: () => textRes(`<div>Gold 4501.25 silver 60</div>`) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-c", "GOLD", deps(unanchored)), (e) => e.code === "parse-fail");
});

test("timeout + bounded retry: 5xx retried, 4xx not, 429 honors retry-after", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "chart-meta", url: "https://a.invalid/chart/{code}", timeoutMs: 100, retries: 2 }],
      "slot-b": [{ shape: "price-field", url: "https://b.invalid/price?symbol={sym}" }],
    }),
  };
  // 500 then success
  const flaky = mockFetch([
    { match: "a.invalid", respond: (u, i, nth) => nth === 1 ? jsonRes({}, 500) : jsonRes(chart("CL=F", 78)) },
  ]);
  const f1 = createSlotFetcher(env, deps(flaky));
  assert.equal((await f1.fetchSlot("slot-a", "WTI")).price, 78);
  assert.equal(f1.stats.httpRequests, 2);
  assert.equal(f1.stats.retries, 1);

  // 404: no retry, fail over
  const calls = [];
  const nf = mockFetch([
    { match: "a.invalid", respond: () => jsonRes({}, 404) },
    { match: "b.invalid", respond: () => jsonRes(priceField("NATGAS", 3.2)) },
  ], calls);
  const r = await fetchAsset("NATGAS", {
    strategy: "alternating", fetchSlot: createSlotFetcher(env, deps(nf)).fetchSlot, nowMs: NOW,
  });
  assert.equal(r.ok, true);
  assert.equal(r.attempts[0].reason, "http-4xx");
  assert.equal(calls.filter((c) => c.url.includes("a.invalid")).length, 1);

  // 429 with retry-after, then success; sleep recorded
  const sleeps = [];
  const limited = mockFetch([
    { match: "a.invalid", respond: (u, i, nth) => nth === 1
      ? jsonRes({}, 429, { "retry-after": "1" }) : jsonRes(chart("RB=F", 2.1)) },
  ]);
  const f3 = createSlotFetcher(env, deps(limited, { sleep: async (ms) => sleeps.push(ms) }));
  assert.equal((await f3.fetchSlot("slot-a", "GASOLINE")).price, 2.1);
  assert.ok(sleeps.includes(1000), JSON.stringify(sleeps));

  // hang -> timeout per try, bounded retries, then coded failure
  const hang = mockFetch([{
    match: "a.invalid",
    respond: (u, init) => new Promise((_, reject) =>
      init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))),
  }]);
  const f4 = createSlotFetcher(env, deps(hang));
  await assert.rejects(f4.fetchSlot("slot-a", "HEATOIL"), (e) => e.code === "timeout");
  assert.equal(f4.stats.httpRequests, 3); // 1 + 2 retries, never more
  assert.equal(f4.stats.timeouts, 3);
});

test("keys only from env, never in output; missing key fetches nothing", async () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [{ shape: "price-field", url: "https://a.invalid/price?symbol={sym}", keyEnv: "SLOT_A_KEY", keyParam: "apikey" }],
      "slot-b": [{ shape: "price-field", url: "https://b.invalid/price?symbol={sym}", keyEnv: "SLOT_B_KEY", keyHeader: "x-api-key" }],
    }),
    SLOT_A_KEY: "fixture-secret-a",
  };
  const calls = [];
  const fetchFn = mockFetch([
    { match: "a.invalid", respond: () => jsonRes(priceField("GOLD", 4500)) },
    { match: "b.invalid", respond: () => jsonRes(priceField("GOLD", 4501)) },
  ], calls);
  const { fetchSlot } = createSlotFetcher(env, deps(fetchFn));
  const r = await fetchAsset("GOLD", { strategy: "parallel-quorum", fetchSlot, nowMs: NOW });
  assert.equal(r.ok, false); // quorum needs 2, slot-b has no key
  assert.equal(r.reason, "quorum-not-met");
  assert.equal(r.attempts.find((a) => a.slot === "slot-b").reason, "key-missing");
  assert.ok(calls[0].url.includes("apikey=fixture-secret-a")); // key reached upstream only
  assert.equal(calls.length, 1); // missing-key slot made no request
  const pub = JSON.stringify(r);
  assert.ok(!pub.includes("fixture-secret") && !pub.includes(".invalid"), pub);
});

test("config validation: https only, known shape/placeholder, bad JSON", () => {
  const bad = [
    { "slot-a": [{ shape: "chart-meta", url: "http://a.invalid/{code}" }] },
    { "slot-a": [{ shape: "nope", url: "https://a.invalid/{code}" }] },
    { "slot-a": [{ shape: "chart-meta", url: "https://a.invalid/{wat}" }] },
    { "slot-a": [{ shape: "price-field", url: "https://a.invalid/?k={key}" }] },
    { "slot-a": [{ shape: "chart-meta", url: "https://user:pass@a.invalid/{code}" }] },
  ];
  for (const cfg of bad) {
    assert.throws(() => parseSlotConfig({ FEED_SLOTS_JSON: JSON.stringify(cfg) }),
      (e) => e.code === "config-invalid", JSON.stringify(cfg));
  }
  assert.throws(() => parseSlotConfig({ FEED_SLOTS_JSON: "{nope" }), (e) => e.code === "config-invalid");
  assert.equal(SHAPES.length, 16);
});

test("coverage: every one of 157 assets resolves >=2 configured slots", () => {
  const env = {
    FEED_SLOTS_JSON: JSON.stringify({
      "slot-a": [
        { shape: "chart-meta", url: "https://a.invalid/chart/{code}", requires: "code" },
        { shape: "html-commodity", url: "https://a.invalid/commodity/{page}", requires: "page" },
        { shape: "monthly-json", url: "https://a.invalid/monthly.json", requires: "monthly" },
      ],
      "slot-b": [
        { shape: "price-field", url: "https://b.invalid/price?symbol={sym}", requires: "code" },
        { shape: "metal-spot", url: "https://b.invalid/spot?metal={slug}", requires: "page" },
        { shape: "json-path", url: "https://b.invalid/q/{sym}", pricePath: "value", symbolPath: "symbol", requires: "monthly" },
      ],
      "slot-c": [
        { shape: "crypto-simple", url: "https://c.invalid/simple?ids={id}", kinds: ["crypto"] },
        { shape: "fx-rates", url: "https://c.invalid/latest", kinds: ["forex"] },
        { shape: "csv-series", url: "https://c.invalid/graph.csv?id={series}", requires: "series" },
      ],
    }),
  };
  const { resolve } = createSlotFetcher(env, deps(async () => jsonRes({})));
  let two = 0, three = 0;
  for (const sym of SYMBOLS) {
    const n = ["slot-a", "slot-b", "slot-c"].filter((s) => resolve(s, sym)).length;
    assert.ok(n >= 2, `${sym} resolves ${n} slots`);
    if (n >= 2) two++;
    if (n === 3) three++;
  }
  assert.equal(two, 157);
  assert.ok(three >= 39, `three-slot assets ${three}`); // all crypto at least
});

test("sweep: due-by-cadence, summary counts, last-good kept on failure", async () => {
  const lastRun = Object.fromEntries([...SYMBOLS].map((s) => [s, NOW]));
  lastRun.BTC = NOW - 60_000; lastRun.ETH = NOW - 60_000;
  assert.deepEqual(dueAssets(NOW, lastRun), ["BTC", "ETH"]);

  const env = stdEnv();
  const fetchFn = mockFetch([
    { match: "a.invalid/chart/BTC", respond: () => jsonRes(chart("BTC-USD", 97000)) },
    { match: "b.invalid/price?symbol=BTC", respond: () => jsonRes(priceField("BTC", 97010)) },
    { match: "c.invalid", respond: () => jsonRes(cryptoSimple("bitcoin", 96990)) },
    { match: "a.invalid/chart/GC", respond: () => jsonRes(chart("GC=F", 4500)) },
    { match: "b.invalid/price?symbol=GOLD", respond: () => jsonRes(priceField("GOLD", 4700)) },
  ]);
  const lastGood = new Map([["GOLD", { price: 4490, ts: NOW - 300_000 }]]);
  const out = await sweepOnce(env, deps(fetchFn, { nowMs: NOW, symbols: ["BTC", "GOLD"], lastGood, lastRun: {} }));
  assert.equal(out.enabled, true);
  assert.deepEqual(out.summary, {
    due: 2, attempted: 2, deferred: 0, ok: 1, failed: 1,
    byReason: { "source-disagreement": 1 },
    byStrategy: { "parallel-quorum": 2 },
    httpRequests: 5, monthlyDue: 0,
  });
  const gold = out.results.find((r) => r.symbol === "GOLD");
  assert.equal(gold.keptLastGood, true);
  assert.equal(gold.lastGoodPrice, 4490);
  assert.ok(!("price" in gold)); // disagreed price never presented as current
  assert.equal(lastGood.get("BTC").price, 97000);
  assert.equal(strategyFor("BTC", {}), "parallel-quorum");
  assert.equal(strategyFor("AAPL", {}), "alternating");
  assert.equal(strategyFor("AAPL", { FEED_STRATEGY: "parallel-race" }), "parallel-race");
  assert.equal(toleranceFor("GOLD", {}), 0.5);
  assert.equal(toleranceFor("NICKEL", { FEED_TOLERANCE_JSON: '{"industrial":12}' }), 12);
});

test("scheduled handler: sweep disabled by default, enabled only by flag+config", async () => {
  const boom = async () => { throw new Error("must not fetch"); };
  assert.deepEqual(await scheduledFeed({}, deps(boom)), { enabled: false, reason: "disabled" });
  assert.equal((await scheduledFeed({ FEED_SWEEP_ENABLED: "1" }, deps(boom))).reason, "not-configured");

  // worker scheduled(): warm paths run, feed sweep stays off without flag
  const warmCalls = [];
  const warmFetch = mockFetch([{ match: "origin.invalid", respond: () => jsonRes({ ok: 1 }) }], warmCalls);
  const cache = { match: async () => undefined, put: async () => {} };
  const off = await scheduled({ ORIGIN_URL: "https://origin.invalid" }, { fetch: warmFetch, cache });
  assert.deepEqual(off.feed, { enabled: false, reason: "disabled" });
  assert.deepEqual(off.write, { status: "off", buffered: 0, statementsUpperBound: 0 });
  assert.equal(warmCalls.length, 3);

  const env = { ORIGIN_URL: "https://origin.invalid", FEED_SWEEP_ENABLED: "1", ...stdEnv() };
  const feedFetch = mockFetch([
    { match: "a.invalid", respond: () => jsonRes(chart("GC=F", 4500)) },
    { match: "b.invalid", respond: () => jsonRes(priceField("GOLD", 4502)) },
  ]);
  const on = await scheduled(env, {
    fetch: warmFetch, cache,
    feedDeps: deps(feedFetch, { nowMs: NOW, symbols: ["GOLD"] }),
  });
  assert.equal(on.feed.enabled, true);
  assert.equal(on.feed.summary.ok, 1);
});

test("no provider endpoints or keys in adapter code; body cap enforced", async () => {
  for (const f of ["src/adapters.js", "src/fetch-sweep.js", "src/sources.js", "src/feed-symbols.js"]) {
    const src = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/https?:\/\//.test(src), `${f} contains a literal endpoint`);
  }
  const env = { ...stdEnv(), FEED_MAX_BYTES: "10000" };
  const big = mockFetch([{ match: "b.invalid", respond: () => textRes("x".repeat(10001)) }]);
  await assert.rejects(fetchSlotOnce(env, "slot-b", "GOLD", deps(big)), (e) => e.code === "body-too-large");
  assert.equal(validateQuote("GOLD", { symbol: "GOLD", price: 1, ts: NOW + 3600_000 }, NOW).reason, "future-ts");
});
