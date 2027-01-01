// Delivery-attempt backoff for one-shot price alerts (native + web push).
//
// The bug this replaces: a plain counter capped at 10 meant the 10th
// transient failure killed the alert for the rest of the process
// lifetime — every later pass skipped it, even days later when the
// push service was healthy again (attempt-cap alert death). A cap must
// be a cooldown, never a death sentence:
//
//   failures 1..MAX-1 : exponential backoff 5m, 10m, 20m … capped 6h
//   failure  MAX      : 24h cooldown, then the count resets and the
//                       alert retries fresh (it is still one-shot:
//                       it only ever fires on the first success)
//   config / quota    : the sender or its quota is at fault, not the
//                       alert — no count increment, short fixed retry
//                       (or the provider's Retry-After when given)
//
// State lives in the caller's Map (id -> {count, retryAt}); a legacy
// plain-number value (older code / tests) is read as {count: n,
// retryAt: 0}, and a legacy capped value starts its 24h cooldown on
// first sight instead of skipping forever. In-memory only, like
// before: a deploy resets backoff, which is safe (one extra retry).

export const MAX_SEND_ATTEMPTS = 10;
export const ATTEMPT_COOLDOWN_MS = 24 * 3600 * 1000; // after the cap
const BASE_BACKOFF_MS = 5 * 60 * 1000;
const MAX_BACKOFF_MS = 6 * 3600 * 1000;
const CONFIG_RETRY_MS = 60 * 60 * 1000; // owner must fix keys/APNs first
const QUOTA_RETRY_MS = 15 * 60 * 1000;

const norm = (v) => {
  if (typeof v === "number" && Number.isFinite(v)) return { count: Math.max(0, Math.floor(v)), retryAt: 0 };
  if (v && typeof v === "object") {
    return {
      count: Number.isFinite(Number(v.count)) ? Math.max(0, Math.floor(Number(v.count))) : 0,
      retryAt: Number.isFinite(Number(v.retryAt)) ? Number(v.retryAt) : 0,
    };
  }
  return { count: 0, retryAt: 0 };
};

/** May this alert be attempted at `nowMs`? Starts the cooldown for a
 *  legacy capped counter so it revives instead of dying. */
export function attemptDue(attempts, id, nowMs = Date.now()) {
  if (!attempts) return true;
  const st = norm(attempts.get(id));
  if (st.count >= MAX_SEND_ATTEMPTS && !st.retryAt) {
    attempts.set(id, { count: st.count, retryAt: nowMs + ATTEMPT_COOLDOWN_MS });
    return false;
  }
  if (st.retryAt && nowMs < st.retryAt) return false;
  if (st.count >= MAX_SEND_ATTEMPTS) attempts.delete(id); // cooldown over: fresh budget
  return true;
}

/** Record one failed send. `category` comes from the FCM classifier
 *  (fcm-push.js classifyFcmError) or the web-push equivalent:
 *  "config" | "quota" never count toward the cap; everything else
 *  ("transient", "payload", unknown) counts with backoff. */
export function recordAttemptFailure(attempts, id, { nowMs = Date.now(), category = "transient", retryAfterMs = 0 } = {}) {
  if (!attempts) return null;
  const st = norm(attempts.get(id));
  const hinted = Number.isFinite(Number(retryAfterMs)) && Number(retryAfterMs) > 0
    ? Math.min(Number(retryAfterMs), ATTEMPT_COOLDOWN_MS) : 0;
  if (category === "config" || category === "quota") {
    const wait = hinted || (category === "config" ? CONFIG_RETRY_MS : QUOTA_RETRY_MS);
    const next = { count: st.count, retryAt: nowMs + wait };
    attempts.set(id, next);
    return next;
  }
  const count = st.count + 1;
  const wait = count >= MAX_SEND_ATTEMPTS
    ? ATTEMPT_COOLDOWN_MS
    : Math.max(hinted, Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (count - 1)));
  const next = { count, retryAt: nowMs + wait };
  attempts.set(id, next);
  return next;
}

export function clearAttempts(attempts, id) {
  attempts?.delete?.(id);
}
