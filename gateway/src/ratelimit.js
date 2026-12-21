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
  return { clientId: null, minute: [], day: { date: "", n: 0 }, month: { ym: "", n: 0 }, pending: {} };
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
  const out = Object.entries(state.pending).map(([day, hits]) => ({ day, hits }));
  state.pending = {};
  return out;
}
export function requeuePending(state, deltas) {
  for (const { day, hits } of deltas) state.pending[day] = (state.pending[day] || 0) + hits;
}
