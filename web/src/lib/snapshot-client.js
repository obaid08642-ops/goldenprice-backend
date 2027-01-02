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
// Contract (same source edge-fresh.js consumes via SNAPSHOT_URL): the
// configured URL serves the pusher's latest.json POINTER
//   { seq, updated, key: "snapshot/<seq>.json", sha256, bytes }
// which is followed one hop (key resolved relative to the pointer URL,
// see resolveSnapshotPointer) to the immutable epoch document
//   { seq, updated: <ms epoch>, items: { SYM: { price, t, ... } },
//     rates: { base, rates: { EGP: n, ... } } }
// A URL already serving the full document is accepted as-is. The
// pointer's ETag drives 304s; when the pointer moves to a key already
// held, the epoch body is not re-fetched.
//
// Behaviour:
// - ETag/304: the last ETag is replayed as If-None-Match; a 304 reuses
//   the last document (poll cadence unchanged, body bytes ~0).
// - Validation: a document without plausible items (GOLD price > 0) is
//   rejected, never painted.
// - Fallback: fetch failure / invalid / stale snapshot throws, and the
//   caller falls back to the origin API for that poll — EXCEPT a fetch
//   failure while a still-fresh (< staleMs) document is held: that
//   serves the last-good document (degraded:true) instead of throwing,
//   so a snapshot-host outage (504s) cannot turn every visitor poll
//   into origin overview+rates requests. The next poll retries the
//   snapshot as usual; age stays honest via `updated`.
// - Cache modes (consumption round 2, 2027-01-02): the pointer fetch
//   uses the default HTTP cache (its max-age=0 still forces
//   revalidation + ETag 304, but no `cache:"no-cache"` request header
//   defeating the edge s-maxage window), and the epoch fetch uses
//   force-cache — epoch URLs are immutable (max-age=1y, immutable),
//   so repeat tabs/pages/navigation reuse the browser copy instead
//   of revalidating a document that can never change. Stale = the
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

/** Pointer detection + resolution (Phase 13 slice 6). The pusher writes
 *  snapshot/latest.json as a tiny pointer, NOT the full document both
 *  consumers originally expected — pointing the snapshot URL at latest.json
 *  therefore always failed plausibility and silently fell back. A pointer
 *  is a doc with a string `key` and no `items`. The key is bucket-root
 *  relative ("snapshot/<seq>.json"), so resolve it against the pointer
 *  URL's prefix: strip a trailing "/<first-key-segment>/latest.json"
 *  (or any "/latest.json") before appending, never producing
 *  ".../snapshot/snapshot/<seq>.json". Absolute keys must stay
 *  same-origin; ".." / backslash / non-http(s) keys are rejected.
 *  Returns the epoch URL string, or null when not a usable pointer. */
export function resolveSnapshotPointer(doc, pointerUrl) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return null;
  if (doc.items && typeof doc.items === "object") return null; // full doc
  const key = doc.key;
  if (typeof key !== "string" || !key || key.length > 512) return null;
  if (key.includes("\\") || key.split("/").includes("..")) return null;
  let base;
  try { base = new URL(pointerUrl); } catch { return null; }
  if (base.protocol !== "https:" && base.protocol !== "http:") return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(key) || key.startsWith("//")) {
    let abs;
    try { abs = new URL(key, base); } catch { return null; }
    return abs.origin === base.origin ? abs.toString() : null;
  }
  if (key.startsWith("/")) return new URL(key, base).toString();
  const clean = key.replace(/^\.\//, "");
  const dir = base.pathname.replace(/\/[^/]*$/, ""); // "/snapshot" or ""
  const firstSeg = clean.split("/")[0];
  const prefix = dir && dir.split("/").pop() === firstSeg
    ? dir.slice(0, dir.length - firstSeg.length - 1) : dir;
  return `${base.origin}${prefix}/${clean}`;
}
export const isSnapshotPointer = (doc) =>
  !!doc && typeof doc === "object" && !Array.isArray(doc) &&
  typeof doc.key === "string" && !(doc.items && typeof doc.items === "object");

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
  let etag = null; // ETag of the configured URL (pointer or full doc)
  let lastDoc = null;
  let lastEpochUrl = null; // resolved epoch URL lastDoc came from
  let lastFallbackAt = 0;
  const enabled = typeof url === "string" && /^https:\/\//.test(url);
  return {
    enabled,
    async fetchSnapshot(signal) {
      if (!enabled) throw new Error("snapshot not configured");
      try {
        return await this._fetchOnce(signal);
      } catch (err) {
        // Last-good serving on transport/HTTP failure (see header):
        // only when the held document is still inside the freshness
        // window; stale/implausible/no-document keep throwing so the
        // caller falls back to origin exactly as before.
        if (lastDoc && err?.code !== "SNAPSHOT_STALE") {
          const norm = normalizeSnapshotDoc(lastDoc, now());
          if (norm && !isSnapshotStale(norm.updated, now(), staleMs))
            return { ...norm, ageMs: snapshotAgeMs(norm.updated, now()), notModified: true, stale: false, degraded: true };
        }
        throw err;
      }
    },
    async _fetchOnce(signal) {
      const headers = { accept: "application/json" };
      if (etag && lastDoc) headers["if-none-match"] = etag;
      const res = await fetchImpl(url, { headers, cache: "default", signal });
      let doc;
      let notModified = false;
      if (res.status === 304 && lastDoc) {
        doc = lastDoc;
        notModified = true;
      } else {
        if (!res.ok) throw new Error(`snapshot HTTP ${res.status}`);
        doc = await res.json();
        const nextEtag = res.headers?.get?.("etag");
        if (isSnapshotPointer(doc)) {
          const epochUrl = resolveSnapshotPointer(doc, url);
          if (!epochUrl) throw new Error("snapshot pointer unusable");
          if (epochUrl === lastEpochUrl && lastDoc) {
            doc = lastDoc; // pointer unchanged in substance: no re-fetch
            notModified = true;
          } else {
            const pointerSeq = doc.seq;
            const epochRes = await fetchImpl(epochUrl, {
              headers: { accept: "application/json" }, cache: "force-cache", signal,
            });
            if (!epochRes.ok) throw new Error(`snapshot epoch HTTP ${epochRes.status}`);
            doc = await epochRes.json();
            if (isSnapshotPointer(doc)) throw new Error("snapshot pointer chain");
            if (pointerSeq != null && doc?.seq != null && Number(doc.seq) !== Number(pointerSeq))
              throw new Error("snapshot pointer/epoch seq mismatch");
            lastEpochUrl = epochUrl;
          }
        } else {
          lastEpochUrl = null;
        }
        // Commit the pointer/doc ETag only after the epoch body is in
        // hand: committing it first would let a 304 pin the previous
        // document forever after one failed epoch fetch.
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
