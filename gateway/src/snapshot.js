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
