// Caller-side adapter over the EXISTING Coordinator Durable Object
// (src/do/coordinator.mjs, bound as COORDINATOR in wrangler.toml since
// slice 4). This file deliberately defines NO second DO class: the
// shadow-wiring slice was composed before slice 4 merged, and adding
// its own Coordinator would collide with the bound class_name and the
// immutable "v1" migration. Instead the two gaps slice 4 left open are
// wired here against the real DO protocol:
//   1. Cron lease — one scheduled() runner at a time across colos, via
//      the DO single-writer lock on a DEDICATED instance
//      (idFromName("cron-lease")), so it never contends with the
//      "global" instance that carries /v1 rate limiting + writer lock.
//   2. Exact global /v1 limiting adapter (same check()/peek() shape as
//      createLimiter() in v1-gateway.js). The gateway already selects
//      its own DO limiter when COORDINATOR is bound; this adapter is
//      the injectable equivalent for deps.limiter callers/tests.
// Unbound COORDINATOR = null/undefined and callers keep today's
// isolate-local behaviour. A bound-but-failing coordinator fails
// CLOSED for the limiter (429-shaped refusal, never uncounted usage)
// and reports the lease as not acquired (tick skipped, never doubled).

function stub(env, instance) {
  const ns = env && env.COORDINATOR;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") return null;
  return ns.get(ns.idFromName(instance));
}

async function call(env, instance, path, body) {
  const s = stub(env, instance);
  if (!s) return null;
  const res = await s.fetch(new Request(`https://coordinator.internal${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  }));
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== "object") throw new Error(`coordinator ${res.status}`);
  return { status: res.status, data };
}

/**
 * Acquire the cron lease. Returns { acquired, token?, expiresAt? },
 * or null when no coordinator is bound (isolate-local behaviour).
 * Throws on coordinator failure; the caller treats that as not
 * acquired (fail-closed: skip the tick rather than double-run).
 */
export async function acquireLease(env, holder, ttlMs = 600_000) {
  const out = await call(env, "cron-lease", "/lock/acquire", { holder, ttlMs, waitMs: 0 });
  if (!out) return null;
  if (out.data.granted) {
    return { acquired: true, token: out.data.token, holder, expiresAt: out.data.expiresAt };
  }
  return { acquired: false, reason: out.data.reason || "held", retryAfterMs: out.data.retryAfterMs };
}

/** Release a lease acquired above. No-op when unbound. */
export async function releaseLease(env, token) {
  if (!token) return null;
  const out = await call(env, "cron-lease", "/lock/release", { token });
  return out ? out.data : null;
}

/**
 * deps.limiter adapter backed by the coordinator's atomic multi-window
 * counter on the "global" instance (the same counter the gateway's
 * own DO limiter debits), or undefined when unbound.
 */
export function coordinatorLimiter(env) {
  if (!stub(env, "global")) return undefined;
  return {
    async check(keyId, limits, nowMs) {
      try {
        const out = await call(env, "global", "/rate-limit/multi", { key: keyId, limits, nowMs });
        if (!out || typeof out.data.ok !== "boolean") throw new Error("bad coordinator reply");
        return out.data;
      } catch {
        return { ok: false, reason: "unavailable", retryAfterSec: 60, usedDay: 0, remainingDay: null };
      }
    },
    async peek(keyId, nowMs) {
      try {
        const out = await call(env, "global", "/rate-limit/peek", { key: keyId, nowMs });
        return out ? out.data : { usedDay: 0, usedMonth: 0 };
      } catch {
        return { usedDay: 0, usedMonth: 0 };
      }
    },
  };
}
