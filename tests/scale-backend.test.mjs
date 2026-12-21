// Scale hardening guards (2026-12-21):
//  1. caller-keyed accounting maps are hard-capped (memory cannot grow
//     without limit under a unique-key / unique-IP spray), and
//  2. the database pool has a finite query timeout and an idle-client
//     error handler (a dropped idle connection must not crash the
//     process, a stuck query must not pin a connection forever).
// Run: node --test tests/scale-backend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { boundedSet, touchEntry } from "../api-limits.js";
import { poolOptions, attachPoolErrorHandler, POOL_MAX, POOL_QUERY_TIMEOUT_MS } from "../pool-config.js";

test("boundedSet caps size under a unique-key spray and evicts oldest first", () => {
  const map = new Map();
  for (let i = 0; i < 100_000; i++) boundedSet(map, `gp_${String(i).padStart(36, "0")}`, { row: null }, 2000);
  assert.equal(map.size, 2000);
  assert.equal(map.has(`gp_${String(0).padStart(36, "0")}`), false); // oldest sprayed keys gone
  assert.equal(map.has(`gp_${String(99_999).padStart(36, "0")}`), true); // newest retained
});

test("boundedSet eviction drops companion state via onEvict (no companion leak)", () => {
  const keys = new Map(), day = new Map(), month = new Map(), bytes = new Map(), minute = new Map();
  const drop = (k) => { day.delete(k); month.delete(k); bytes.delete(k); minute.delete(k); };
  for (let i = 0; i < 5000; i++) {
    const k = `key-${i}`;
    boundedSet(keys, k, { row: { id: i } }, 100, drop);
    day.set(k, 0); month.set(k, 0); bytes.set(k, 0); minute.set(k, []);
  }
  assert.equal(keys.size, 100);
  for (const companion of [day, month, bytes, minute]) {
    assert.ok(companion.size <= 101, `companion map leaked: ${companion.size}`);
    for (const k of companion.keys()) assert.ok(keys.has(k) || k === "key-4999", `orphan companion ${k}`);
  }
});

test("negative: hot key survives eviction pressure after touchEntry; cold key does not", () => {
  const map = new Map();
  boundedSet(map, "hot", 1, 3);
  boundedSet(map, "a", 2, 3);
  boundedSet(map, "b", 3, 3);
  assert.equal(touchEntry(map, "hot"), true);
  assert.equal(touchEntry(map, "missing"), false);
  boundedSet(map, "c", 4, 3); // evicts "a" (now oldest), not "hot"
  assert.deepEqual([...map.keys()], ["b", "hot", "c"]);
  // Re-setting an existing key refreshes it instead of duplicating/evicting.
  boundedSet(map, "b", 30, 3);
  assert.deepEqual([...map.keys()], ["hot", "c", "b"]);
  assert.equal(map.get("b"), 30);
});

test("negative: degenerate caps still bound the map (cap 0 / NaN -> 1)", () => {
  for (const cap of [0, -5, NaN, undefined]) {
    const map = new Map();
    for (let i = 0; i < 50; i++) boundedSet(map, `k${i}`, i, cap);
    assert.equal(map.size, 1);
    assert.equal(map.get("k49"), 49);
  }
});

test("pool options: finite query/connection/idle timeouts, bounded size, connection recycling", () => {
  const o = poolOptions("postgres://example.invalid/db");
  assert.equal(o.max, POOL_MAX);
  assert.ok(o.max >= 1 && o.max <= 20, "pool size stays deliberately small");
  assert.equal(o.query_timeout, POOL_QUERY_TIMEOUT_MS);
  for (const k of ["query_timeout", "connectionTimeoutMillis", "idleTimeoutMillis", "maxUses"])
    assert.ok(Number.isFinite(o[k]) && o[k] > 0, `${k} must be a positive finite bound`);
  assert.equal(o.keepAlive, true);
});

test("idle pool error is handled (recycled + logged by code only), never thrown", () => {
  const pool = new EventEmitter();
  const logged = [];
  attachPoolErrorHandler(pool, (...args) => logged.push(args));
  // Without a listener this emit throws (unhandled 'error') and would
  // terminate the process; with the handler it must be a no-op recycle.
  assert.doesNotThrow(() => pool.emit("error", Object.assign(new Error("socket dropped"), { code: "ECONNRESET" })));
  assert.doesNotThrow(() => pool.emit("error", new Error("no code")));
  assert.deepEqual(logged, [["db pool idle client error", "ECONNRESET"], ["db pool idle client error", ""]]);
});

test("negative: an unhandled pool 'error' really does throw (the defect being fixed)", () => {
  const bare = new EventEmitter();
  assert.throws(() => bare.emit("error", new Error("idle client dropped")));
});

test("wiring guard: clients.js and pg-sql-tag.js actually use the bounds", () => {
  const clients = readFileSync(new URL("../clients.js", import.meta.url), "utf8");
  assert.match(clients, /boundedSet\(keyCache, key, c, MAX_CACHED_KEYS, dropKeyState\)/);
  assert.match(clients, /boundedSet\(negCache, key, c, MAX_NEGATIVE_KEYS\)/);
  assert.match(clients, /boundedSet\(ipMinute, ip, im, MAX_IP_WINDOWS\)/);
  assert.doesNotMatch(clients, /keyCache\.set\(key, c\)/, "unbounded keyCache.set must not return");
  const tag = readFileSync(new URL("../pg-sql-tag.js", import.meta.url), "utf8");
  assert.match(tag, /attachPoolErrorHandler\(new pg\.Pool\(poolOptions\(connectionString\)\)\)/);
});
