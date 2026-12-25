// Radar Price workers-parallel — Durable Object coordinator.
//
// One globally-addressed instance (idFromName("global")) provides three
// coordination primitives that a stateless Worker cannot provide exactly:
//
//   1. Exact global rate limiting per key, sliding-window (sliding log).
//   2. A single-writer lock (lease) with FIFO waiting and a wait timeout.
//   3. Idempotency keys: claim once, replay the stored result afterwards.
//
// Why a Durable Object: every request for the same DO id is routed to the
// same single-threaded instance worldwide, so a counter/lock stored here is
// the global counter/lock — not a per-colo approximation. All mutations are
// additionally serialized through an in-process promise chain, because
// `await` points would otherwise let concurrent calls interleave between a
// storage read and its write.
//
// FAIL-CLOSED everywhere: invalid input, corrupt stored state, or any
// storage error denies the operation (rate limit -> not allowed, lock ->
// not granted, idempotency -> not claimed) instead of guessing. A counter
// is never silently reset and a lock is never granted on an error path.
//
// This module is inert on its own: nothing imports it yet, no route is
// wired to it, and it changes no production behaviour. To use it later a
// wrangler config would need something like:
//
//   [[durable_objects.bindings]]
//   name = "COORDINATOR"
//   class_name = "Coordinator"
//
//   [[migrations]]
//   tag = "v1"
//   new_sqlite_classes = ["Coordinator"]
//
// and callers would go through getCoordinator(env) below, which throws
// (fail-closed) when the binding is absent instead of degrading silently.
//
// HTTP interface (all JSON; only reachable via the DO stub, never public):
//   POST /rate-limit          {key, limit, windowMs, cost?, consume?}
//                             -> 200 {allowed:true,...} | 429 {allowed:false,retryAfterMs}
//   POST /lock/acquire        {holder, ttlMs?, waitMs?, token?}
//                             -> 200 {granted:true,token,expiresAt} | 409 {granted:false,...}
//   POST /lock/renew          {token, ttlMs?}      -> 200 | 409
//   POST /lock/release        {token}              -> 200 | 409
//   POST /idempotency/claim   {key, fingerprint?, ttlMs?}
//                             -> 200 {claimed:true,token} | 200 {claimed:false,replay:true,result}
//                                | 409 {claimed:false,status:"pending"|"conflict"}
//   POST /idempotency/complete{key, token, result?}-> 200 | 409
//   POST /idempotency/fail    {key, token}         -> 200 | 409
//   GET  /health              -> 200 {ok:true} | 503 (storage unreachable)
//   Validation errors -> 400. Storage/internal errors -> 503 fail_closed.
//
// The same operations are exposed as methods (checkRateLimit, acquireLock,
// renewLock, releaseLock, claimIdempotency, completeIdempotency,
// failIdempotency) so the class is unit-testable in plain Node with a mock
// storage object — no Workers runtime and no dependencies required.

const MAX_KEY_LENGTH = 256;
const MAX_LIMIT = 100_000; // sliding log stores one entry per hit; cap it
const MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_LOCK_TTL_MS = 15 * 60 * 1000; // renew for longer writes
const MAX_LOCK_WAIT_MS = 30_000;
const MAX_IDEM_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_IDEM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RESULT_BYTES = 64 * 1024;
const MAX_BODY_BYTES = 128 * 1024;

const RL_PREFIX = "rl:";
const LOCK_KEY = "lock:writer";
const IDEM_PREFIX = "idem:";

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
    this.status = 400;
  }
}

export class FailClosedError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = "FailClosedError";
    this.status = 503;
    if (cause !== undefined) this.cause = cause;
  }
}

// Resolve the single global coordinator stub, or throw. Callers must treat
// a throw as "coordination unavailable" and deny the guarded operation.
export function getCoordinator(env, name = "global") {
  const ns = env?.COORDINATOR;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") {
    throw new FailClosedError("COORDINATOR durable object binding is not configured");
  }
  return ns.get(ns.idFromName(name));
}

function validateKey(key, field = "key") {
  if (typeof key !== "string" || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new ValidationError(`${field} must be a string of 1..${MAX_KEY_LENGTH} characters`);
  }
  // No control characters: keys end up in storage keys and logs.
  if (/[\u0000-\u001f\u007f]/.test(key)) {
    throw new ValidationError(`${field} must not contain control characters`);
  }
  return key;
}

function validateInt(value, field, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(`${field} must be an integer in ${min}..${max}`);
  }
  return value;
}

function validateOptionalInt(value, field, min, max, fallback) {
  return value === undefined ? fallback : validateInt(value, field, min, max);
}

function storageKey(prefix, key) {
  // encodeURIComponent keeps user keys from colliding with our prefixes or
  // with each other (e.g. "a:b" vs a literal prefix trick).
  return prefix + encodeURIComponent(key);
}

export class Coordinator {
  // state: DurableObjectState (state.storage). env: Worker env.
  // env.now may be a function in tests to inject a fake clock; in
  // production env values are strings, so this falls back to Date.now.
  constructor(state, env = {}) {
    if (!state?.storage) {
      throw new FailClosedError("Coordinator requires Durable Object storage");
    }
    this.state = state;
    this.storage = state.storage;
    this.env = env;
    this._now = typeof env.now === "function" ? env.now : () => Date.now();
    this._chain = Promise.resolve(); // mutation serializer
    this._waiters = []; // FIFO lock wait queue (in-memory; see acquireLock)
  }

  // Serialize every read-modify-write. The DO is single-threaded, but an
  // awaited storage call yields, so without this two concurrent calls could
  // both read the same counter/lock state and both "win".
  _withMutex(fn) {
    const run = this._chain.then(() => fn());
    this._chain = run.then(
      () => {},
      () => {},
    );
    return run;
  }

  async _get(key) {
    try {
      return await this.storage.get(key);
    } catch (err) {
      throw new FailClosedError("coordinator storage read failed", err);
    }
  }

  async _put(key, value) {
    try {
      await this.storage.put(key, value);
    } catch (err) {
      throw new FailClosedError("coordinator storage write failed", err);
    }
  }

  async _delete(key) {
    try {
      await this.storage.delete(key);
    } catch (err) {
      throw new FailClosedError("coordinator storage delete failed", err);
    }
  }

  // Best-effort cleanup scheduling. Correctness never depends on the alarm
  // (expiry is re-checked on every access), so a scheduling failure must
  // not fail an otherwise-committed operation.
  async _scheduleAlarm(atMs) {
    try {
      if (typeof this.storage.setAlarm !== "function") return;
      const existing =
        typeof this.storage.getAlarm === "function" ? await this.storage.getAlarm() : null;
      if (existing === null || existing === undefined || atMs < existing) {
        await this.storage.setAlarm(atMs);
      }
    } catch {
      /* cleanup only; expiry is enforced on access */
    }
  }

  // ---------------------------------------------------------------------
  // 1. Exact global rate limit, sliding window (sliding log)
  // ---------------------------------------------------------------------
  // Stores [timestamp, cost] per admitted hit. Exact (no fixed-window
  // boundary burst, no bucket approximation) at the cost of one stored
  // entry per hit inside the window — hence MAX_LIMIT. The hit is
  // persisted BEFORE the caller is told it is allowed; if the write fails
  // the request is denied (fail-closed) and nothing was counted.
  async checkRateLimit({ key, limit, windowMs, cost = 1, consume = true } = {}) {
    validateKey(key);
    validateInt(limit, "limit", 1, MAX_LIMIT);
    validateInt(windowMs, "windowMs", 10, MAX_WINDOW_MS);
    validateInt(cost, "cost", 1, MAX_LIMIT);
    if (cost > limit) throw new ValidationError("cost must not exceed limit");
    if (typeof consume !== "boolean") throw new ValidationError("consume must be a boolean");

    return this._withMutex(async () => {
      const now = this._now();
      const sKey = storageKey(RL_PREFIX, key);
      const stored = await this._get(sKey);
      let hits = [];
      if (stored !== undefined) {
        if (!stored || stored.v !== 1 || !Array.isArray(stored.hits)) {
          // Corrupt state: deny rather than reset the counter to zero.
          throw new FailClosedError("rate-limit state is corrupt");
        }
        hits = stored.hits.filter(
          (h) => Array.isArray(h) && Number.isFinite(h[0]) && Number.isFinite(h[1]),
        );
        if (hits.length !== stored.hits.length) {
          throw new FailClosedError("rate-limit state is corrupt");
        }
      }
      const cutoff = now - windowMs;
      hits = hits.filter(([ts]) => ts > cutoff);
      const used = hits.reduce((sum, [, c]) => sum + c, 0);

      if (used + cost > limit) {
        // Persist the pruned log so expired entries do not accumulate.
        if (stored !== undefined && hits.length !== stored.hits.length) {
          if (hits.length === 0) await this._delete(sKey);
          else await this._put(sKey, { v: 1, hits });
        }
        const oldest = hits.length ? Math.min(...hits.map(([ts]) => ts)) : now;
        return {
          allowed: false,
          limit,
          remaining: Math.max(0, limit - used),
          retryAfterMs: Math.max(1, oldest + windowMs - now),
          resetAt: oldest + windowMs,
        };
      }

      if (consume) {
        hits.push([now, cost]);
        await this._put(sKey, { v: 1, hits }); // throws -> denied, uncounted
        await this._scheduleAlarm(now + windowMs);
      }
      return {
        allowed: true,
        limit,
        remaining: limit - used - (consume ? cost : 0),
        retryAfterMs: 0,
        resetAt: (hits.length ? Math.min(...hits.map(([ts]) => ts)) : now) + windowMs,
      };
    });
  }

  // Atomic multi-window limit mirroring the /v1 gateway semantics
  // (minute sliding log + UTC day + UTC month counters) in ONE mutex
  // critical section and ONE storage write: either every window debits
  // or none does — three separate checkRateLimit calls could debit
  // partially. Return shape matches v1-gateway createLimiter().check.
  async checkRateLimitMulti({ key, limits, nowMs } = {}) {
    validateKey(key);
    if (!limits || typeof limits !== "object" || Array.isArray(limits)) {
      throw new ValidationError("limits must be an object");
    }
    for (const name of ["perMin", "daily", "monthly"]) {
      const v = limits[name];
      if (v !== null && v !== undefined) validateInt(v, `limits.${name}`, 1, MAX_LIMIT * 1000);
    }
    if (nowMs !== undefined && (!Number.isFinite(nowMs) || nowMs < 0)) {
      throw new ValidationError("nowMs must be a finite non-negative number");
    }
    return this._withMutex(async () => {
      const now = nowMs ?? this._now();
      const d = new Date(now).toISOString().slice(0, 10);
      const ym = d.slice(0, 7);
      const sKey = storageKey(RL_PREFIX, `multi:${key}`);
      const stored = await this._get(sKey);
      let s = { minute: [], day: { date: d, n: 0 }, month: { ym, n: 0 } };
      if (stored !== undefined) {
        if (!stored || stored.v !== 1 || !Array.isArray(stored.minute)
            || !stored.day || !stored.month
            || !Number.isFinite(stored.day.n) || !Number.isFinite(stored.month.n)) {
          throw new FailClosedError("rate-limit state is corrupt");
        }
        s = { minute: stored.minute, day: stored.day, month: stored.month };
      }
      if (s.day.date !== d) s.day = { date: d, n: 0 };
      if (s.month.ym !== ym) s.month = { ym, n: 0 };
      s.minute = s.minute.filter((t) => Number.isFinite(t) && now - t < 60000);
      const retryAfterSec = s.minute.length
        ? Math.max(1, Math.ceil((s.minute[0] + 60000 - now) / 1000)) : 60;
      const remainingDay = limits.daily ? limits.daily - s.day.n : null;
      if (limits.perMin && s.minute.length + 1 > limits.perMin)
        return { ok: false, reason: "minute", retryAfterSec, usedDay: s.day.n, remainingDay };
      if (limits.daily && s.day.n + 1 > limits.daily)
        return { ok: false, reason: "day", retryAfterSec: 3600, usedDay: s.day.n, remainingDay: 0 };
      if (limits.monthly && s.month.n + 1 > limits.monthly)
        return { ok: false, reason: "month", retryAfterSec: 3600, usedDay: s.day.n, remainingDay };
      s.minute.push(now); s.day.n += 1; s.month.n += 1;
      await this._put(sKey, { v: 1, ...s }); // throws -> denied, uncounted
      await this._scheduleAlarm(now + 60000);
      return {
        ok: true, usedDay: s.day.n, usedMonth: s.month.n,
        remainingDay: limits.daily ? limits.daily - s.day.n : null,
      };
    });
  }

  async peekRateLimitMulti({ key, nowMs } = {}) {
    validateKey(key);
    const now = nowMs ?? this._now();
    const d = new Date(now).toISOString().slice(0, 10);
    const stored = await this._get(storageKey(RL_PREFIX, `multi:${key}`));
    if (!stored || stored.v !== 1 || !stored.day || stored.day.date !== d) {
      return { usedDay: 0, usedMonth: 0 };
    }
    return {
      usedDay: stored.day.n,
      usedMonth: stored.month && stored.month.ym === d.slice(0, 7) ? stored.month.n : 0,
    };
  }

  // ---------------------------------------------------------------------
  // 2. Single-writer lock (lease) with FIFO waiting
  // ---------------------------------------------------------------------
  // Exactly one holder at a time, globally. The lease expires after ttlMs
  // (a crashed holder cannot deadlock the writer forever); long writes
  // renew. Release/renew require the exact token, so a stale holder whose
  // lease expired and was taken over cannot release the new holder's lock.
  // Waiting is FIFO: a newcomer never jumps ahead of queued waiters, even
  // if the lock is momentarily free. Waiters live in memory only — if the
  // DO restarts, their fetch fails and the caller retries; the persisted
  // lease itself survives and still excludes everyone until it expires.
  async acquireLock({ holder, ttlMs = 30_000, waitMs = 0, token } = {}) {
    validateKey(holder, "holder");
    validateInt(ttlMs, "ttlMs", 50, MAX_LOCK_TTL_MS);
    validateInt(waitMs, "waitMs", 0, MAX_LOCK_WAIT_MS);
    if (token !== undefined) validateKey(token, "token");

    const ticket = { resolve: null };
    let enqueued = false;
    // Wait duration is measured in real time even when a fake clock is
    // injected for lease expiry (tests); in production both are Date.now.
    const waitDeadline = Date.now() + waitMs;
    try {
      for (;;) {
        const attempt = await this._withMutex(() =>
          this._tryAcquire({ holder, ttlMs, token, ticket, enqueued }),
        );
        if (attempt.granted) return attempt;
        const remainingWait = waitDeadline - Date.now();
        if (remainingWait <= 0) {
          return { granted: false, reason: attempt.reason, retryAfterMs: attempt.retryAfterMs };
        }
        if (!enqueued) {
          this._waiters.push(ticket);
          enqueued = true;
          continue; // re-check now that we hold a queue position
        }
        // Sleep until woken by release/renew-failure or until the current
        // lease would expire / our wait budget runs out, whichever first.
        const slice = Math.max(1, Math.min(remainingWait, attempt.retryAfterMs || remainingWait));
        let timer;
        await Promise.race([
          new Promise((resolve) => {
            ticket.resolve = resolve;
          }),
          new Promise((resolve) => {
            timer = setTimeout(resolve, slice);
          }),
        ]);
        clearTimeout(timer);
        ticket.resolve = null;
      }
    } finally {
      const idx = this._waiters.indexOf(ticket);
      if (idx !== -1) this._waiters.splice(idx, 1);
      this._wakeHead();
    }
  }

  // Runs inside the mutex. Grants only if the lock is free/expired (or the
  // caller already holds it with the matching token) AND no waiter is
  // queued ahead of this ticket.
  async _tryAcquire({ holder, ttlMs, token, ticket, enqueued }) {
    const now = this._now();
    const current = await this._readLock();
    const held = current !== null && current.expiresAt > now;

    if (held && token !== undefined && current.token === token && current.holder === holder) {
      // Same holder re-acquiring with its token: extend the lease.
      const renewed = { ...current, expiresAt: now + ttlMs };
      await this._put(LOCK_KEY, renewed);
      await this._scheduleAlarm(renewed.expiresAt);
      return { granted: true, token: current.token, holder, expiresAt: renewed.expiresAt, renewed: true };
    }

    const queuedAhead = this._waiters.length > 0 && this._waiters[0] !== ticket;
    if (held || queuedAhead) {
      return {
        granted: false,
        reason: held ? "held" : "queued",
        retryAfterMs: held ? Math.max(1, current.expiresAt - now) : 50,
      };
    }

    const record = {
      v: 1,
      holder,
      token: crypto.randomUUID(),
      acquiredAt: now,
      expiresAt: now + ttlMs,
    };
    await this._put(LOCK_KEY, record); // throws -> not granted (fail-closed)
    if (enqueued && this._waiters[0] === ticket) this._waiters.shift();
    await this._scheduleAlarm(record.expiresAt);
    return { granted: true, token: record.token, holder, expiresAt: record.expiresAt };
  }

  async _readLock() {
    const stored = await this._get(LOCK_KEY);
    if (stored === undefined) return null;
    if (
      !stored ||
      stored.v !== 1 ||
      typeof stored.holder !== "string" ||
      typeof stored.token !== "string" ||
      !Number.isFinite(stored.expiresAt)
    ) {
      throw new FailClosedError("writer-lock state is corrupt");
    }
    return stored;
  }

  _wakeHead() {
    const head = this._waiters[0];
    if (head?.resolve) head.resolve();
  }

  async renewLock({ token, ttlMs = 30_000 } = {}) {
    validateKey(token, "token");
    validateInt(ttlMs, "ttlMs", 50, MAX_LOCK_TTL_MS);
    return this._withMutex(async () => {
      const now = this._now();
      const current = await this._readLock();
      if (current === null) return { renewed: false, reason: "not_held" };
      if (current.token !== token) return { renewed: false, reason: "token_mismatch" };
      if (current.expiresAt <= now) {
        // An expired lease cannot be resurrected: someone else may already
        // be queued for it. The holder must re-acquire (and re-check any
        // state it read under the old lease).
        return { renewed: false, reason: "expired" };
      }
      const renewed = { ...current, expiresAt: now + ttlMs };
      await this._put(LOCK_KEY, renewed);
      await this._scheduleAlarm(renewed.expiresAt);
      return { renewed: true, expiresAt: renewed.expiresAt };
    });
  }

  async releaseLock({ token } = {}) {
    validateKey(token, "token");
    return this._withMutex(async () => {
      const current = await this._readLock();
      if (current === null) return { released: false, reason: "not_held" };
      if (current.token !== token) return { released: false, reason: "token_mismatch" };
      await this._delete(LOCK_KEY);
      this._wakeHead();
      return { released: true };
    });
  }

  // ---------------------------------------------------------------------
  // 3. Idempotency keys
  // ---------------------------------------------------------------------
  // claim -> exactly one caller wins and executes; concurrent duplicates
  // see status "pending" and must not execute; after complete, duplicates
  // replay the stored result. A fingerprint (e.g. hash of the request
  // payload) guards against reusing a key for a different operation: a
  // mismatch is a conflict, never a replay. The claim is a lease: if the
  // winner crashes, the key becomes claimable again after ttlMs, and a
  // late complete from the crashed/expired claim is rejected — so ttlMs
  // must comfortably exceed the operation's duration. fail() releases a
  // pending claim immediately so a genuine retry is not blocked.
  async claimIdempotency({ key, fingerprint, ttlMs = DEFAULT_IDEM_TTL_MS } = {}) {
    validateKey(key);
    if (fingerprint !== undefined) validateKey(fingerprint, "fingerprint");
    validateInt(ttlMs, "ttlMs", 100, MAX_IDEM_TTL_MS);

    return this._withMutex(async () => {
      const now = this._now();
      const sKey = storageKey(IDEM_PREFIX, key);
      const existing = await this._readIdempotency(sKey);
      if (existing !== null && existing.expiresAt > now) {
        if (
          fingerprint !== undefined &&
          existing.fingerprint !== undefined &&
          existing.fingerprint !== fingerprint
        ) {
          return { claimed: false, status: "conflict" };
        }
        if (existing.status === "completed") {
          return { claimed: false, status: "completed", replay: true, result: existing.result ?? null };
        }
        return {
          claimed: false,
          status: "pending",
          retryAfterMs: Math.max(1, existing.expiresAt - now),
        };
      }
      const record = {
        v: 1,
        status: "pending",
        token: crypto.randomUUID(),
        fingerprint,
        createdAt: now,
        expiresAt: now + ttlMs,
      };
      await this._put(sKey, record); // throws -> not claimed (fail-closed)
      await this._scheduleAlarm(record.expiresAt);
      return { claimed: true, status: "pending", token: record.token, expiresAt: record.expiresAt };
    });
  }

  async completeIdempotency({ key, token, result = null, ttlMs = DEFAULT_IDEM_TTL_MS } = {}) {
    validateKey(key);
    validateKey(token, "token");
    validateInt(ttlMs, "ttlMs", 100, MAX_IDEM_TTL_MS);
    let resultJson;
    try {
      resultJson = JSON.stringify(result ?? null);
    } catch {
      throw new ValidationError("result must be JSON-serializable");
    }
    if (resultJson.length > MAX_RESULT_BYTES) {
      throw new ValidationError(`result exceeds ${MAX_RESULT_BYTES} bytes`);
    }

    return this._withMutex(async () => {
      const now = this._now();
      const sKey = storageKey(IDEM_PREFIX, key);
      const existing = await this._readIdempotency(sKey);
      if (existing === null) return { completed: false, reason: "not_claimed" };
      if (existing.token !== token) return { completed: false, reason: "token_mismatch" };
      if (existing.status === "completed") {
        return { completed: true, alreadyCompleted: true, result: existing.result ?? null };
      }
      if (existing.expiresAt <= now) return { completed: false, reason: "expired" };
      const record = {
        ...existing,
        status: "completed",
        result: JSON.parse(resultJson),
        completedAt: now,
        // Replay window restarts at completion.
        expiresAt: now + ttlMs,
      };
      await this._put(sKey, record);
      await this._scheduleAlarm(record.expiresAt);
      return { completed: true, expiresAt: record.expiresAt };
    });
  }

  async failIdempotency({ key, token } = {}) {
    validateKey(key);
    validateKey(token, "token");
    return this._withMutex(async () => {
      const sKey = storageKey(IDEM_PREFIX, key);
      const existing = await this._readIdempotency(sKey);
      if (existing === null) return { released: false, reason: "not_claimed" };
      if (existing.token !== token) return { released: false, reason: "token_mismatch" };
      if (existing.status === "completed") return { released: false, reason: "already_completed" };
      await this._delete(sKey);
      return { released: true };
    });
  }

  async _readIdempotency(sKey) {
    const stored = await this._get(sKey);
    if (stored === undefined) return null;
    if (
      !stored ||
      stored.v !== 1 ||
      (stored.status !== "pending" && stored.status !== "completed") ||
      typeof stored.token !== "string" ||
      !Number.isFinite(stored.expiresAt)
    ) {
      throw new FailClosedError("idempotency state is corrupt");
    }
    return stored;
  }

  // ---------------------------------------------------------------------
  // Cleanup alarm: drop expired rate-limit logs, idempotency records and
  // an expired writer lease; wake a queued writer if the lease lapsed.
  // ---------------------------------------------------------------------
  async alarm() {
    await this._withMutex(async () => {
      const now = this._now();
      let nextExpiry = null;
      const note = (at) => {
        if (at > now && (nextExpiry === null || at < nextExpiry)) nextExpiry = at;
      };

      const lock = await this._readLock().catch(() => null);
      if (lock !== null) {
        if (lock.expiresAt <= now) {
          await this._delete(LOCK_KEY);
          this._wakeHead();
        } else note(lock.expiresAt);
      }

      if (typeof this.storage.list === "function") {
        let entries;
        try {
          entries = await this.storage.list();
        } catch (err) {
          throw new FailClosedError("coordinator storage list failed", err);
        }
        for (const [sKey, value] of entries) {
          if (sKey.startsWith(RL_PREFIX) && value?.v === 1 && Array.isArray(value.hits)) {
            // Entries are pruned on access too; here we only drop logs
            // whose newest hit is older than the maximum window, since
            // the per-key window is not stored with the log.
            const newest = value.hits.reduce((m, [ts]) => Math.max(m, ts), 0);
            if (value.hits.length === 0 || newest + MAX_WINDOW_MS <= now) {
              await this._delete(sKey);
            } else note(newest + MAX_WINDOW_MS);
          } else if (sKey.startsWith(IDEM_PREFIX) && value?.v === 1) {
            if (value.expiresAt <= now) await this._delete(sKey);
            else note(value.expiresAt);
          }
        }
      }
      if (nextExpiry !== null) await this._scheduleAlarm(nextExpiry);
    });
  }

  // ---------------------------------------------------------------------
  // HTTP interface (DO stub fetch only)
  // ---------------------------------------------------------------------
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/health") {
        if (request.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);
        await this._get("__health__"); // throws -> 503 below
        return json({ ok: true }, 200);
      }
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      const body = await readJsonBody(request);

      switch (path) {
        case "/rate-limit": {
          const r = await this.checkRateLimit(body);
          return json({ ok: true, ...r }, r.allowed ? 200 : 429);
        }
        case "/rate-limit/multi": {
          const r = await this.checkRateLimitMulti(body);
          return json({ ok: true, ...r }, r.ok ? 200 : 429);
        }
        case "/rate-limit/peek": {
          const r = await this.peekRateLimitMulti(body);
          return json({ ok: true, ...r }, 200);
        }
        case "/lock/acquire": {
          const r = await this.acquireLock(body);
          return json({ ok: true, ...r }, r.granted ? 200 : 409);
        }
        case "/lock/renew": {
          const r = await this.renewLock(body);
          return json({ ok: true, ...r }, r.renewed ? 200 : 409);
        }
        case "/lock/release": {
          const r = await this.releaseLock(body);
          return json({ ok: true, ...r }, r.released ? 200 : 409);
        }
        case "/idempotency/claim": {
          const r = await this.claimIdempotency(body);
          const status = r.claimed || r.replay ? 200 : 409;
          return json({ ok: true, ...r }, status);
        }
        case "/idempotency/complete": {
          const r = await this.completeIdempotency(body);
          return json({ ok: true, ...r }, r.completed ? 200 : 409);
        }
        case "/idempotency/fail": {
          const r = await this.failIdempotency(body);
          return json({ ok: true, ...r }, r.released ? 200 : 409);
        }
        default:
          return json({ ok: false, error: "not_found" }, 404);
      }
    } catch (err) {
      if (err instanceof ValidationError) {
        return json({ ok: false, error: "invalid_request", message: err.message }, 400);
      }
      // Fail-closed: any storage/internal failure denies the operation.
      // Internals are not leaked to the caller.
      return json({ ok: false, error: "fail_closed" }, 503);
    }
  }
}

async function readJsonBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new ValidationError("request body too large");
  if (text.length === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationError("request body must be valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ValidationError("request body must be a JSON object");
  }
  return parsed;
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
