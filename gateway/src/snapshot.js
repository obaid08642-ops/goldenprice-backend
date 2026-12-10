// Shared-snapshot shaping: one origin snapshot serves every subscriber.
// Scope filtering happens per request AFTER auth, from the full snapshot —
// the snapshot itself is never served unfiltered to a scoped key.
import { inScope, sha256Hex } from "./auth.js";

/** {updated, plan, items} — byte-shape identical to origin /v1/overview. */
export function overviewFor(snapshot, rec) {
  const items = {};
  for (const [sym, v] of Object.entries(snapshot.items || {})) {
    const cat = snapshot.catalogBySym?.[sym];
    if (cat && inScope(rec.scopes, cat)) items[sym] = v;
  }
  return { updated: snapshot.updated, plan: rec.plan, items };
}

/** Plain /v1/price/:sym from the snapshot; unit/currency conversions stay
 *  on the origin (conversion tables live there) via proxy. */
export function priceFor(snapshot, sym) {
  const cat = snapshot.catalogBySym?.[sym];
  if (!cat) return { status: 404, error: "unknown symbol" };
  const v = snapshot.items?.[sym];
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
export const etagMatches = (ifNoneMatch, etag) =>
  !!ifNoneMatch && ifNoneMatch.split(",").map((x) => x.trim().replace(/^W\//, "")).includes(etag);
