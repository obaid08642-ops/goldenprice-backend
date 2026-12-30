// Key-directory sync diff: the cron pull writes ONLY changed records, so
// KV writes stay near zero on the free tier (1,000 writes/day) regardless
// of subscriber count. Manifest lives in KV under meta:manifest.
import { sha256Hex } from "./auth.js";

/**
 * diffKeys(manifest, records) -> {puts:[{id,rec,hash}], deletes:[id], nextManifest}
 * manifest: { [keyId]: recordHash } from the previous sync ({} first run).
 * records:  [{id, ...record}] fresh from the backend (approved keys only —
 * a key absent from the list is revoked/disabled/expired and is deleted).
 */
export async function diffKeys(manifest, records) {
  // A non-array records payload is a backend shape glitch: throw so the
  // caller keeps the previous directory — treating it as "no keys"
  // would mass-revoke every subscriber. A corrupt manifest, by
  // contrast, only costs a re-put of the directory, so it resets.
  if (!Array.isArray(records)) throw new TypeError("diffKeys: records must be an array");
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) manifest = {};
  const puts = [], nextMap = new Map(), putById = new Map();
  for (const rec of records) {
    if (!rec || typeof rec !== "object") continue;
    const { id, ...body } = rec;
    // A record without a usable id cannot be keyed in KV; putting it as
    // key:undefined would pollute the directory every sync.
    if (typeof id !== "string" || !id) continue;
    // baseDay/baseMonth are volatile usage counters (the gateway's own
    // usage flush moves them every sync window) and are read only when
    // a key is first seeded at the edge. Hashing them rewrote every
    // active key every 5 minutes — 3 active keys alone exceeded the
    // 1,000 KV writes/day free tier, and once quota died, deletes
    // (revocations) were never reached. Exclude the counters from the
    // diff; baseDayDate/baseMonthYm stay hashed so the stored snapshot
    // still refreshes once per day/month rollover, and any stable-field
    // change (plan/scopes/expiry/status) puts a fresh base with it.
    const { baseDay, baseMonth, baseBytesMonth, ...stable } = body;
    const hash = await sha256Hex(JSON.stringify(stable));
    nextMap.set(id, hash);
    // Duplicate ids collapse to one put, last record wins — KV writes
    // are the scarce free-tier resource this diff exists to save.
    if (manifest[id] !== hash) putById.set(id, { id, rec: body, hash });
    else putById.delete(id);
  }
  for (const p of putById.values()) puts.push(p);
  // Own-property membership only: `id in next` is true for inherited
  // names ("constructor", "toString"), so such a manifest entry could
  // never be deleted. fromEntries keeps "__proto__" an own key too.
  const deletes = Object.keys(manifest).filter((id) => !nextMap.has(id));
  return { puts, deletes, nextManifest: Object.fromEntries(nextMap) };
}
