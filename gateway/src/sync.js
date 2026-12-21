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
  const puts = [], next = {};
  for (const rec of records) {
    const { id, ...body } = rec;
    // baseDay/baseMonth are volatile usage counters (the gateway's own
    // usage flush moves them every sync window) and are read only when
    // a key is first seeded at the edge. Hashing them rewrote every
    // active key every 5 minutes — 3 active keys alone exceeded the
    // 1,000 KV writes/day free tier, and once quota died, deletes
    // (revocations) were never reached. Exclude the counters from the
    // diff; baseDayDate/baseMonthYm stay hashed so the stored snapshot
    // still refreshes once per day/month rollover, and any stable-field
    // change (plan/scopes/expiry/status) puts a fresh base with it.
    const { baseDay, baseMonth, ...stable } = body;
    const hash = await sha256Hex(JSON.stringify(stable));
    next[id] = hash;
    if (manifest[id] !== hash) puts.push({ id, rec: body, hash });
  }
  const deletes = Object.keys(manifest).filter((id) => !(id in next));
  return { puts, deletes, nextManifest: next };
}
