// sources-bounded.test.mjs — FRED CSV / FRED API / Pink Sheet body caps.
// Those three reads used r.text()/r.json() with only a timeout, so an
// upstream body of any size was materialised in memory. They now stream
// through egress-fetch's bounded reader (fetchFn-injectable, news.js style);
// these tests pin the caps, the oversize-cancel behaviour, the preserved
// return shapes, and fetchFred's fallback chain.
import test from "node:test";
import assert from "node:assert/strict";
import { fetchFred, fetchPinksheetMonthly, SOURCE_BODY_CAPS } from "../sources.js";
import { MAX_RESPONSE_BYTES } from "../egress-fetch.js";

const enc = new TextEncoder();
const CHUNK = 256 * 1024;

function streamResponse(chunks, { status = 200, onCancel, onRead } = {}) {
  let i = 0;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers(), // no validators: no cache bleed between tests
    body: {
      getReader: () => ({
        read: async () => { onRead?.(); return i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }; },
        cancel: async () => { onCancel?.(); },
      }),
    },
    text: async () => { throw new Error("text() must not be used: bounded reader only"); },
    json: async () => { throw new Error("json() must not be used: bounded reader only"); },
  };
}

// Offered body comfortably past `cap`, in shared chunks (never materialised
// by the code under test if the cap works).
function oversizeChunks(cap) {
  const chunk = new Uint8Array(CHUNK).fill(120);
  return Array.from({ length: Math.floor(cap / CHUNK) + 4 }, () => chunk);
}

const month = (i) => `${2023 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`;
const csvRows = (n = 14) =>
  ["observation_date,TEST", ...Array.from({ length: n }, (_, i) =>
    `${month(i)},${i === 3 ? "." : 100 + i}`)].join("\n") + "\n";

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

test("caps are positive, per-source, and under the egress ceiling", () => {
  for (const cap of Object.values(SOURCE_BODY_CAPS)) {
    assert.ok(cap > 0 && cap < MAX_RESPONSE_BYTES, `cap ${cap} must tighten the ${MAX_RESPONSE_BYTES} ceiling`);
  }
  // Pink Sheet JSON is ~95 KB in-repo; the cap must leave real headroom.
  assert.ok(SOURCE_BODY_CAPS.pinksheet > 10 * 95 * 1024);
});

test("FRED CSV happy path: same {day, close} shape, '.' rows filtered, no fallback", async () => {
  const body = enc.encode(csvRows());
  let calls = 0;
  const fetchFn = async (url) => {
    calls++;
    assert.match(url, /fredgraph\.csv\?id=TESTCSV1$/);
    return streamResponse([body.slice(0, 40), body.slice(40)]);
  };
  const rows = await fetchFred("TESTCSV1", fetchFn, async () => { throw new Error("curl must not run"); });
  assert.equal(calls, 1);
  assert.equal(rows.length, 13); // 14 rows minus the "." one
  assert.deepEqual(rows[0], { day: "2023-01-01", close: 100 });
  assert.deepEqual(rows.at(-1), { day: "2024-02-01", close: 113 });
});

test("FRED API happy path after CSV HTTP failure: observations shape preserved", async () => {
  await withEnv({ FRED_API_KEY: "test-key" }, async () => {
    const observations = Array.from({ length: 14 }, (_, i) => ({
      date: month(i),
      value: i === 2 ? "." : String(200 + i),
    }));
    const seen = [];
    const fetchFn = async (url) => {
      seen.push(url);
      if (url.includes("fredgraph.csv")) return streamResponse([enc.encode("nope")], { status: 500 });
      assert.match(url, /api\.stlouisfed\.org\/fred\/series\/observations\?series_id=TESTAPI1&/);
      assert.match(url, /file_type=json$/);
      return streamResponse([enc.encode(JSON.stringify({ observations }))]);
    };
    const rows = await fetchFred("TESTAPI1", fetchFn, async () => { throw new Error("curl must not run"); });
    assert.equal(seen.length, 2, "one CSV attempt (no retry), then the API");
    assert.equal(rows.length, 13);
    assert.deepEqual(rows[0], { day: "2023-01-01", close: 200 });
  });
});

test("oversize FRED CSV and API bodies are cancelled at their caps, curl fallback still serves", async () => {
  await withEnv({ FRED_API_KEY: "test-key" }, async () => {
    const legs = { csv: { calls: 0, cancelled: false, reads: 0 }, api: { calls: 0, cancelled: false, reads: 0 } };
    const fetchFn = async (url) => {
      const leg = url.includes("fredgraph.csv") ? legs.csv : legs.api;
      const cap = url.includes("fredgraph.csv") ? SOURCE_BODY_CAPS.fredCsv : SOURCE_BODY_CAPS.fredApi;
      leg.calls++;
      return streamResponse(oversizeChunks(cap), {
        onCancel: () => { leg.cancelled = true; },
        onRead: () => { leg.reads++; },
      });
    };
    let curlUrl = null;
    const rows = await fetchFred("TESTBIG1", fetchFn, async (url) => { curlUrl = url; return csvRows(); });
    assert.equal(rows.length, 13, "fallback chain survives oversize on both fetch legs");
    assert.match(curlUrl, /fredgraph\.csv\?id=TESTBIG1$/);
    for (const [name, leg, cap] of [["csv", legs.csv, SOURCE_BODY_CAPS.fredCsv], ["api", legs.api, SOURCE_BODY_CAPS.fredApi]]) {
      assert.equal(leg.calls, 1, `${name}: oversize must not be re-downloaded`);
      assert.equal(leg.cancelled, true, `${name}: stream must be cancelled, not drained`);
      assert.ok(leg.reads <= cap / CHUNK + 1, `${name}: reading stops at the cap, got ${leg.reads} reads`);
    }
  });
});

test("oversize CSV with no API key and failing curl: unreachable error names the cap", async () => {
  await withEnv({ FRED_API_KEY: null }, async () => {
    let cancelled = false;
    const fetchFn = async () => streamResponse(oversizeChunks(SOURCE_BODY_CAPS.fredCsv), {
      onCancel: () => { cancelled = true; },
    });
    const curlFn = async () => { const e = new Error("curl failed"); e.code = 7; throw e; };
    await assert.rejects(
      fetchFred("TESTBIG2", fetchFn, curlFn),
      new RegExp(`FRED TESTBIG2 unreachable \\(fetch: upstream response too large \\(>${SOURCE_BODY_CAPS.fredCsv} bytes\\); curl: exit 7\\)`),
    );
    assert.equal(cancelled, true);
  });
});

test("Pink Sheet happy path: same {day, close} shape, non-positive filtered, unknown sym is []", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/pinksheet-happy.json" }, async () => {
    const payload = JSON.stringify({ series: { NICKEL: [["2024-01-01", 16000], ["2024-02-01", 0], ["2024-03-01", -5], ["2024-04-01", "16500"]] } });
    const fetchFn = async () => streamResponse([enc.encode(payload)]);
    assert.deepEqual(await fetchPinksheetMonthly("NICKEL", fetchFn), [
      { day: "2024-01-01", close: 16000 },
      { day: "2024-04-01", close: 16500 },
    ]);
    assert.deepEqual(await fetchPinksheetMonthly("URANIUM", fetchFn), []);
  });
});

test("oversize Pink Sheet body is cancelled at the cap, never retried", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/pinksheet-big.json" }, async () => {
    let calls = 0, cancelled = false, reads = 0;
    const chunks = oversizeChunks(SOURCE_BODY_CAPS.pinksheet);
    const fetchFn = async () => {
      calls++;
      return streamResponse(chunks, { onCancel: () => { cancelled = true; }, onRead: () => { reads++; } });
    };
    await assert.rejects(
      fetchPinksheetMonthly("NICKEL", fetchFn),
      (e) => e.code === "ERR_RESPONSE_TOO_LARGE"
        && e.bytesRead > SOURCE_BODY_CAPS.pinksheet
        && e.bytesRead <= SOURCE_BODY_CAPS.pinksheet + CHUNK,
    );
    assert.equal(calls, 1, "oversize must not be re-downloaded");
    assert.equal(cancelled, true, "stream must be cancelled, not drained");
    assert.ok(reads <= SOURCE_BODY_CAPS.pinksheet / CHUNK + 1 && reads < chunks.length,
      `reading stops at the cap, got ${reads} of ${chunks.length} chunks`);
  });
});

test("Pink Sheet HTTP error keeps its historical shape and is not retried", async () => {
  await withEnv({ PINKSHEET_URL: "https://example.invalid/pinksheet-503.json" }, async () => {
    let calls = 0;
    const fetchFn = async () => { calls++; return streamResponse([enc.encode("unavailable")], { status: 503 }); };
    await assert.rejects(
      fetchPinksheetMonthly("NICKEL", fetchFn),
      (e) => e.message === "pinksheet HTTP 503" && e.status === 503,
    );
    assert.equal(calls, 1, "retries=0 as before, even on 5xx");
  });
});
