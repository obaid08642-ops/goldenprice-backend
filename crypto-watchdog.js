// BTC/ETH stream watchdog — pure decision logic, testable without sockets
// (tests/btc-eth-watchdog.test.mjs). server.js owns the socket, timers and
// the REST fallback legs; this module owns WHEN each of them must act.
//
// The defect this fixes (measured live 2026-12-24): the majors froze for
// 21–26 minutes while every surface still reported stale:false and a
// 15-second update cadence. Two causes compounded:
//   1. Stream values were stored as bare prices with no receipt stamp, and
//      the 15 s publisher re-put the same frozen number forever — put()
//      stamped t=now() on every republish, so the stored age never grew
//      and no staleness rule could ever fire. A half-open socket (no
//      close/error event) was indistinguishable from a live one.
//   2. The only other path to BTC/ETH was the 3-minute rotation across
//      four legs, so a REST fallback landed at best every ~12 minutes.
// Rules below: a stream value is publishable only while it is freshly
// received; socket silence past the watchdog window forces a reconnect;
// and the REST fallback fires preemptively once a stored major is
// 45 s old — one publish tick BEFORE the 60 s stale window — not on
// the rotation's turn. Triggering only after 60 s guaranteed a
// stale/degraded flap every cycle while the stream was dead (live
// 2027-01-02 post-#942: BTC/ETH stale + health degraded for
// ~15-20 s of every ~75 s cycle, stream age null throughout).
export const MAJOR_PUBLISH_MS = 15_000; // the advertised cadence — kept, now enforced
export const STREAM_FRESH_MS = 30_000; // publish only values received within 30 s
export const STREAM_SILENCE_MS = 45_000; // no message/pong for 45 s => socket is dead, reconnect
export const MAJOR_STALE_MS = 60_000; // stored major older than 60 s => stale:true
export const MAJOR_FALLBACK_TRIGGER_MS = MAJOR_STALE_MS - MAJOR_PUBLISH_MS; // 45 s: refresh one tick before stale
export const FALLBACK_MIN_GAP_MS = 30_000; // fallback attempts at most every 30 s while stale
export const RECONNECT_BASE_MS = 1_000;
export const RECONNECT_MAX_MS = 30_000;

const finitePos = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;

// A stream entry is { price, at } where `at` is the receipt epoch-ms.
// Legacy bare-number entries (pre-watchdog shape) are never fresh: their
// age is unknowable, which is exactly the frozen-price defect.
export function streamEntryFresh(entry, now = Date.now()) {
  return !!entry && finitePos(entry.price) && finitePos(entry.at) &&
    entry.at <= now && now - entry.at <= STREAM_FRESH_MS;
}

// Socket silence: lastSeen is the last message OR pong receipt; startedAt
// covers a socket that never produced either (connect hang).
export function streamSilent(lastSeenAt, startedAt, now = Date.now()) {
  const ref = finitePos(lastSeenAt) ? lastSeenAt : startedAt;
  return !finitePos(ref) || now - ref > STREAM_SILENCE_MS;
}

// Preemptive-fallback decision for one major, evaluated on every
// publish tick: fall back when the stream cannot publish AND the
// stored value is missing or older than the 45 s trigger — one tick
// before it would read stale, so a working leg lands the refresh
// inside the 60 s window instead of after it. A fresh stream value
// or a still-young stored value (e.g. just written by the fallback
// itself) never triggers it; if every leg fails the major still
// goes honestly stale at 60 s.
export function majorNeedsFallback(stored, streamEntry, now = Date.now()) {
  if (streamEntryFresh(streamEntry, now)) return false;
  if (!stored || !finitePos(stored.t)) return true;
  return now - stored.t > MAJOR_FALLBACK_TRIGGER_MS;
}

// Fallback attempt pacing: single-flight is the caller's job; this only
// stops a dead-everything outage from hammering the REST legs each tick.
export function fallbackDue(lastAttemptAt, now = Date.now()) {
  return !finitePos(lastAttemptAt) || now - lastAttemptAt >= FALLBACK_MIN_GAP_MS;
}

// Exponential reconnect backoff, capped; attempt counts consecutive
// failures and resets on the first received message.
export function reconnectDelayMs(attempt) {
  const n = Number.isInteger(attempt) && attempt > 0 ? attempt : 0;
  return Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** n);
}

// Sequential fallback legs (2027-01-02): one attempt now walks the
// legs IN ORDER until both majors are written, instead of trying a
// single alternating leg and waiting out the 30 s pacing for the
// next — a dead first leg no longer costs a full pacing window while
// BTC/ETH sit stale. Each leg returns the symbols it actually wrote
// (array/Set) or true for both; a partial leg (one major) does not
// stop the walk, the next leg fills the gap. A throwing or empty leg
// is reported via onLegFailure(legIndex, error|null) and the walk
// continues. Returns true only when BTC and ETH are both written.
export async function runMajorsFallbackLegs(legs, onLegFailure = null) {
  const written = new Set();
  const list = Array.isArray(legs) ? legs : [];
  for (let i = 0; i < list.length; i++) {
    try {
      const got = await list[i]();
      if (got === true) { written.add("BTC"); written.add("ETH"); }
      else if (got) for (const sym of got) if (sym === "BTC" || sym === "ETH") written.add(sym);
      if (written.has("BTC") && written.has("ETH")) return true;
      if (onLegFailure) onLegFailure(i, null);
    } catch (e) {
      if (onLegFailure) onLegFailure(i, e);
    }
  }
  return written.has("BTC") && written.has("ETH");
}

// Keyless public-ticker leg payload parser. The envelope reports
// failures as HTTP 200 with a non-empty `error` array, and result
// keys use internal pair names (XXBTZUSD / XETHZUSD), never the
// requested XBTUSD / ETHUSD — so iterate the result and match the
// pair, reading c[0] (last trade price, a string). Throws on an
// error envelope so the leg counts as failed, not silently empty.
export function parseKrakenMajorsTicker(payload) {
  const errors = payload?.error;
  if (Array.isArray(errors) && errors.length) throw new Error(`ticker error: ${errors.join("; ")}`);
  const out = {};
  const result = payload?.result;
  if (!result || typeof result !== "object") return out;
  for (const [pair, ticker] of Object.entries(result)) {
    const price = Number(Array.isArray(ticker?.c) ? ticker.c[0] : NaN);
    if (!finitePos(price)) continue;
    if (/XBT|BTC/.test(pair) && /USD/.test(pair)) out.BTC = price;
    else if (/ETH/.test(pair) && /USD/.test(pair)) out.ETH = price;
  }
  return out;
}
