// Pure rate-limit / credit counter logic, shared by the Durable Object
// (exact, one instance per key) and the unit tests. Units are CREDITS
// (plans.js ladder: overview=25, chart/local=10, symbols=5, rates=2,
// single=1; grandfathered keys 1/request), plus a monthly response-bytes
// (bandwidth) counter. Charge-on-success parity with origin requireKey:
// reserve() holds the cost against every cap, commit() debits only on a
// delivered 2xx/304, release() frees the hold on any failure — 403/404/
// 503/502 never bill. check() remains as reserve+commit for legacy
// callers/tests.
export const utcDay = (nowMs) => new Date(nowMs).toISOString().slice(0, 10);
export const utcMonth = (nowMs) => new Date(nowMs).toISOString().slice(0, 7);

// Numeric hygiene (117): counters/limits/costs cross two trust borders —
// the synced key record (limits, seed bases) and persisted DO state.
// A NaN cost poisoned day/month counters forever (every later comparison
// false, quota open), a negative cost credited them, and a NaN limit
// silently meant "no cap". Only finite positive numbers are counts;
// documented 0/null limits still mean no cap, any other malformed limit
// fails closed as a zero cap.
const count = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const cap = (v) => (v == null || v === 0 ? null : count(v));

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
  return { clientId: null, minute: [], day: { date: "", n: 0 }, month: { ym: "", n: 0 },
    bytesMonth: { ym: "", n: 0 }, reservations: {}, pending: {}, inflight: null };
}

/** Seed day/month counters from backend api_hits bases on first sight of a
 *  key (cutover), so switching the gateway on never resets a quota. */
export function seed(state, rec, nowMs) {
  const d = utcDay(nowMs), m = utcMonth(nowMs);
  if (!state.day?.date) state.day = { date: d, n: rec?.baseDayDate === d ? count(rec.baseDay) : 0 };
  if (!state.month?.ym) state.month = { ym: m, n: rec?.baseMonthYm === m ? count(rec.baseMonth) : 0 };
  if (!state.bytesMonth?.ym)
    state.bytesMonth = { ym: m, n: rec?.baseMonthYm === m ? count(rec.baseBytesMonth) : 0 };
  return state;
}

// Pending deltas are {day: {hits, credits, bytes}}; legacy numeric
// entries (hits==credits era) normalize on read.
export function normalizePending(state) {
  if (!state.pending || typeof state.pending !== "object") state.pending = {};
  for (const [day, v] of Object.entries(state.pending)) {
    if (typeof v === "number") state.pending[day] = { hits: count(v), credits: count(v), bytes: 0 };
    else if (v && typeof v === "object")
      state.pending[day] = { hits: count(v.hits), credits: count(v.credits), bytes: count(v.bytes) };
    else delete state.pending[day];
    if (state.pending[day] && !state.pending[day].hits && !state.pending[day].credits && !state.pending[day].bytes)
      delete state.pending[day];
  }
  return state.pending;
}
const addPending = (state, day, { hits = 0, credits = 0, bytes = 0 }) => {
  normalizePending(state);
  const cur = state.pending[day] || { hits: 0, credits: 0, bytes: 0 };
  cur.hits += count(hits); cur.credits += count(credits); cur.bytes += count(bytes);
  if (cur.hits || cur.credits || cur.bytes) state.pending[day] = cur;
};

function rollover(state, nowMs) {
  const d = utcDay(nowMs), m = utcMonth(nowMs);
  if (state.day?.date !== d) state.day = { date: d, n: 0 };
  if (state.month?.ym !== m) state.month = { ym: m, n: 0 };
  if (state.bytesMonth?.ym !== m) state.bytesMonth = { ym: m, n: 0 };
  state.day.n = count(state.day.n); state.month.n = count(state.month.n);
  state.bytesMonth.n = count(state.bytesMonth.n);
  state.minute = (Array.isArray(state.minute) ? state.minute : [])
    .filter((e) => e && typeof e.t === "number" && Number.isFinite(e.t) && count(e.c) && nowMs - e.t < 60000 && e.t - nowMs <= 300000);
  if (!state.reservations || typeof state.reservations !== "object") state.reservations = {};
  // Holds older than 2 min are abandoned (worker died mid-request):
  // freeing them cannot overshoot — the request they guarded is gone.
  for (const [id, r] of Object.entries(state.reservations))
    if (!r || !count(r.cost) || nowMs - r.t > 120000) delete state.reservations[id];
  return { d, m };
}
const heldTotal = (state) => Object.values(state.reservations).reduce((s, r) => s + count(r.cost), 0);

/**
 * reserve(state, {id, cost, limits, nowMs}) -> {ok, reason?, ...}
 * Holds cost against minute/day/month/bandwidth caps without debiting.
 * limits: {perMin, daily, monthly, bandwidthMB} (0/null = no cap).
 * Mirrors origin checkCaps incl. bandwidth (bytes already >= cap).
 */
export function reserve(state, { id, cost = 1, limits, nowMs }) {
  if (!count(cost) || typeof nowMs !== "number" || !Number.isFinite(nowMs) || typeof id !== "string" || !id)
    return { ok: false, reason: "cost", usedDay: count(state.day?.n), usedMonth: count(state.month?.n) };
  rollover(state, nowMs);
  const held = heldTotal(state);
  const minuteUsed = state.minute.reduce((s, e) => s + e.c, 0) + held;
  const perMin = cap(limits?.perMin), daily = cap(limits?.daily), monthly = cap(limits?.monthly);
  const bw = cap(limits?.bandwidthMB);
  const fail = (reason) => ({ ok: false, reason, usedDay: state.day.n, usedMonth: state.month.n,
    usedBytesMonth: state.bytesMonth.n, remainingDay: daily !== null ? Math.max(0, daily - state.day.n - held) : null });
  if (perMin !== null && minuteUsed + cost > perMin) return fail("minute");
  if (daily !== null && state.day.n + held + cost > daily) return fail("day");
  if (monthly !== null && state.month.n + held + cost > monthly) return fail("month");
  if (bw !== null && state.bytesMonth.n >= bw * 1024 * 1024) return fail("bandwidth");
  state.reservations[id] = { cost, t: nowMs };
  return { ok: true, usedDay: state.day.n, usedMonth: state.month.n, usedBytesMonth: state.bytesMonth.n,
    remainingDay: daily !== null ? Math.max(0, daily - state.day.n - held - cost) : null,
    remainingMonth: monthly !== null ? Math.max(0, monthly - state.month.n - held - cost) : null };
}

/** Commit a held reservation on delivered success: debit credits +
 *  response bytes, queue the usage delta for the backend flush. */
export function commit(state, { id, bytes = 0, nowMs }) {
  const { d } = rollover(state, nowMs);
  const r = state.reservations[id];
  if (!r) return { ok: false };
  delete state.reservations[id];
  state.minute.push({ t: nowMs, c: r.cost });
  state.day.n += r.cost; state.month.n += r.cost;
  state.bytesMonth.n += count(bytes);
  addPending(state, d, { hits: 1, credits: r.cost, bytes: count(bytes) });
  return { ok: true, usedDay: state.day.n, usedMonth: state.month.n, usedBytesMonth: state.bytesMonth.n };
}

/** Release a hold without debiting (any non-success outcome). */
export function release(state, { id }) {
  if (state.reservations && Object.hasOwn(state.reservations, id)) delete state.reservations[id];
  return { ok: true };
}

/** Legacy immediate debit = reserve + commit. */
export function check(state, { cost = 1, limits, nowMs }) {
  const id = `legacy-${nowMs}-${Math.random()}`;
  const r = reserve(state, { id, cost, limits, nowMs });
  if (!r.ok) return r;
  const c = commit(state, { id, nowMs });
  return { ...r, ...c, ok: true };
}

/** Drain usage deltas for the backend api_hits flush. Caller re-queues on failure. */
export function drainPending(state) {
  normalizePending(state);
  const out = Object.entries(state.pending)
    .map(([day, v]) => ({ day, hits: v.hits, credits: v.credits, bytes: v.bytes }));
  state.pending = {};
  return out;
}
export function requeuePending(state, deltas) {
  for (const delta of deltas || []) {
    if (!delta || typeof delta.day !== "string") continue;
    // Legacy deltas carry only hits (credits == hits then).
    const credits = delta.credits === undefined ? delta.hits : delta.credits;
    addPending(state, delta.day, { hits: delta.hits, credits, bytes: delta.bytes });
  }
}

/** A persisted inflight batch is only reusable if it is complete: a
 *  stable id, an attributed client and at least one well-formed delta.
 *  Anything else (legacy state has no inflight at all; a torn write
 *  could leave a partial one) must not be posted as-is. */
export function validInflight(batch) {
  return !!batch && typeof batch.flushId === "string" && batch.flushId.length > 0
    && !!batch.clientId && Array.isArray(batch.deltas) && batch.deltas.length > 0
    && batch.deltas.every((d) => d && typeof d.day === "string" && (count(d.hits) || count(d.credits) || count(d.bytes)));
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
      ? state.inflight.deltas.filter((d) => d && typeof d.day === "string" && (count(d.hits) || count(d.credits) || count(d.bytes)))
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
