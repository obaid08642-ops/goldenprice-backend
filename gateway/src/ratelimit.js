// Pure rate-limit / credit counter logic, shared by the Durable Object
// (exact, one instance per key) and the unit tests. Units are abstract:
// today 1 unit = 1 request; when the credit ladder lands, the backend
// syncs per-route costs in the key record and the same counters debit
// credits instead — no gateway change needed.
export const utcDay = (nowMs) => new Date(nowMs).toISOString().slice(0, 10);
export const utcMonth = (nowMs) => new Date(nowMs).toISOString().slice(0, 7);

export function emptyState() {
  // clientId is part of the persisted state, not instance memory: the
  // usage-flush alarm can wake a fresh limiter instance (eviction), and
  // pending deltas are useless — and were silently lost — without the
  // client they belong to.
  // inflight: the drained usage batch currently being flushed to the
  // backend, {flushId, clientId, deltas}, or null. It is persisted
  // BEFORE the flush POST so a retry after a lost response reposts the
  // exact same batch under the exact same flushId and the backend can
  // dedupe it, instead of the deltas rejoining pending and being
  // reposted as a fresh, indistinguishable batch (double-count).
  // New usage always accumulates in pending, never in inflight.
  return { clientId: null, minute: [], day: { date: "", n: 0 }, month: { ym: "", n: 0 }, pending: {}, inflight: null };
}

/** Seed day/month counters from backend api_hits bases on first sight of a
 *  key (cutover), so switching the gateway on never resets a quota. */
export function seed(state, rec, nowMs) {
  const d = utcDay(nowMs), m = utcMonth(nowMs);
  if (!state.day.date) state.day = { date: d, n: rec.baseDayDate === d ? rec.baseDay || 0 : 0 };
  if (!state.month.ym) state.month = { ym: m, n: rec.baseMonthYm === m ? rec.baseMonth || 0 : 0 };
  return state;
}

/**
 * check(state, {cost, limits, nowMs}) -> {ok, reason?, remainingDay, usedDay, usedMonth}
 * Mutates state only when ok. limits: {perMin, daily, monthly} (0/null = no cap).
 */
export function check(state, { cost = 1, limits, nowMs }) {
  const d = utcDay(nowMs), m = utcMonth(nowMs);
  if (state.day.date !== d) state.day = { date: d, n: 0 };
  if (state.month.ym !== m) state.month = { ym: m, n: 0 };
  state.minute = state.minute.filter((e) => nowMs - e.t < 60000);
  const minuteUsed = state.minute.reduce((s, e) => s + e.c, 0);
  if (limits.perMin && minuteUsed + cost > limits.perMin)
    return { ok: false, reason: "minute", usedDay: state.day.n, usedMonth: state.month.n };
  if (limits.daily && state.day.n + cost > limits.daily)
    return { ok: false, reason: "day", usedDay: state.day.n, usedMonth: state.month.n };
  if (limits.monthly && state.month.n + cost > limits.monthly)
    return { ok: false, reason: "month", usedDay: state.day.n, usedMonth: state.month.n };
  state.minute.push({ t: nowMs, c: cost });
  state.day.n += cost;
  state.month.n += cost;
  state.pending[d] = (state.pending[d] || 0) + cost;
  return {
    ok: true,
    usedDay: state.day.n,
    usedMonth: state.month.n,
    remainingDay: limits.daily ? limits.daily - state.day.n : null,
  };
}

/** Drain usage deltas for the backend api_hits flush. Caller re-queues on failure. */
export function drainPending(state) {
  const out = Object.entries(state.pending || {}).map(([day, hits]) => ({ day, hits }));
  state.pending = {};
  return out;
}
export function requeuePending(state, deltas) {
  state.pending = state.pending || {};
  for (const { day, hits } of deltas) state.pending[day] = (state.pending[day] || 0) + hits;
}

/** A persisted inflight batch is only reusable if it is complete: a
 *  stable id, an attributed client and at least one well-formed delta.
 *  Anything else (legacy state has no inflight at all; a torn write
 *  could leave a partial one) must not be posted as-is. */
export function validInflight(batch) {
  return !!batch && typeof batch.flushId === "string" && batch.flushId.length > 0
    && !!batch.clientId && Array.isArray(batch.deltas) && batch.deltas.length > 0
    && batch.deltas.every((d) => d && typeof d.day === "string" && Number(d.hits) > 0);
}

/**
 * beginFlush(state, clientId, makeId) -> batch | null
 * Returns the batch to POST to the backend usage endpoint:
 *  - an existing valid inflight batch is returned unchanged (same
 *    flushId, same deltas) so retries are idempotent;
 *  - otherwise pending is drained into a NEW inflight batch with a
 *    fresh flushId from makeId(). The id is minted before draining,
 *    so a throwing/empty makeId leaves pending untouched.
 * Caller MUST persist state after beginFlush and before posting, and
 * must NOT requeue the batch into pending on failure — it stays in
 * inflight for the next attempt. Returns null when there is nothing
 * to flush. A malformed inflight has its salvageable deltas returned
 * to pending rather than dropped.
 */
export function beginFlush(state, clientId, makeId) {
  if (validInflight(state.inflight)) return state.inflight;
  if (state.inflight) {
    const salvage = Array.isArray(state.inflight.deltas)
      ? state.inflight.deltas.filter((d) => d && typeof d.day === "string" && Number(d.hits) > 0)
      : [];
    state.inflight = null;
    requeuePending(state, salvage);
  }
  if (!clientId || !Object.keys(state.pending || {}).length) return null;
  const flushId = makeId();
  if (typeof flushId !== "string" || !flushId) throw new Error("flush id generator returned no id");
  const batch = { flushId, clientId, deltas: drainPending(state) };
  state.inflight = batch;
  return batch;
}

/** Clear inflight after the backend acknowledged that exact batch
 *  (including a duplicate:true acknowledgement). A mismatched id
 *  clears nothing, so a late ack can never drop a newer batch. */
export function completeFlush(state, flushId) {
  if (state.inflight && state.inflight.flushId === flushId) state.inflight = null;
}
