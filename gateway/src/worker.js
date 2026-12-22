// Radar Price API gateway — Cloudflare Worker in front of api.radarprice.org/v1/*
//
// Why: authenticated /v1 traffic bypasses the CDN cache and lands on the
// origin host, whose free egress (5 GB/mo) breaks at ~110 subscribers
// (INFRA-STUDY-2026-12-10 §4). This worker authenticates at the edge and
// serves one shared snapshot, so origin egress stays ~0.2–0.8 GB/mo
// regardless of subscriber count. See ../README.md for the full model.
//
// Route table (all after edge auth + limit debit unless noted):
//   GET /v1/overview, /v1/price/:sym, /v1/rates, /v1/currencies,
//       /v1/symbols   -> shared snapshot (scope-filtered per request)
//   GET /v1/usage     -> edge counters (Durable Object)
//   GET /v1/plans     -> public, cache-proxied 300 s (no auth, as origin)
//   GET /v1/chart/:sym-> cache-proxied 300 s (scope checked first)
//   everything else   -> proxied to origin (local data, unit/currency
//                        price conversions, future endpoints)
// Auth is NEVER cached or bypassed: every request re-validates the key
// record, plan, expiry and scope before any snapshot/cache lookup.
import { KEY_RE, keyIdFor, signInternal, inScope, recordUsable } from "./auth.js";
import { emptyState, seed, check, beginFlush, completeFlush, validInflight } from "./ratelimit.js";
import { overviewFor, priceFor, symbolsFor, etagFor, etagMatches, catalogEntry } from "./snapshot.js";
import { diffKeys } from "./sync.js";

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8", "X-Gateway": "edge", ...extra } });

// Bounded origin waits, the discipline every Pages proxy already has
// (15 s client-facing) and this Worker had on none of its four origin
// fetches: a hung (not refused) origin held the snapshot singleflight
// forever — getSnapshot's stale fallback runs only on rejection, so it
// was unreachable, and every snapshot-route request queued behind the
// same never-settling promise — and likewise held proxied client
// requests, the 5-minute key-sync cron and the usage-flush alarm open
// indefinitely. Client-facing fetches (snapshot, proxy) get the same
// 15 s budget as the /v1 Pages proxy; the background pair (key sync,
// usage flush) get 60 s, well inside their 5-minute retry cadence, so
// a timeout lands in the existing stale/503, next-cron and
// alarm-reschedule paths instead of hanging. Guarded like the sibling
// proxies: a runtime without AbortSignal.timeout keeps the old
// unbounded fetch instead of failing every origin call.
const originSignal = (ms) =>
  typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;

// ---------- shared snapshot (isolate memory + Cache API, fetch-through) ----------
// KV is deliberately NOT used for the snapshot: a 60 s refresh would need
// 1,440 KV writes/day, over the free tier's 1,000. Cache API is free and
// per-colo, so the origin sees ~1 fetch per active colo per TTL.
let snapMem = null; // {at, data}
let snapInflight = null;

async function fetchSnapshot(env) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "GET", "/internal/gateway/snapshot");
  const r = await fetch(`${env.ORIGIN_URL}/internal/gateway/snapshot`, {
    headers: { "X-Gateway-Ts": ts, "X-Gateway-Sig": sig },
    signal: originSignal(15000),
  });
  if (!r.ok) throw new Error(`snapshot origin ${r.status}`);
  const data = await r.json();
  data.catalogBySym = Object.fromEntries((data.catalog || []).map((c) => [c.sym, c]));
  return data;
}

async function getSnapshot(env, maxAgeMs) {
  const now = Date.now();
  if (snapMem && now - snapMem.at <= maxAgeMs) return { ...snapMem, stale: false };
  if (!snapInflight) {
    snapInflight = (async () => {
      try {
        const cache = globalThis.caches?.default;
        const cacheKey = new Request("https://gateway.internal/snapshot/v1");
        if (cache && snapMem == null) {
          const hit = await cache.match(cacheKey).catch(() => null);
          if (hit) {
            const at = Number(hit.headers.get("X-Snapshot-At") || 0);
            if (now - at <= maxAgeMs) {
              snapMem = { at, data: await hit.json() };
              snapMem.data.catalogBySym = Object.fromEntries((snapMem.data.catalog || []).map((c) => [c.sym, c]));
              return snapMem;
            }
          }
        }
        const data = await fetchSnapshot(env);
        snapMem = { at: Date.now(), data };
        if (cache) {
          const ttl = Number(env.SNAPSHOT_TTL_SEC || 60);
          await cache.put(cacheKey, new Response(JSON.stringify(data), {
            headers: { "Cache-Control": `s-maxage=${ttl}`, "X-Snapshot-At": String(snapMem.at), "Content-Type": "application/json" },
          })).catch(() => {});
        }
        return snapMem;
      } finally { snapInflight = null; }
    })();
  }
  try {
    const fresh = await snapInflight;
    return { ...fresh, stale: false };
  } catch (e) {
    // Origin down: serve the last snapshot for up to 15 min rather than
    // failing every subscriber. Auth/limits already ran; staleness is
    // declared in a header, never hidden.
    if (snapMem && now - snapMem.at <= 15 * 60000) return { ...snapMem, stale: true };
    throw e;
  }
}

// ---------- origin proxy (chart cache, local, conversions, future routes) ----------
async function proxy(env, request, url, { cacheTtlSec = 0 } = {}) {
  const cache = globalThis.caches?.default;
  const cacheKey = cacheTtlSec && cache
    ? new Request(`https://gateway.internal/proxy${url.pathname}${url.search}`) : null;
  if (cacheKey) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit) return hit;
  }
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "PROXY", url.pathname);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("X-Gateway-Ts", ts);
  headers.set("X-Gateway-Proxy-Sig", sig); // lets origin skip double-counting (see backend/)
  // A bounded wait needs an error path to land in: this fetch had
  // neither, so an origin failure (and now a timeout) threw out of the
  // Worker and API clients got Cloudflare's HTML error page instead of
  // JSON — the exact failure the /v1 Pages proxy's 502 exists to avoid.
  let r;
  try {
    r = await fetch(`${env.ORIGIN_URL}${url.pathname}${url.search}`, {
      method: request.method, headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request.body,
      signal: originSignal(15000),
    });
  } catch {
    return json({ error: "upstream unavailable" }, 502);
  }
  const out = new Response(r.body, r);
  out.headers.set("X-Gateway", "edge-proxy");
  if (cacheKey && r.ok) {
    const stored = out.clone();
    stored.headers.set("Cache-Control", `s-maxage=${cacheTtlSec}`);
    await cache.put(cacheKey, stored).catch(() => {});
  }
  return out;
}

// ---------- per-key exact limiter (Durable Object, SQLite-backed) ----------
export class KeyLimiter {
  constructor(state, env) { this.state = state; this.env = env; }
  async load() {
    if (!this.data) this.data = (await this.state.storage.get("s")) || emptyState();
    return this.data;
  }
  async fetch(request) {
    const url = new URL(request.url);
    const st = await this.load();
    if (url.pathname === "/peek") {
      return json({ usedDay: st.day.n, usedMonth: st.month.n, day: st.day.date, month: st.month.ym });
    }
    const { cost, limits, rec } = await request.json();
    seed(st, rec, Date.now());
    // Persist attribution with the counters (the put below runs on every
    // check, allowed or not): the alarm may fire on a fresh instance
    // that never saw this request, and it must still know whose pending
    // usage it is flushing.
    st.clientId = rec.clientId ?? st.clientId ?? null;
    this.clientId = st.clientId;
    const res = check(st, { cost, limits, nowMs: Date.now() });
    await this.state.storage.put("s", st);
    if (res.ok) await this.state.storage.setAlarm(Date.now() + 5 * 60000).catch(() => {});
    return json(res, res.ok ? 200 : 429);
  }
  // Flush usage deltas to the backend api_hits table (billing/usage truth).
  // Idempotent end to end: the drained batch is persisted as
  // st.inflight {flushId, clientId, deltas} BEFORE posting, and every
  // retry reposts that exact batch under that exact flushId, which the
  // backend dedupes. So a response lost after the backend applied the
  // flush no longer double-counts on retry. New usage keeps
  // accumulating in st.pending, separate from the in-flight batch.
  async alarm() {
    const st = await this.load();
    st.pending = st.pending || {};
    if (!validInflight(st.inflight) && !Object.keys(st.pending).length && !st.inflight) return;
    // Never drain before attribution is known: draining first and then
    // bailing (fresh instance, clientId only in the old instance's
    // memory) left pending={} in memory, and the next check persisted
    // that empty pending — the usage was lost for good. Unattributed
    // legacy pending stays intact until the next check persists the
    // clientId, after which the flush below includes it. An in-flight
    // batch carries its own clientId, so its retry needs no other
    // attribution. Legacy state without inflight simply starts one.
    const clientId = (validInflight(st.inflight) ? st.inflight.clientId : null)
      ?? st.clientId ?? this.clientId ?? null;
    if (!clientId) return;
    st.clientId = st.clientId ?? clientId;
    const batch = beginFlush(st, clientId, () => crypto.randomUUID());
    if (!batch) return;
    // Persist the in-flight batch BEFORE posting. If this put fails we
    // must not post: the batch exists only in this instance's memory,
    // and posting it then losing the instance would re-drain the same
    // usage under a new flushId later. Retry the whole alarm instead;
    // nothing has reached the backend yet, so nothing can double-count.
    try {
      await this.state.storage.put("s", st);
    } catch {
      await this.state.storage.setAlarm(Date.now() + 5 * 60000).catch(() => {});
      return;
    }
    const body = JSON.stringify({ clientId: batch.clientId, deltas: batch.deltas, flushId: batch.flushId });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await signInternal(this.env.GATEWAY_SECRET, ts, "POST", "/internal/gateway/usage", body);
    try {
      const r = await fetch(`${this.env.ORIGIN_URL}/internal/gateway/usage`, {
        method: "POST", body,
        headers: { "Content-Type": "application/json", "X-Gateway-Ts": ts, "X-Gateway-Sig": sig },
        signal: originSignal(60000),
      });
      if (!r.ok) throw new Error(String(r.status));
      // Acknowledged (a duplicate:true ack counts: the backend already
      // applied this flushId). Only now may the batch be dropped.
      completeFlush(st, batch.flushId);
      if (Object.keys(st.pending).length)
        await this.state.storage.setAlarm(Date.now() + 5 * 60000).catch(() => {});
    } catch {
      // Keep the batch in inflight — do NOT requeue it into pending,
      // where it would merge with newer usage and lose its identity.
      await this.state.storage.setAlarm(Date.now() + 5 * 60000).catch(() => {});
    }
    // If this final put fails after a successful post, the persisted
    // state still holds the in-flight batch; the retry reposts the
    // same flushId and the backend answers duplicate:true without
    // re-applying, then the batch clears. That is the point of the id.
    try {
      await this.state.storage.put("s", st);
    } catch {
      await this.state.storage.setAlarm(Date.now() + 5 * 60000).catch(() => {});
    }
  }
}

// ---------- key-directory sync (cron) ----------
export async function syncKeys(env) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "GET", "/internal/gateway/keys");
  const r = await fetch(`${env.ORIGIN_URL}/internal/gateway/keys`, {
    headers: { "X-Gateway-Ts": ts, "X-Gateway-Sig": sig },
    signal: originSignal(60000),
  });
  if (!r.ok) throw new Error(`keys origin ${r.status}`);
  const { keys } = await r.json();
  const manifest = (await env.KEYS.get("meta:manifest", "json")) || {};
  const { puts, deletes, nextManifest } = await diffKeys(manifest, keys);
  // Deletes first: revocation must propagate even if a put then fails
  // (e.g. KV write quota) — puts-first left revoked keys active at edge.
  for (const id of deletes) await env.KEYS.delete(`key:${id}`);
  for (const p of puts) await env.KEYS.put(`key:${p.id}`, JSON.stringify(p.rec));
  if (puts.length || deletes.length) await env.KEYS.put("meta:manifest", JSON.stringify(nextManifest));
  await env.KEYS.put("meta:lastSync", String(Date.now()));
  return { total: keys.length, puts: puts.length, deletes: deletes.length };
}

// ---------- main fetch ----------
export default {
  async scheduled(_event, env, ctx) {
    // Backend unreachable => keep the previous directory (existing keys keep
    // working, new/revoked keys apply at the next successful sync). Auth is
    // never bypassed on sync failure.
    ctx.waitUntil(syncKeys(env).catch((e) => console.error("key sync failed", e.message)));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/v1/")) return json({ error: "not found" }, 404);
    if (path === "/v1/gateway-health") {
      const last = Number((await env.KEYS.get("meta:lastSync")) || 0);
      return json({ ok: true, keySyncAgeSec: last ? Math.floor((Date.now() - last) / 1000) : null,
                    snapshotAgeSec: snapMem ? Math.floor((Date.now() - snapMem.at) / 1000) : null });
    }
    if (path === "/v1/plans" && request.method === "GET") return proxy(env, request, url, { cacheTtlSec: 300 });
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405);

    // --- auth (every request, never cached) ---
    const key = request.headers.get("x-api-key") || "";
    if (!KEY_RE.test(key)) return json({ error: "missing or invalid x-api-key" }, 401);
    const keyId = await keyIdFor(env.GATEWAY_SECRET, key);
    const rec = await env.KEYS.get(`key:${keyId}`, "json", { cacheTtl: 60 });
    if (!recordUsable(rec, Date.now()))
      return json({ error: "key not active (pending, expired or disabled)" }, 401);

    // --- scope pre-check for single-symbol routes (before any cache) ---
    const priceM = path.match(/^\/v1\/price\/([^/]+)$/);
    const chartM = path.match(/^\/v1\/chart\/([^/]+)$/);
    const sym = (priceM || chartM)?.[1]?.toUpperCase();

    // --- limit / credit debit (exact, per key) ---
    const route = priceM ? "price" : chartM ? "chart" : path.slice(4);
    const cost = rec.costs?.[route] ?? rec.costs?.default ?? 1;
    const stub = env.LIMITER.get(env.LIMITER.idFromName(keyId));
    const limRes = await stub.fetch("https://limiter/check", {
      method: "POST", body: JSON.stringify({ cost, limits: rec.limits, rec }),
    });
    const lim = await limRes.json();
    const rateHeaders = {
      "X-Plan": rec.planName || rec.plan,
      "X-RateLimit-Limit-Day": String(rec.limits?.daily ?? ""),
      "X-RateLimit-Remaining-Day": String(lim.remainingDay ?? ""),
    };
    if (!lim.ok) {
      const msg = lim.reason === "minute"
        ? `rate limit: ${rec.limits.perMin} requests per minute on the ${rec.planName || rec.plan} plan`
        : lim.reason === "month"
          ? `monthly limit of ${rec.limits.monthly} requests reached on the ${rec.planName || rec.plan} plan`
          : `daily limit of ${rec.limits.daily} requests reached on the ${rec.planName || rec.plan} plan`;
      return json({ error: msg }, 429, rateHeaders);
    }
    // Note: a 304 below still debits (declared policy — polling is usage).

    const freshnessMs = Math.max(10, rec.freshnessSec || 60) * 1000;
    const snapshotRoutes = ["/v1/overview", "/v1/rates", "/v1/currencies", "/v1/symbols"];
    const plainPrice = priceM && !url.searchParams.get("unit") && !url.searchParams.get("currency");

    if (snapshotRoutes.includes(path) || plainPrice) {
      let snap;
      try { snap = await getSnapshot(env, Math.min(Number(env.SNAPSHOT_TTL_SEC || 60) * 1000, freshnessMs)); }
      catch { return json({ error: "snapshot unavailable" }, 503, rateHeaders); }
      let bodyObj;
      if (path === "/v1/overview") bodyObj = overviewFor(snap.data, rec);
      else if (path === "/v1/symbols") bodyObj = symbolsFor(snap.data, rec);
      else if (plainPrice) {
        const cat = catalogEntry(snap.data, sym);
        if (cat && !inScope(rec.scopes, cat))
          return json({ error: "symbol not included in your key scope" }, 403, rateHeaders);
        const p = priceFor(snap.data, sym);
        if (!p.body) return json({ error: p.error }, p.status, rateHeaders);
        bodyObj = p.body;
      } else { // rates / currencies
        if (!snap.data.rates?.updated) return json({ error: "rates not ready" }, 503, rateHeaders);
        bodyObj = snap.data.rates;
      }
      const bodyText = JSON.stringify(bodyObj);
      const etag = await etagFor(bodyText);
      const headers = { ...rateHeaders, ETag: etag, "Cache-Control": `private, max-age=${rec.freshnessSec || 60}`,
                        ...(snap.stale ? { "X-Gateway-Stale": "1" } : {}) };
      if (etagMatches(request.headers.get("if-none-match"), etag))
        return new Response(null, { status: 304, headers: { ...headers, "X-Gateway": "edge" } });
      return new Response(bodyText, { headers: { "Content-Type": "application/json; charset=utf-8", "X-Gateway": "edge", ...headers } });
    }

    if (path === "/v1/usage") {
      const peek = await (await stub.fetch("https://limiter/peek")).json();
      return json({ plan: rec.plan, scopes: rec.scopes, usedToday: peek.usedDay,
                    dailyLimit: rec.limits?.daily ?? null, usedThisMonth: peek.usedMonth,
                    monthlyLimit: rec.limits?.monthly ?? null, perMinute: rec.limits?.perMin ?? null,
                    expiresAt: rec.expiresAt || null }, 200, rateHeaders);
    }

    if (chartM) {
      // Scope needs the catalog: one snapshot read (usually memory-warm).
      let snap;
      try { snap = await getSnapshot(env, Number(env.SNAPSHOT_TTL_SEC || 60) * 1000); }
      catch { return json({ error: "snapshot unavailable" }, 503, rateHeaders); }
      const cat = catalogEntry(snap.data, sym);
      if (!cat) return json({ error: "unknown symbol" }, 404, rateHeaders);
      if (!inScope(rec.scopes, cat))
        return json({ error: "symbol not included in your key scope" }, 403, rateHeaders);
      const r = await proxy(env, request, url, { cacheTtlSec: 300 });
      for (const [k, v] of Object.entries(rateHeaders)) r.headers.set(k, v);
      return r;
    }

    // /v1/local*, price with unit/currency, future endpoints: authenticated
    // and debited at the edge, answered by the origin (its snapshot cache
    // dedups identical queries there).
    const r = await proxy(env, request, url);
    for (const [k, v] of Object.entries(rateHeaders)) r.headers.set(k, v);
    return r;
  },
};
