// combined92-egress.test.mjs — poisoned monthly-history rows in sources.js.
// monthly.js (slice 66) validates its Pink Sheet points, but the three
// history legs in sources.js did not: fetchPinksheetMonthly crashed on a
// null point / non-array series / null payload and passed rollover days,
// garbage days, year-2999 days, Infinity (JSON 1e999), `true` -> 1 and
// [16400] -> 16400 straight to bulkDaily (whose d::date cast then throws
// the whole insert, or stores Infinity); fetchFred counted 12 poison-only
// CSV rows as a "usable" series, so the API/curl fallbacks never ran.
// All three legs now share one validator: real ISO day, not future,
// finite positive decimal close, duplicates resolved (last wins),
// ascending order, row count capped.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchFred, fetchPinksheetMonthly } from "../sources.js";

const MAX_MONTHLY_ROWS = 2400; // pinned: 200 years of monthly points

const enc = new TextEncoder();

function streamResponse(body, { status = 200 } = {}) {
  let sent = false;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(), // no validators: no cache bleed between tests
    body: {
      getReader: () => ({
        read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: enc.encode(body) })),
        cancel: async () => {},
      }),
    },
    text: async () => { throw new Error("text() must not be used: bounded reader only"); },
  };
}

async function withEnv(vars, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v == null) delete process.env[k]; else process.env[k] = v;
  }
  try { return await fn(); } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v == null) delete process.env[k]; else process.env[k] = v;
    }
  }
}

const month = (i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`;
const csvOf = (rows) => ["observation_date,TEST", ...rows].join("\n") + "\n";
const validCsv = (n = 14, base = 100) => csvOf(Array.from({ length: n }, (_, i) => `${month(i)},${base + i}`));
const noCurl = async () => { throw new Error("curl must not run"); };

test("pinksheet: null point / junk entries skipped, valid points keep exact shape", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/p92-a.json" }, async () => {
    const payload = JSON.stringify({ series: { NICKEL: [["2024-01-01", 16000], null, "junk", 42, ["2024-02-01", "16100"]] } });
    assert.deepEqual(await fetchPinksheetMonthly("NICKEL", async () => streamResponse(payload)), [
      { day: "2024-01-01", close: 16000 },
      { day: "2024-02-01", close: 16100 }, // numeric string still accepted (pre-existing shape)
    ]);
  });
});

test("pinksheet: non-array series, null payload, missing series resolve [] instead of throwing", async () => {
  const bodies = ['{"series":{"NICKEL":"oops"}}', "null", '{"series":null}', "{}", '{"series":{"NICKEL":42}}'];
  for (const [i, body] of bodies.entries()) {
    await withEnv({ PINKSHEET_URL: `https://example.invalid/p92-b${i}.json` }, async () => {
      assert.deepEqual(await fetchPinksheetMonthly("NICKEL", async () => streamResponse(body)), [], body);
    });
  }
});

test("pinksheet: poison days/values dropped, duplicate day last-wins, ascending order", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/p92-c.json" }, async () => {
    // 1e999 parses to Infinity; written raw because JSON.stringify(Infinity) is null.
    const payload = '{"series":{"NICKEL":['
      + '["2024-02-01",16100],["2026-02-31",1],["garbage",2],["2999-01-01",3],'
      + '["2024-03-01",1e999],["2024-04-01",true],["2024-05-01",[16400]],'
      + '["2024-06-01",0],["2024-07-01",-5],["2024-08-01","0x10"],["2024-09-01",""],'
      + '["2024-01-01",16000],["2024-01-01",16500]]}}';
    assert.deepEqual(await fetchPinksheetMonthly("NICKEL", async () => streamResponse(payload)), [
      { day: "2024-01-01", close: 16500 },
      { day: "2024-02-01", close: 16100 },
    ]);
  });
});

test("pinksheet: row count capped at MAX_MONTHLY_ROWS, latest rows kept", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/p92-d.json" }, async () => {
    const start = Date.UTC(2015, 0, 1);
    const pts = Array.from({ length: MAX_MONTHLY_ROWS + 600 }, (_, i) => [
      new Date(start + i * 86400000).toISOString().slice(0, 10), 100 + i,
    ]);
    const rows = await fetchPinksheetMonthly("NICKEL", async () => streamResponse(JSON.stringify({ series: { NICKEL: pts } })));
    assert.equal(rows.length, MAX_MONTHLY_ROWS);
    assert.deepEqual(rows[0], { day: pts[600][0], close: 700 });
    assert.deepEqual(rows.at(-1), { day: pts.at(-1)[0], close: 100 + pts.length - 1 });
  });
});

test("fred csv: poison-only body no longer counts as usable; curl fallback serves", async () => {
  await withEnv({ FRED_API_KEY: null }, async () => {
    const poison = csvOf([
      ...Array.from({ length: 6 }, (_, i) => `2026-02-31,${100 + i}`),
      ...Array.from({ length: 3 }, (_, i) => `garbage-${i},Infinity`),
      ...Array.from({ length: 3 }, (_, i) => `2999-0${i + 1}-01,1e999`),
    ]);
    let curlCalls = 0;
    const rows = await fetchFred("POISON92A", async () => streamResponse(poison),
      async () => { curlCalls++; return validCsv(); });
    assert.equal(curlCalls, 1, "12 poison rows must not satisfy the >=12 usable threshold");
    assert.equal(rows.length, 14);
    assert.deepEqual(rows[0], { day: "2023-01-01", close: 100 });
  });
});

test("fred csv: mixed valid + poison keeps only valid, deduped and sorted", async () => {
  await withEnv({ FRED_API_KEY: null }, async () => {
    const body = csvOf([
      ...Array.from({ length: 14 }, (_, i) => `${month(i)},${i === 3 ? "." : 100 + i}`),
      "2023-01-01,99999", // duplicate day: last wins
      "2022-01-01,0x10", // hex is not a decimal close
      "2022-02-01,Infinity",
      "2999-01-01,123",
      "not-a-date,123",
    ]);
    const rows = await fetchFred("POISON92B", async () => streamResponse(body), noCurl);
    assert.equal(rows.length, 13); // 14 minus "."; every poison row dropped
    assert.deepEqual(rows[0], { day: "2023-01-01", close: 99999 });
    assert.deepEqual(rows.at(-1), { day: "2024-02-01", close: 113 });
    assert.ok(rows.every((r) => Number.isFinite(r.close) && r.close > 0));
    assert.deepEqual(rows.map((r) => r.day), [...rows.map((r) => r.day)].sort());
  });
});

test("fred api: poison observations filtered; non-array observations fall through to curl", async () => {
  await withEnv({ FRED_API_KEY: "test-key-92" }, async () => {
    const observations = [
      ...Array.from({ length: 14 }, (_, i) => ({ date: month(i), value: String(200 + i) })),
      { date: "2026-02-31", value: "1" },
      { date: "2999-01-01", value: "1" },
      { date: "2024-03-01", value: "Infinity" },
      { date: "2024-04-01", value: true },
      null,
    ];
    const fetchFn = async (url) => (url.includes("fredgraph.csv")
      ? streamResponse("nope", { status: 500 })
      : streamResponse(JSON.stringify({ observations })));
    const rows = await fetchFred("POISON92C", fetchFn, noCurl);
    assert.equal(rows.length, 14);
    assert.deepEqual(rows[0], { day: "2023-01-01", close: 200 });

    const fetchFn2 = async (url) => (url.includes("fredgraph.csv")
      ? streamResponse("nope", { status: 500 })
      : streamResponse(JSON.stringify({ observations: "oops" })));
    let curlCalls = 0;
    const rows2 = await fetchFred("POISON92D", fetchFn2, async () => { curlCalls++; return validCsv(); });
    assert.equal(curlCalls, 1, "non-array observations must fail the API leg, not throw past the chain");
    assert.equal(rows2.length, 14);
  });
});
