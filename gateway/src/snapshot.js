// Shared-snapshot shaping: one origin snapshot serves every subscriber.
// Scope filtering happens per request AFTER auth, from the full snapshot —
// the snapshot itself is never served unfiltered to a scoped key.
import { inScope, sha256Hex } from "./auth.js";

/** Own-property catalog lookup. catalogBySym is a plain object built
 *  with Object.fromEntries, so a bare [sym] read inherits
 *  Object.prototype: "constructor"/"toString"/"__proto__" resolved to
 *  inherited functions and priceFor answered 503 "no price available"
 *  (and the worker's scope check 403) for symbols that do not exist,
 *  instead of the 404 an unknown symbol gets. */
export function catalogEntry(snapshot, sym) {
  const bySym = snapshot?.catalogBySym;
  return bySym && Object.hasOwn(bySym, sym) ? bySym[sym] : undefined;
}

/** {updated, plan, items} — byte-shape identical to origin /v1/overview. */
export function overviewFor(snapshot, rec) {
  const items = {};
  for (const [sym, v] of Object.entries(snapshot.items || {})) {
    const cat = catalogEntry(snapshot, sym);
    if (cat && inScope(rec.scopes, cat)) items[sym] = v;
  }
  return { updated: snapshot.updated, plan: rec.plan, items };
}

/** Plain /v1/price/:sym from the snapshot; unit/currency conversions stay
 *  on the origin (conversion tables live there) via proxy. */
export function priceFor(snapshot, sym) {
  const cat = catalogEntry(snapshot, sym);
  if (!cat) return { status: 404, error: "unknown symbol" };
  const v = snapshot.items && Object.hasOwn(snapshot.items, sym) ? snapshot.items[sym] : undefined;
  if (!v || v.price == null) return { status: 503, error: `no price available for ${sym}` };
  return { body: { symbol: sym, kind: cat.kind, updated: snapshot.updated, ...v } };
}

export function symbolsFor(snapshot, rec) {
  return {
    symbols: (snapshot.catalog || []).map((c) => ({
      symbol: c.sym, name: c.name, kind: c.kind, inScope: inScope(rec.scopes, c),
    })),
  };
}

export const etagFor = async (bodyText) => '"' + (await sha256Hex(bodyText)) + '"';
// RFC 9110: If-None-Match "*" matches any current representation, so a
// conditional GET carrying it must answer 304 — the split/includes
// check alone never matched "*" and re-sent the full body every poll.
export const etagMatches = (ifNoneMatch, etag) =>
  !!ifNoneMatch && ifNoneMatch.split(",").map((x) => x.trim().replace(/^W\//, ""))
    .some((x) => x === "*" || x === etag);

/** Validate + normalize a pushed (R2) or origin snapshot before serving.
 *  Fail-closed: any shape/size violation returns null and the caller
 *  keeps the previous snapshot. Accepts {seq|sequence, updated, items,
 *  rates, catalog|kinds} or a wrapped {snapshot:{...}}. Replay/rollback:
 *  a seq (or, absent seq, updated) older than the current snapshot's is
 *  rejected by the caller via isNewerSnapshot.
 *
 *  Phase 13 slice 6 — producer/consumer mismatch that made every real
 *  snapshot fail validation (gateway R2 mode AND origin fallback):
 *  - `updated`: the pusher (snapshot-push.js buildSnapshot) and the
 *    origin overview both stamp epoch MILLISECONDS (number), but this
 *    validator only ran Date.parse(), and Date.parse(1767225600000) is
 *    NaN. Accept number ms, numeric string, or ISO string; preserve the
 *    producer's own representation in `updated` (origin /v1/overview
 *    serves the numeric stamp, so normalising to ISO would change the
 *    API shape) and always derive `updatedMs`.
 *  - `catalog`: only the origin internal snapshot carries the full
 *    [{sym,name,kind}] catalog; the pushed epoch document never did, so
 *    the Array.isArray(catalog) requirement rejected it outright. The
 *    pusher now stamps a compact `kinds` map {SYM: kind} (~0.8 KB gz);
 *    catalog is rebuilt from it (name falls back to the symbol — the
 *    origin path still serves real names). A legacy pushed doc with
 *    neither catalog nor kinds derives catalog from the item keys with
 *    kind "unknown": "all"/"sym:" scopes keep working, "kind:" scopes
 *    fail closed (deny) rather than leak. */
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
const updatedMsOf = (v) => {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : NaN;
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number(v);
  return Date.parse(v);
};
export function validateSnapshot(raw, byteLength, nowMs = Date.now()) {
  if (byteLength != null && byteLength > MAX_SNAPSHOT_BYTES) return null;
  let d = raw;
  if (d && typeof d === "object" && d.snapshot && typeof d.snapshot === "object") d = d.snapshot;
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if (!d.items || typeof d.items !== "object" || Array.isArray(d.items)) return null;
  if (Object.keys(d.items).length > 1000) return null;
  const updatedMs = updatedMsOf(d.updated);
  if (!Number.isFinite(updatedMs)) return null;
  // A future-dated snapshot (producer clock skew / corrupt R2 object)
  // would win isNewerSnapshot against every real snapshot and pin
  // stale prices as current until the isolate recycled. Small skew ok.
  if (updatedMs > nowMs + 5 * 60 * 1000) return null;
  const seqRaw = d.seq ?? d.sequence ?? null;
  const seq = seqRaw == null ? null : Number(seqRaw);
  if (seq !== null && (!Number.isFinite(seq) || seq < 0)) return null;
  // Epoch-ms seq (the pusher's shape) far in the future blocks every
  // later real snapshot the same way; small legacy seqs are untouched.
  if (seq !== null && seq > 1e11 && seq > nowMs + 5 * 60 * 1000) return null;
  let catalog;
  if (d.catalog != null) {
    if (!Array.isArray(d.catalog) || d.catalog.length > 1000) return null;
    for (const c of d.catalog)
      if (!c || typeof c.sym !== "string" || typeof c.kind !== "string") return null;
    catalog = d.catalog;
  } else if (d.kinds && typeof d.kinds === "object" && !Array.isArray(d.kinds)) {
    const entries = Object.entries(d.kinds);
    if (!entries.length || entries.length > 1000) return null;
    for (const [sym, kind] of entries)
      if (typeof kind !== "string" || !kind) return null;
    catalog = entries.map(([sym, kind]) => ({ sym, name: sym, kind }));
  } else {
    catalog = Object.keys(d.items).map((sym) => ({ sym, name: sym, kind: "unknown" }));
  }
  const out = { updated: d.updated, updatedMs, seq, items: d.items,
    rates: d.rates && typeof d.rates === "object" ? d.rates : null,
    catalog };
  out.catalogBySym = Object.fromEntries(out.catalog.map((c) => [c.sym, c]));
  return out;
}

/** Pointer detection for the R2 latest.json object: {seq, key, ...}
 *  with no items. Returns the sanitised epoch object key to read next,
 *  or null when `doc` is not a usable pointer. Keys are bucket-relative
 *  ("snapshot/<seq>.json"); traversal/absolute/URL keys are rejected. */
export function snapshotPointerKey(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  if (doc.items && typeof doc.items === "object") return null;
  const key = doc.key;
  if (typeof key !== "string" || !key || key.length > 512) return null;
  if (key.startsWith("/") || key.includes("\\") || key.includes(":") ||
      key.split("/").includes("..") || key.split("/").includes("")) return null;
  return key;
}
/** True when candidate may replace current (no rollback/replay). */
export function isNewerSnapshot(candidate, current) {
  if (!current) return true;
  if (candidate.seq !== null && current.seq !== null) return candidate.seq >= current.seq;
  return candidate.updatedMs >= current.updatedMs;
}
