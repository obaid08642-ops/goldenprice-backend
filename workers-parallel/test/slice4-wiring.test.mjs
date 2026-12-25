// Slice 4: DO wiring, shadow placeholders filled, real table names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { Coordinator } from "../src/do/coordinator.mjs";
import { createDoLimiter } from "../src/v1-gateway.js";
import { BATCH_SQL, SCHEMA_SQL } from "../src/write-sql.js";
import { RETENTION_POLICY, buildRollupSql, rollupPlan } from "../src/retention/retention.mjs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

class MockStorage {
  constructor() { this.map = new Map(); this.alarmAt = null; }
  async get(k) { const v = this.map.get(k); return v === undefined ? undefined : structuredClone(v); }
  async put(k, v) { this.map.set(k, structuredClone(v)); }
  async delete(k) { return this.map.delete(k); }
  async list() { return new Map([...this.map].map(([k, v]) => [k, structuredClone(v)])); }
  async getAlarm() { return this.alarmAt; }
  async setAlarm(at) { this.alarmAt = at; }
}
const make = (startMs = Date.UTC(2026, 11, 26, 12)) => {
  const clock = { now: startMs };
  return { c: new Coordinator({ storage: new MockStorage() }, { now: () => clock.now }), clock };
};

test("wrangler: DO bound + sqlite migration, no production route in any form", () => {
  const toml = read("wrangler.toml");
  assert.match(toml, /\[\[durable_objects\.bindings\]\]\s*\nname = "COORDINATOR"\s*\nclass_name = "Coordinator"/);
  assert.match(toml, /\[\[migrations\]\]\s*\ntag = "v1"\s*\nnew_sqlite_classes = \["Coordinator"\]/);
  assert.match(toml, /^preview_urls = false$/m);
  const active = toml.split("\n").filter((l) => !l.trimStart().startsWith("#")).join("\n");
  assert.doesNotMatch(active, /^\s*routes\s*=/m);
  assert.doesNotMatch(active, /\[\[routes\]\]/);
  assert.doesNotMatch(active, /custom_domain/);
  assert.match(read("src/worker.js"), /export \{ Coordinator \} from "\.\/do\/coordinator\.mjs"/);
});

test("multi-window: atomic debit, minute/day/month reasons, peek", async () => {
  const { c, clock } = make();
  const limits = { perMin: 2, daily: 3, monthly: 10 };
  assert.equal((await c.checkRateLimitMulti({ key: "k1", limits })).ok, true);
  assert.equal((await c.checkRateLimitMulti({ key: "k1", limits })).usedDay, 2);
  const minute = await c.checkRateLimitMulti({ key: "k1", limits });
  assert.deepEqual([minute.ok, minute.reason, minute.usedDay], [false, "minute", 2]);
  clock.now += 61_000;
  assert.equal((await c.checkRateLimitMulti({ key: "k1", limits })).usedDay, 3);
  clock.now += 61_000;
  const day = await c.checkRateLimitMulti({ key: "k1", limits });
  assert.deepEqual([day.ok, day.reason, day.remainingDay], [false, "day", 0]);
  assert.deepEqual(await c.peekRateLimitMulti({ key: "k1" }), { usedDay: 3, usedMonth: 3 });
  // HTTP surface used by the stub
  const res = await c.fetch(new Request("https://coordinator.internal/rate-limit/multi", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: "k2", limits }),
  }));
  assert.equal(res.status, 200);
});

test("DO limiter adapter: fail-closed without binding, exact with stub", async () => {
  const noBinding = createDoLimiter({});
  const denied = await noBinding.check("k", { perMin: 1, daily: 1, monthly: null }, Date.now());
  assert.deepEqual([denied.ok, denied.reason], [false, "unavailable"]);
  const { c } = make();
  const env = { COORDINATOR: { idFromName: (n) => n, get: () => ({ fetch: (u, i) => c.fetch(new Request(u, i)) }) } };
  const limiter = createDoLimiter(env);
  const now = Date.UTC(2026, 11, 26, 12);
  assert.equal((await limiter.check("k", { perMin: 5, daily: 5, monthly: null }, now)).ok, true);
  assert.equal((await limiter.peek("k", now)).usedDay, 1);
});

test("table names reconciled with real schema (db.js)", () => {
  assert.match(BATCH_SQL, /INSERT INTO ingest_batches \(idempotency_key/);
  assert.match(BATCH_SQL, /INSERT INTO price_ticks \(symbol, price, ts, src\)/);
  assert.doesNotMatch(BATCH_SQL + SCHEMA_SQL, /write_batches|source_slot|price_ticks_1m|price_ohlc_1d/);
  assert.match(SCHEMA_SQL, /CREATE UNIQUE INDEX IF NOT EXISTS price_ticks_symbol_ts_uidx/);
  assert.doesNotMatch(SCHEMA_SQL, /CREATE TABLE IF NOT EXISTS price_ticks \(/);
  assert.deepEqual(RETENTION_POLICY.map((p) => p.table),
    ["price_ticks", "price_ohlc_5m", "price_ohlc_1h", "price_daily"]);
  const daily = rollupPlan(Date.UTC(2026, 11, 26)).find((s) => s.to === "1d");
  const { sql } = buildRollupSql(daily);
  assert.match(sql, /INSERT INTO "price_daily" \("symbol", "day"/);
  assert.match(sql, /ON CONFLICT \("symbol", "day"\)/);
  assert.doesNotMatch(sql.split("\n")[0], /bucket_start|tick_count/);
});

test("shadow runbook placeholders filled; paths are real frontend reads", () => {
  const doc = read("SHADOW-RUN-AR.md");
  assert.doesNotMatch(doc, /<SECRET_NAME>|<render-origin>|<worker-name>|<paths\.txt>/);
  for (const name of ["V1_KEY_PEPPER", "WRITE_TOKEN", "FEED_SLOTS_JSON", "COORDINATOR",
                      "goldenprice-backend.onrender.com", "radarprice-parallel-read",
                      "tools/shadow/paths.txt"]) {
    assert.ok(doc.includes(name), `runbook missing ${name}`);
  }
  const paths = read("tools/shadow/paths.txt").split("\n")
    .filter((l) => l && !l.startsWith("#"));
  assert.ok(paths.includes("/api/overview") && paths.includes("/api/rates"));
  assert.ok(paths.every((p) => p.startsWith("/api/") || p.startsWith("/v1/")));
});
