// Tests for src/do/coordinator.mjs — plain Node, no dependencies.
// Run: node --test test/do-coordinator.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  Coordinator,
  FailClosedError,
  ValidationError,
  getCoordinator,
} from "../src/do/coordinator.mjs";

// In-memory stand-in for Durable Object storage (get/put/delete/list +
// alarms), with failure injection for the fail-closed tests. Values are
// structured-cloned in and out, like real DO storage serialization.
class MockStorage {
  constructor() {
    this.map = new Map();
    this.alarmAt = null;
    this.failNextPut = false;
    this.failNextGet = false;
  }
  async get(key) {
    if (this.failNextGet) {
      this.failNextGet = false;
      throw new Error("injected get failure");
    }
    const value = this.map.get(key);
    return value === undefined ? undefined : structuredClone(value);
  }
  async put(key, value) {
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new Error("injected put failure");
    }
    this.map.set(key, structuredClone(value));
  }
  async delete(key) {
    return this.map.delete(key);
  }
  async list() {
    return new Map([...this.map].map(([k, v]) => [k, structuredClone(v)]));
  }
  async getAlarm() {
    return this.alarmAt;
  }
  async setAlarm(at) {
    this.alarmAt = at;
  }
}

function makeCoordinator(startMs = 1_000_000) {
  const storage = new MockStorage();
  const clock = { now: startMs };
  const coordinator = new Coordinator({ storage }, { now: () => clock.now });
  return { coordinator, storage, clock };
}

const post = (coordinator, path, body) =>
  coordinator.fetch(
    new Request(`https://coordinator${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

// ---------------------------------------------------------------------------
// Rate limit: sliding window
// ---------------------------------------------------------------------------

test("rate limit allows up to the limit, then denies with retryAfterMs", async () => {
  const { coordinator, clock } = makeCoordinator();
  const opts = { key: "ip:1.2.3.4", limit: 2, windowMs: 1000 };

  assert.equal((await coordinator.checkRateLimit(opts)).allowed, true);
  clock.now += 400;
  const second = await coordinator.checkRateLimit(opts);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  clock.now += 100; // t+500: both hits still inside the window
  const denied = await coordinator.checkRateLimit(opts);
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.equal(denied.retryAfterMs, 500); // first hit leaves at t+1000

  clock.now += 501; // t+1001: first hit slid out, exactly one slot free
  assert.equal((await coordinator.checkRateLimit(opts)).allowed, true);
  assert.equal((await coordinator.checkRateLimit(opts)).allowed, false);
});

test("rate limit is per key and honours cost; peek does not consume", async () => {
  const { coordinator } = makeCoordinator();
  assert.equal(
    (await coordinator.checkRateLimit({ key: "a", limit: 5, windowMs: 1000, cost: 5 })).allowed,
    true,
  );
  assert.equal(
    (await coordinator.checkRateLimit({ key: "a", limit: 5, windowMs: 1000 })).allowed,
    false,
  );
  // Different key: unaffected.
  assert.equal(
    (await coordinator.checkRateLimit({ key: "b", limit: 5, windowMs: 1000 })).allowed,
    true,
  );
  // Peek (consume:false) reports without recording.
  const peek = await coordinator.checkRateLimit({
    key: "c",
    limit: 1,
    windowMs: 1000,
    consume: false,
  });
  assert.equal(peek.allowed, true);
  assert.equal(
    (await coordinator.checkRateLimit({ key: "c", limit: 1, windowMs: 1000 })).allowed,
    true,
  );
});

test("rate limit is exact under concurrency: 50 callers, limit 10, 10 allowed", async () => {
  const { coordinator } = makeCoordinator();
  const results = await Promise.all(
    Array.from({ length: 50 }, () =>
      coordinator.checkRateLimit({ key: "hot", limit: 10, windowMs: 60_000 }),
    ),
  );
  assert.equal(results.filter((r) => r.allowed).length, 10);
  assert.equal(results.filter((r) => !r.allowed).length, 40);
});

test("rate limit fails closed on storage failure and does not count the hit", async () => {
  const { coordinator, storage } = makeCoordinator();
  const opts = { key: "k", limit: 1, windowMs: 1000 };
  storage.failNextPut = true;
  await assert.rejects(() => coordinator.checkRateLimit(opts), FailClosedError);
  // The failed hit was not recorded: the single slot is still available.
  assert.equal((await coordinator.checkRateLimit(opts)).allowed, true);
  storage.failNextGet = true;
  await assert.rejects(() => coordinator.checkRateLimit(opts), FailClosedError);
});

test("rate limit fails closed on corrupt stored state instead of resetting", async () => {
  const { coordinator, storage } = makeCoordinator();
  storage.map.set("rl:bad", { v: 1, hits: "not-an-array" });
  await assert.rejects(
    () => coordinator.checkRateLimit({ key: "bad", limit: 10, windowMs: 1000 }),
    FailClosedError,
  );
});

test("rate limit rejects invalid input", async () => {
  const { coordinator } = makeCoordinator();
  await assert.rejects(
    () => coordinator.checkRateLimit({ key: "", limit: 1, windowMs: 1000 }),
    ValidationError,
  );
  await assert.rejects(
    () => coordinator.checkRateLimit({ key: "k", limit: 0, windowMs: 1000 }),
    ValidationError,
  );
  await assert.rejects(
    () => coordinator.checkRateLimit({ key: "k", limit: 1, windowMs: 10 ** 12 }),
    ValidationError,
  );
  await assert.rejects(
    () => coordinator.checkRateLimit({ key: "k", limit: 2, windowMs: 1000, cost: 3 }),
    ValidationError,
  );
});

// ---------------------------------------------------------------------------
// Single-writer lock
// ---------------------------------------------------------------------------

test("lock grants exactly one writer; wrong token cannot release", async () => {
  const { coordinator } = makeCoordinator();
  const first = await coordinator.acquireLock({ holder: "writer-1", ttlMs: 5000 });
  assert.equal(first.granted, true);
  assert.ok(first.token);

  const second = await coordinator.acquireLock({ holder: "writer-2", ttlMs: 5000 });
  assert.equal(second.granted, false);
  assert.equal(second.reason, "held");
  assert.ok(second.retryAfterMs > 0);

  assert.deepEqual(await coordinator.releaseLock({ token: "wrong-token" }), {
    released: false,
    reason: "token_mismatch",
  });
  // Still held after the bogus release attempt.
  assert.equal((await coordinator.acquireLock({ holder: "writer-2" })).granted, false);

  assert.deepEqual(await coordinator.releaseLock({ token: first.token }), { released: true });
  const third = await coordinator.acquireLock({ holder: "writer-2", ttlMs: 5000 });
  assert.equal(third.granted, true);
  // The old holder's token cannot release the new holder's lock.
  assert.equal((await coordinator.releaseLock({ token: first.token })).released, false);
});

test("lock is exact under concurrency: 20 acquirers, 1 granted", async () => {
  const { coordinator } = makeCoordinator();
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      coordinator.acquireLock({ holder: `w-${i}`, ttlMs: 5000 }),
    ),
  );
  assert.equal(results.filter((r) => r.granted).length, 1);
});

test("lock waiters are served FIFO and wake on release", async () => {
  const { coordinator } = makeCoordinator();
  const first = await coordinator.acquireLock({ holder: "a", ttlMs: 60_000 });
  const order = [];
  const waitB = coordinator
    .acquireLock({ holder: "b", ttlMs: 60_000, waitMs: 5000 })
    .then((r) => (order.push("b"), r));
  const waitC = coordinator
    .acquireLock({ holder: "c", ttlMs: 60_000, waitMs: 5000 })
    .then((r) => (order.push("c"), r));

  await new Promise((r) => setTimeout(r, 20)); // let b and c queue up
  await coordinator.releaseLock({ token: first.token });
  const grantedB = await waitB;
  assert.equal(grantedB.granted, true);
  assert.deepEqual(order, ["b"]); // c still waiting behind b

  await coordinator.releaseLock({ token: grantedB.token });
  const grantedC = await waitC;
  assert.equal(grantedC.granted, true);
  assert.deepEqual(order, ["b", "c"]);
});

test("lock wait times out without granting", async () => {
  const { coordinator } = makeCoordinator();
  await coordinator.acquireLock({ holder: "a", ttlMs: 60_000 });
  const started = Date.now();
  const result = await coordinator.acquireLock({ holder: "b", ttlMs: 1000, waitMs: 40 });
  assert.equal(result.granted, false);
  assert.equal(result.reason, "held");
  assert.ok(Date.now() - started >= 35);
});

test("expired lease can be taken over; expired holder cannot renew or release the new lock", async () => {
  const { coordinator, clock } = makeCoordinator();
  const first = await coordinator.acquireLock({ holder: "a", ttlMs: 1000 });
  clock.now += 1001; // lease lapsed (holder presumed crashed)

  assert.deepEqual(await coordinator.renewLock({ token: first.token, ttlMs: 1000 }), {
    renewed: false,
    reason: "expired",
  });
  const second = await coordinator.acquireLock({ holder: "b", ttlMs: 1000 });
  assert.equal(second.granted, true);
  assert.equal((await coordinator.releaseLock({ token: first.token })).released, false);
  assert.equal((await coordinator.acquireLock({ holder: "c" })).granted, false);
});

test("lock renew extends the lease; same holder may re-acquire with its token", async () => {
  const { coordinator, clock } = makeCoordinator();
  const first = await coordinator.acquireLock({ holder: "a", ttlMs: 1000 });
  clock.now += 900;
  const renewed = await coordinator.renewLock({ token: first.token, ttlMs: 1000 });
  assert.equal(renewed.renewed, true);
  clock.now += 900; // past the original expiry, inside the renewed lease
  assert.equal((await coordinator.acquireLock({ holder: "b" })).granted, false);

  const again = await coordinator.acquireLock({
    holder: "a",
    ttlMs: 1000,
    token: first.token,
  });
  assert.equal(again.granted, true);
  assert.equal(again.token, first.token);
});

test("lock fails closed on storage failure", async () => {
  const { coordinator, storage } = makeCoordinator();
  storage.failNextPut = true;
  await assert.rejects(() => coordinator.acquireLock({ holder: "a" }), FailClosedError);
  // Nothing was granted or left behind.
  assert.equal((await coordinator.acquireLock({ holder: "b" })).granted, true);
});

// ---------------------------------------------------------------------------
// Idempotency keys
// ---------------------------------------------------------------------------

test("idempotency: one claim wins, duplicates see pending, then replay the result", async () => {
  const { coordinator } = makeCoordinator();
  const claim = await coordinator.claimIdempotency({ key: "op-1", fingerprint: "fp-1" });
  assert.equal(claim.claimed, true);
  assert.ok(claim.token);

  const duplicate = await coordinator.claimIdempotency({ key: "op-1", fingerprint: "fp-1" });
  assert.equal(duplicate.claimed, false);
  assert.equal(duplicate.status, "pending");

  assert.equal(
    (await coordinator.completeIdempotency({ key: "op-1", token: "wrong", result: {} }))
      .completed,
    false,
  );
  const done = await coordinator.completeIdempotency({
    key: "op-1",
    token: claim.token,
    result: { id: 42 },
  });
  assert.equal(done.completed, true);

  const replay = await coordinator.claimIdempotency({ key: "op-1", fingerprint: "fp-1" });
  assert.equal(replay.claimed, false);
  assert.equal(replay.replay, true);
  assert.deepEqual(replay.result, { id: 42 });
});

test("idempotency: fingerprint mismatch is a conflict, never a replay", async () => {
  const { coordinator } = makeCoordinator();
  const claim = await coordinator.claimIdempotency({ key: "op-2", fingerprint: "fp-a" });
  await coordinator.completeIdempotency({ key: "op-2", token: claim.token, result: { ok: 1 } });
  const conflict = await coordinator.claimIdempotency({ key: "op-2", fingerprint: "fp-b" });
  assert.equal(conflict.claimed, false);
  assert.equal(conflict.status, "conflict");
  assert.equal(conflict.result, undefined);
});

test("idempotency: fail releases a pending claim for a genuine retry", async () => {
  const { coordinator } = makeCoordinator();
  const claim = await coordinator.claimIdempotency({ key: "op-3" });
  assert.equal(
    (await coordinator.failIdempotency({ key: "op-3", token: "wrong" })).released,
    false,
  );
  assert.equal(
    (await coordinator.failIdempotency({ key: "op-3", token: claim.token })).released,
    true,
  );
  const retry = await coordinator.claimIdempotency({ key: "op-3" });
  assert.equal(retry.claimed, true);
  assert.notEqual(retry.token, claim.token);
});

test("idempotency: expired claim can be reclaimed; late complete is rejected", async () => {
  const { coordinator, clock } = makeCoordinator();
  const claim = await coordinator.claimIdempotency({ key: "op-4", ttlMs: 1000 });
  clock.now += 1001; // winner presumed crashed
  assert.deepEqual(
    await coordinator.completeIdempotency({ key: "op-4", token: claim.token, result: {} }),
    { completed: false, reason: "expired" },
  );
  const reclaim = await coordinator.claimIdempotency({ key: "op-4", ttlMs: 1000 });
  assert.equal(reclaim.claimed, true);
  assert.notEqual(reclaim.token, claim.token);
});

test("idempotency is exact under concurrency: 20 claims, 1 winner", async () => {
  const { coordinator } = makeCoordinator();
  const results = await Promise.all(
    Array.from({ length: 20 }, () => coordinator.claimIdempotency({ key: "op-5" })),
  );
  assert.equal(results.filter((r) => r.claimed).length, 1);
  // The winner's own status is also "pending" until it completes.
  assert.equal(results.filter((r) => !r.claimed && r.status === "pending").length, 19);
});

test("idempotency fails closed on storage failure", async () => {
  const { coordinator, storage } = makeCoordinator();
  storage.failNextPut = true;
  await assert.rejects(() => coordinator.claimIdempotency({ key: "op-6" }), FailClosedError);
  assert.equal((await coordinator.claimIdempotency({ key: "op-6" })).claimed, true);
});

// ---------------------------------------------------------------------------
// HTTP interface + binding helper + alarm
// ---------------------------------------------------------------------------

test("fetch interface: status codes for allow/deny, lock, idempotency replay", async () => {
  const { coordinator } = makeCoordinator();

  let res = await post(coordinator, "/rate-limit", { key: "k", limit: 1, windowMs: 1000 });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).allowed, true);
  res = await post(coordinator, "/rate-limit", { key: "k", limit: 1, windowMs: 1000 });
  assert.equal(res.status, 429);
  assert.equal((await res.json()).allowed, false);

  res = await post(coordinator, "/lock/acquire", { holder: "a", ttlMs: 5000 });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  res = await post(coordinator, "/lock/acquire", { holder: "b", ttlMs: 5000 });
  assert.equal(res.status, 409);
  res = await post(coordinator, "/lock/release", { token });
  assert.equal(res.status, 200);

  res = await post(coordinator, "/idempotency/claim", { key: "op" });
  assert.equal(res.status, 200);
  const claim = await res.json();
  res = await post(coordinator, "/idempotency/claim", { key: "op" });
  assert.equal(res.status, 409); // pending duplicate must not execute
  res = await post(coordinator, "/idempotency/complete", {
    key: "op",
    token: claim.token,
    result: { done: true },
  });
  assert.equal(res.status, 200);
  res = await post(coordinator, "/idempotency/claim", { key: "op" });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).result, { done: true });
});

test("fetch interface: invalid JSON 400, unknown route 404, storage failure 503 fail_closed", async () => {
  const { coordinator, storage } = makeCoordinator();

  let res = await post(coordinator, "/rate-limit", "{not json");
  assert.equal(res.status, 400);
  res = await post(coordinator, "/nope", {});
  assert.equal(res.status, 404);
  res = await coordinator.fetch(new Request("https://coordinator/health"));
  assert.equal(res.status, 200);

  storage.failNextGet = true;
  res = await post(coordinator, "/rate-limit", { key: "k", limit: 1, windowMs: 1000 });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "fail_closed");
});

test("getCoordinator fails closed without the binding and resolves the global stub with it", () => {
  assert.throws(() => getCoordinator({}), FailClosedError);
  assert.throws(() => getCoordinator(undefined), FailClosedError);
  const seen = [];
  const env = {
    COORDINATOR: {
      idFromName: (name) => (seen.push(name), `id:${name}`),
      get: (id) => ({ stubFor: id }),
    },
  };
  assert.deepEqual(getCoordinator(env), { stubFor: "id:global" });
  assert.deepEqual(seen, ["global"]);
});

test("alarm removes expired idempotency records and an expired lease, keeps live ones", async () => {
  const { coordinator, storage, clock } = makeCoordinator();
  await coordinator.claimIdempotency({ key: "short", ttlMs: 1000 });
  await coordinator.claimIdempotency({ key: "long", ttlMs: 60_000 });
  await coordinator.acquireLock({ holder: "a", ttlMs: 1000 });

  clock.now += 1001;
  await coordinator.alarm();

  assert.equal(storage.map.has("idem:short"), false);
  assert.equal(storage.map.has("idem:long"), true);
  assert.equal(storage.map.has("lock:writer"), false);
  // And the writer slot is usable again.
  assert.equal((await coordinator.acquireLock({ holder: "b" })).granted, true);
});
