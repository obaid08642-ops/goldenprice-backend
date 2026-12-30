// Phase 4 slice C: client switch to the Cloudflare snapshot CDN.
//
// Render (free tier, 5 GB/mo egress) stays the price COLLECTOR and pushes
// one bundled snapshot (all assets + FX rates, ~17 KB gz) to R2 every
// ~15 s; the site/app then poll that single CDN document instead of
// hitting the origin /api/overview + /api/rates on every poll. This
// module is the switch, and it is OFF until the owner sets the snapshot
// URL (PUBLIC_SNAPSHOT_URL at build time -> boot.snapshot): with no URL
// configured the pollers keep today's exact origin behaviour.
//
// Contract (same document edge-fresh.js consumes via SNAPSHOT_URL):
//   { updated: <ms epoch>, items: { SYM: { price, t, ... } },
//     rates: { EGP: n, ... } }            // rates may nest { rates: {} }
//   overview may nest under `overview` for forward compatibility.
//
// Behaviour:
// - ETag/304: the last ETag is replayed as If-None-Match; a 304 reuses
//   the last document (poll cadence unchanged, body bytes ~0).
// - Validation: a document without plausible items (GOLD price > 0) is
//   rejected, never painted.
// - Fallback: fetch failure / invalid / stale snapshot throws, and the
//   caller falls back to the origin API for that poll. Stale = the
//   snapshot's own `updated` older than staleMs (default 10 min: pushes
//   land every ~15 s, so 10 min means the push pipeline is down, not a
//   quiet market — item timestamps may legitimately be old on weekends,
//   the assembly stamp may not). Origin fallback for staleness is
//   rate-limited (fallbackCooldownMs) so a dead push pipeline cannot
//   turn every visitor poll back into origin egress; between fallback
//   attempts the stale snapshot is served with its honest `updated`
//   stamp, which is what the page displays (age honesty).
// - Age: every result carries ageMs = now - updated (null when the
//   document has no plausible stamp) so callers can show/act on age.

export const SNAPSHOT_STALE_MS = 10 * 60_000;
export const SNAPSHOT_FALLBACK_COOLDOWN_MS = 5 * 60_000;
const STAMP_FLOOR_MS = Date.UTC(2020, 0, 1);

const plausibleMs = (v, now) =>
  typeof v === "number" && Number.isFinite(v) && v >= STAMP_FLOOR_MS && v <= now + 2 * 86_400_000 ? v : null;

/** Normalise a snapshot document into { overview, rates, updated } or
 *  null when it cannot be painted. Pure. */
export function normalizeSnapshotDoc(doc, now = Date.now()) {
  const items = doc?.items ?? doc?.overview?.items;
  if (!items || typeof items !== "object" || Array.isArray(items)) return null;
  const gold = items.GOLD?.price;
  if (typeof gold !== "number" || !Number.isFinite(gold) || gold <= 0) return null;
  let rates = doc?.rates ?? doc?.overview?.rates ?? null;
  if (rates && typeof rates === "object" && rates.rates && typeof rates.rates === "object") rates = rates.rates;
  if (!rates || typeof rates !== "object" || Array.isArray(rates) || !Object.keys(rates).length) rates = null;
  const updated = plausibleMs(doc?.updated ?? doc?.overview?.updated, now);
  return {
    overview: { items, updated: updated ?? undefined },
    rates: rates ? { rates } : null,
    updated,
  };
}

export const snapshotAgeMs = (updated, now = Date.now()) =>
  typeof updated === "number" ? Math.max(0, now - updated) : null;

export const isSnapshotStale = (updated, now = Date.now(), staleMs = SNAPSHOT_STALE_MS) => {
  const age = snapshotAgeMs(updated, now);
  return age == null || age > staleMs; // no stamp = cannot prove freshness
};

/**
 * Create a stateful snapshot fetcher (ETag + last document + fallback
 * cooldown live in the closure; one per page).
 * fetchSnapshot(signal?) resolves { overview, rates, updated, ageMs,
 * notModified, stale } or throws (caller falls back to origin).
 */
export function createSnapshotFetcher({
  url,
  fetchImpl = (...a) => fetch(...a),
  now = () => Date.now(),
  staleMs = SNAPSHOT_STALE_MS,
  fallbackCooldownMs = SNAPSHOT_FALLBACK_COOLDOWN_MS,
} = {}) {
  let etag = null;
  let lastDoc = null;
  let lastFallbackAt = 0;
  const enabled = typeof url === "string" && /^https:\/\//.test(url);
  return {
    enabled,
    async fetchSnapshot(signal) {
      if (!enabled) throw new Error("snapshot not configured");
      const headers = { accept: "application/json" };
      if (etag && lastDoc) headers["if-none-match"] = etag;
      const res = await fetchImpl(url, { headers, cache: "no-cache", signal });
      let doc;
      let notModified = false;
      if (res.status === 304 && lastDoc) {
        doc = lastDoc;
        notModified = true;
      } else {
        if (!res.ok) throw new Error(`snapshot HTTP ${res.status}`);
        doc = await res.json();
        const nextEtag = res.headers?.get?.("etag");
        if (typeof nextEtag === "string" && nextEtag) etag = nextEtag;
      }
      const norm = normalizeSnapshotDoc(doc, now());
      if (!norm) throw new Error("snapshot implausible");
      lastDoc = doc;
      const ageMs = snapshotAgeMs(norm.updated, now());
      const stale = isSnapshotStale(norm.updated, now(), staleMs);
      if (stale && now() - lastFallbackAt >= fallbackCooldownMs) {
        // Push pipeline looks down: one origin fallback attempt, then
        // cooldown. The stale document stays cached for honest serving
        // if the origin is down too (next poll, inside cooldown).
        lastFallbackAt = now();
        const err = new Error(`snapshot stale (age ${ageMs ?? "unknown"}ms)`);
        err.code = "SNAPSHOT_STALE";
        err.snapshot = { ...norm, ageMs, notModified, stale };
        throw err;
      }
      return { ...norm, ageMs, notModified, stale };
    },
  };
}
