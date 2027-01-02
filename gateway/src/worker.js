// Radar Price API gateway — Cloudflare Worker in front of api.radarprice.org/v1/* + /mcp
//
// Render (free, permanent) collects prices and PUSHES one bundled snapshot
// to R2 every ~15s; this Worker only distributes: auth from the KV key
// directory, exact per-key credit counters in a Durable Object, scope
// filtering, and the shared snapshot from R2 (isolate-cached). Origin
// fallback snapshot fetch exists only until the R2 binding is configured.
// Credit parity with origin requireKey: overview=25, chart/local=10,
// symbols=5, rates=2, single=1 (grandfathered 1/request), charged ONLY
// on delivered success (2xx/304) via reserve -> commit/release, plus
// monthly bandwidth (response bytes) cap. See README.md / DEPLOY-AR.md.
import { KEY_RE, keyIdFor, legacyKeyIdFor, signInternal, inScope, recordUsable } from "./auth.js";
import { emptyState, seed, check, reserve, commit, release, normalizePending,
  beginFlush, completeFlush, validInflight } from "./ratelimit.js";
import { overviewFor, priceFor, symbolsFor, etagFor, etagMatches, catalogEntry,
  validateSnapshot, isNewerSnapshot, snapshotPointerKey } from "./snapshot.js";
import { CREDIT_COSTS, costForRecord } from "./credits.js";
import { diffKeys } from "./sync.js";

const API_DOCS_URL = "https://radarprice.org/en/developers/";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,x-api-key",
  "Access-Control-Expose-Headers":
    "ETag,X-Plan,X-Credits-Cost,X-RateLimit-Limit-Day,X-RateLimit-Remaining-Day," +
    "X-RateLimit-Limit-Month,X-RateLimit-Remaining-Month,X-Bandwidth-Limit-Month," +
    "X-Bandwidth-Remaining-Month,X-Gateway,X-Gateway-Stale,X-Snapshot-Age",
  "Access-Control-Max-Age": "86400",
};
const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Gateway": "edge", ...CORS, ...extra } });
const unauthorized = (code, error) => json({ error, code, docs: API_DOCS_URL }, 401);

const originSignal = (ms) =>
  typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;

// ---------- budget guardrails + telemetry (100k/day account ceiling) ----------
// Workers+Pages Functions share 100,000 req/day account-wide; operating
// budget for /v1 is 80k (audit 10 §4.2). A global counter would itself
// burn DO/KV quota per request, so guardrails are: per-IP miss/credit
// limits in-isolate, negative-key cache, KV-free health, cached plans,
// and structured telemetry counters logged at 50/80/95% of the operating
// budget (per-isolate view; owner WAF rate-limit rule is the global
// backstop — DEPLOY-AR.md). Health exposes the isolate counters.
const budget = { day: "", n: 0, authFail: 0, charged: 0, stale: 0, logged: new Set() };
function countRequest(env) {
  const day = new Date().toISOString().slice(0, 10);
  if (budget.day !== day) { budget.day = day; budget.n = 0; budget.authFail = 0; budget.charged = 0; budget.stale = 0; budget.logged.clear(); }
  budget.n++;
  const cap = Number(env.DAILY_REQUEST_BUDGET || 80000);
  for (const pct of [50, 80, 95]) {
    if (budget.n >= (cap * pct) / 100 && !budget.logged.has(pct)) {
      budget.logged.add(pct);
      console.log(JSON.stringify({ event: "gateway_budget", pct, isolateRequestsToday: budget.n, operatingBudget: cap }));
    }
  }
}
// Per-IP windows (isolate-local, bounded): unknown-key spray + aggregate
// credit ceiling mirroring origin max(300, 3x perMin).
const ipMiss = new Map(), ipCredits = new Map();
function ipWindow(map, ip, now, add, cap) {
  let e = map.get(ip);
  if (!e || now - e.t >= 60000) { e = { t: now, n: 0 }; if (map.size > 50000) map.clear(); map.set(ip, e); }
  if (add > 0 && e.n + add > cap) return false;
  // Refunds (add<0) clamp at 0: a refund landing in a fresh window
  // used to drive the count negative, granting extra credits/IP.
  e.n = Math.max(0, e.n + add); return true;
}
// Negative key cache: well-formed unknown keys answer 401 for 60s
// without a KV read (null KV reads are billed against 100k/day).
const negCache = new Map();
const negHit = (id, now) => { const t = negCache.get(id); return t && now - t < 60000; };
const negPut = (id, now) => { if (negCache.size > 2000) negCache.clear(); negCache.set(id, now); };

// ---------- shared snapshot: R2 push target, isolate + Cache API ----------
let snapMem = null; // {at, data} data = validateSnapshot() output
let snapInflight = null;
let lastSyncAt = 0;
const staleMaxMs = (env) => Number(env.STALE_MAX_SEC || 21600) * 1000; // 6h policy

/** Read one R2 object as text. Epoch objects are stored gzip-encoded
 *  (snapshot-push.js); the R2 binding returns the stored bytes as-is
 *  (no content-encoding negotiation like the public custom domain), so
 *  gunzip by magic bytes when needed. */
async function r2Text(obj) {
  if (typeof obj.arrayBuffer !== "function") return obj.text();
  const buf = await obj.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream === "function") {
    const stream = new Response(buf).body.pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  return new TextDecoder().decode(bytes);
}

async function fetchSnapshot(env) {
  const r2 = env.SNAPSHOT || env.SNAPSHOT_R2;
  if (r2) {
    const keys = [env.SNAPSHOT_KEY || "snapshot/latest.json", "snapshot/latest.json", "latest.json"];
    let lastErr = null;
    for (const key of [...new Set(keys)]) {
      try {
        const obj = await r2.get(key);
        if (!obj) continue;
        let text = await r2Text(obj);
        let doc = JSON.parse(text);
        // latest.json is a tiny POINTER {seq, key, ...}, not the full
        // document (Phase 13 slice 6): follow it one hop to the
        // immutable epoch object. A pointer-to-pointer is corrupt.
        const epochKey = snapshotPointerKey(doc);
        if (epochKey) {
          const epochObj = await r2.get(epochKey);
          if (!epochObj) throw new Error("corrupt snapshot in R2: epoch object missing");
          text = await r2Text(epochObj);
          const epochDoc = JSON.parse(text);
          if (snapshotPointerKey(epochDoc)) throw new Error("corrupt snapshot in R2: pointer chain");
          if (doc.seq != null && epochDoc?.seq != null && Number(epochDoc.seq) !== Number(doc.seq))
            throw new Error("corrupt snapshot in R2: pointer/epoch seq mismatch");
          doc = epochDoc;
        }
        const data = validateSnapshot(doc, text.length);
        if (!data) throw new Error("corrupt snapshot in R2"); // fail-closed
        return data;
      } catch (e) { lastErr = e; if (/corrupt|JSON/.test(e.message)) throw e; }
    }
    throw lastErr || new Error("snapshot object missing in R2");
  }
  // Pre-R2 fallback: signed origin snapshot (fetch-through). Removed by
  // configuring the R2 binding; per-colo pull does NOT scale on Render
  // free egress (audit 10 §1.3) and must not be the steady state.
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "GET", "/internal/gateway/snapshot");
  const r = await fetch(`${env.ORIGIN_URL}/internal/gateway/snapshot`, {
    headers: { "X-Gateway-Ts": ts, "X-Gateway-Sig": sig }, signal: originSignal(15000),
  });
  if (!r.ok) throw new Error(`snapshot origin ${r.status}`);
  const text = await r.text();
  const data = validateSnapshot(JSON.parse(text), text.length);
  if (!data) throw new Error("corrupt snapshot from origin");
  return data;
}

async function getSnapshot(env, maxAgeMs) {
  const now = Date.now();
  if (snapMem && now - snapMem.at <= maxAgeMs)
    return { ...snapMem, stale: now - snapMem.data.updatedMs > staleMaxMs(env) };
  if (!snapInflight) {
    snapInflight = (async () => {
      try {
        const cache = globalThis.caches?.default;
        const cacheKey = new Request("https://gateway.internal/snapshot/v2");
        if (cache && snapMem == null) {
          const hit = await cache.match(cacheKey).catch(() => null);
          if (hit) {
            const at = Number(hit.headers.get("X-Snapshot-At") || 0);
            const data = validateSnapshot(await hit.json().catch(() => null));
            if (data) snapMem = { at, data };
            if (snapMem && now - at <= maxAgeMs) return snapMem;
          }
        }
        const data = await fetchSnapshot(env);
        // Replay/rollback rejection: never replace with an older seq/updated.
        if (snapMem && !isNewerSnapshot(data, snapMem.data))
          throw new Error("snapshot rollback rejected");
        snapMem = { at: Date.now(), data };
        if (cache) {
          const { catalogBySym, ...serial } = data;
          await cache.put(cacheKey, new Response(JSON.stringify(serial), {
            headers: { "Cache-Control": `s-maxage=${staleMaxMs(env) / 1000}`,
              "X-Snapshot-At": String(snapMem.at), "Content-Type": "application/json" },
          })).catch(() => {});
        }
        return snapMem;
      } finally { snapInflight = null; }
    })();
  }
  try {
    const fresh = await snapInflight;
    return { ...fresh, stale: Date.now() - fresh.data.updatedMs > staleMaxMs(env) };
  } catch (e) {
    // Stale-if-error with declared age, up to the 6h policy ceiling;
    // beyond it an honest 503 beats an ancient price.
    if (snapMem && Date.now() - snapMem.data.updatedMs <= staleMaxMs(env)) {
      budget.stale++;
      return { ...snapMem, stale: true };
    }
    throw e;
  }
}

// ---------- origin proxy (chart/local/conversions/future) ----------
async function proxy(env, request, url, { cacheTtlSec = 0, bodyText = null, cacheScope = "" } = {}) {
  const cache = globalThis.caches?.default;
  // The cache key MUST carry the caller's scope fingerprint: /v1/local
  // (list) is scope-filtered at origin and /v1/price/:sym?unit= is
  // scope-checked only at origin, so a pathname-only key replayed one
  // key's scoped 200 body to another key — including out-of-scope keys
  // that origin would have answered 403.
  const cacheKey = cacheTtlSec && cache
    ? new Request(`https://gateway.internal/proxy${url.pathname}${url.search}${url.search ? "&" : "?"}__scopes=${encodeURIComponent(cacheScope)}`) : null;
  if (cacheKey) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit) { const out = new Response(hit.body, hit); for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v); return out; }
  }
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "PROXY", url.pathname);
  const headers = new Headers(request.headers);
  for (const h of ["host", "cookie", "cf-connecting-ip", "cf-ipcountry", "x-forwarded-for"]) headers.delete(h);
  headers.set("X-Gateway-Ts", ts);
  headers.set("X-Gateway-Proxy-Sig", sig); // origin skips double-counting
  let r;
  try {
    r = await fetch(`${env.ORIGIN_URL}${url.pathname}${url.search}`, {
      method: bodyText == null ? "GET" : request.method, headers,
      body: bodyText == null ? undefined : bodyText, signal: originSignal(15000),
    });
  } catch { return json({ error: "upstream unavailable" }, 502); }
  // Buffer JSON bodies so bandwidth bytes are exact and cacheable.
  const buf = await r.arrayBuffer().catch(() => new ArrayBuffer(0));
  const out = new Response(buf, { status: r.status, headers: r.headers });
  out.headers.set("X-Gateway", "edge-proxy");
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  out.headers.delete("set-cookie");
  if (cacheKey && r.ok) {
    const stored = new Response(buf, { status: r.status, headers: out.headers });
    stored.headers.set("Cache-Control", `s-maxage=${cacheTtlSec}`);
    await cache.put(cacheKey, stored).catch(() => {});
  }
  return out;
}

// ---------- per-key exact limiter (Durable Object) ----------
async function ensureAlarm(storage, at) {
  // Never postpone: only set when absent or later than the wanted time.
  // (Resetting +5min on every request meant a continuously active key
  // never flushed usage to the backend.)
  try {
    const existing = typeof storage.getAlarm === "function" ? await storage.getAlarm() : null;
    if (!existing || existing > at) await storage.setAlarm(at);
  } catch { /* alarm is retry machinery; next commit re-ensures */ }
}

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
      normalizePending(st);
      return json({ usedDay: st.day.n, usedMonth: st.month.n, usedBytesMonth: st.bytesMonth?.n || 0,
        day: st.day.date, month: st.month.ym });
    }
    const body = await request.json();
    if (url.pathname === "/commit" || url.pathname === "/release") {
      const res = url.pathname === "/commit"
        ? commit(st, { id: body.id, bytes: body.bytes, nowMs: Date.now() })
        : release(st, { id: body.id });
      await this.state.storage.put("s", st);
      if (url.pathname === "/commit" && res.ok)
        await ensureAlarm(this.state.storage, Date.now() + 5 * 60000);
      return json(res);
    }
    const { cost, limits, rec } = body;
    seed(st, rec, Date.now());
    st.clientId = rec.clientId ?? st.clientId ?? null;
    this.clientId = st.clientId;
    const res = url.pathname === "/reserve"
      ? reserve(st, { id: body.id, cost, limits, nowMs: Date.now() })
      : check(st, { cost, limits, nowMs: Date.now() }); // legacy immediate
    await this.state.storage.put("s", st);
    if (res.ok && url.pathname !== "/reserve")
      await ensureAlarm(this.state.storage, Date.now() + 5 * 60000);
    return json(res, res.ok ? 200 : 429);
  }
  async alarm() {
    const st = await this.load();
    normalizePending(st);
    if (!validInflight(st.inflight) && !Object.keys(st.pending).length && !st.inflight) return;
    const clientId = (validInflight(st.inflight) ? st.inflight.clientId : null)
      ?? st.clientId ?? this.clientId ?? null;
    if (!clientId) return;
    st.clientId = st.clientId ?? clientId;
    const batch = beginFlush(st, clientId, () => crypto.randomUUID());
    if (!batch) return;
    try { await this.state.storage.put("s", st); }
    catch { await ensureAlarm(this.state.storage, Date.now() + 5 * 60000); return; }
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
      completeFlush(st, batch.flushId);
      normalizePending(st);
      if (Object.keys(st.pending).length)
        await ensureAlarm(this.state.storage, Date.now() + 5 * 60000);
    } catch {
      await ensureAlarm(this.state.storage, Date.now() + 5 * 60000);
    }
    try { await this.state.storage.put("s", st); }
    catch { await ensureAlarm(this.state.storage, Date.now() + 5 * 60000); }
  }
}

// ---------- key-directory sync (cron) ----------
export async function syncKeys(env) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = await signInternal(env.GATEWAY_SECRET, ts, "GET", "/internal/gateway/keys");
  const r = await fetch(`${env.ORIGIN_URL}/internal/gateway/keys`, {
    headers: { "X-Gateway-Ts": ts, "X-Gateway-Sig": sig }, signal: originSignal(60000),
  });
  if (!r.ok) throw new Error(`keys origin ${r.status}`);
  const { keys } = await r.json();
  const manifest = (await env.KEYS.get("meta:manifest", "json")) || {};
  const { puts, deletes, nextManifest } = await diffKeys(manifest, keys);
  for (const id of deletes) await env.KEYS.delete(`key:${id}`); // revocations first
  for (const p of puts) await env.KEYS.put(`key:${p.id}`, JSON.stringify(p.rec));
  if (puts.length || deletes.length) await env.KEYS.put("meta:manifest", JSON.stringify(nextManifest));
  // meta:lastSync hourly at most: every-5-min writes burned 288 of the
  // 1,000 free KV writes/day before any key changed.
  const last = Number((await env.KEYS.get("meta:lastSync")) || 0);
  if (Date.now() - last > 3600000) await env.KEYS.put("meta:lastSync", String(Date.now()));
  lastSyncAt = Date.now();
  return { total: keys.length, puts: puts.length, deletes: deletes.length };
}

// ---------- main fetch ----------
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(syncKeys(env).catch((e) => console.error("key sync failed", e.message)));
  },

  async fetch(request, env) {
    countRequest(env);
    const url = new URL(request.url);
    const path = url.pathname;
    const head = request.method === "HEAD";
    const finish = (res) => head
      ? new Response(null, { status: res.status, headers: res.headers }) : res;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const isMcp = path === "/mcp";
    if (!path.startsWith("/v1/") && !isMcp) return finish(json({ error: "not found" }, 404));
    if (path === "/v1/gateway-health") {
      // No KV read: health must not burn the quota it reports on.
      return finish(json({ ok: true, configured: !!(env.KEYS && env.GATEWAY_SECRET),
        r2Snapshot: !!(env.SNAPSHOT || env.SNAPSHOT_R2),
        keySyncAgeSec: lastSyncAt ? Math.floor((Date.now() - lastSyncAt) / 1000) : null,
        snapshotAgeSec: snapMem ? Math.floor((Date.now() - snapMem.data.updatedMs) / 1000) : null,
        snapshotSeq: snapMem?.data.seq ?? null,
        isolateRequestsToday: budget.n, operatingBudget: Number(env.DAILY_REQUEST_BUDGET || 80000) }));
    }
    if (path === "/v1/plans" && (request.method === "GET" || head))
      return finish(await proxy(env, request, url, { cacheTtlSec: 300 }));
    // MCP is JSON-RPC over POST: edge-authenticated + credit-reserved
    // here, answered by the origin tool handlers (signed proxy, origin
    // skips double-counting). Body is read once for cost pricing.
    let mcpBodyText = null, mcpBody = null;
    if (isMcp) {
      if (request.method !== "POST")
        return finish(json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "method not allowed" } }, 405, { Allow: "POST, OPTIONS" }));
      mcpBodyText = await request.text().catch(() => "");
      if (mcpBodyText.length > 262144)
        return finish(json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "payload too large" } }, 413));
      try { mcpBody = JSON.parse(mcpBodyText); } catch { mcpBody = null; }
    } else if (request.method !== "GET" && !head)
      return finish(json({ error: "method not allowed" }, 405, { Allow: "GET, HEAD, OPTIONS" }));
    if (!env.KEYS || !env.GATEWAY_SECRET || !env.LIMITER)
      return finish(json({ error: "gateway not configured", code: "gateway_unconfigured", docs: API_DOCS_URL }, 503));

    // --- auth from KV key directory (never bypassed) ---
    const key = request.headers.get("x-api-key") || "";
    if (!KEY_RE.test(key)) { budget.authFail++; return finish(unauthorized("missing_or_invalid_api_key", "missing or invalid x-api-key")); }
    const now = Date.now();
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const keyId = await keyIdFor(env.GATEWAY_SECRET, key);
    if (negHit(keyId, now)) { budget.authFail++; return finish(unauthorized("api_key_not_active", "key not active (pending, expired or disabled)")); }
    let rec = await env.KEYS.get(`key:${keyId}`, "json", { cacheTtl: 60 });
    if (!rec) { // pre-Phase-10 KV ids (plaintext-derived) until first sync
      const legacyId = await legacyKeyIdFor(env.GATEWAY_SECRET, key);
      if (legacyId !== keyId) rec = await env.KEYS.get(`key:${legacyId}`, "json", { cacheTtl: 60 });
    }
    if (!recordUsable(rec, now)) {
      budget.authFail++;
      if (!rec) {
        if (!ipWindow(ipMiss, ip, now, 1, 600))
          return finish(json({ error: "too many requests" }, 429));
        negPut(keyId, now);
      }
      return finish(unauthorized("api_key_not_active", "key not active (pending, expired or disabled)"));
    }

    // A synced record with non-array scopes (corrupt KV row): a string
    // "all" would substring-match .includes() on the local route and
    // grant country scope. Deny-by-default shape, like inScope.
    if (!Array.isArray(rec.scopes)) rec = { ...rec, scopes: [] };
    // Canonical scope case (mirror of plans.js normalizeScopes): rows
    // synced before ingestion normalised could carry "cc:eg", which the
    // cc:EG checks below could never match.
    rec = { ...rec, scopes: rec.scopes.map((x) => typeof x !== "string" ? x
      : x.toLowerCase() === "all" ? "all"
      : /^cc:/i.test(x) ? "cc:" + x.slice(3).toUpperCase()
      : /^sym:/i.test(x) ? "sym:" + x.slice(4).toUpperCase()
      : /^kind:/i.test(x) ? "kind:" + x.slice(5).toLowerCase() : x) };
    const priceM = path.match(/^\/v1\/price\/([^/]+)$/);
    const chartM = path.match(/^\/v1\/chart\/([^/]+)$/);
    const sym = (priceM || chartM)?.[1]?.toUpperCase();
    // Local scope pre-check (no snapshot needed): plan + country scope.
    const localM = path.match(/^\/v1\/local(?:\/([^/]+))?/);
    if (localM) {
      if (rec.plan !== "local") return finish(json({ error: "local data needs the Local plan" }, 403));
      const cc = localM[1]?.toUpperCase();
      if (cc && !(rec.scopes || []).includes("all") && !(rec.scopes || []).includes(`cc:${cc}`))
        return finish(json({ error: `${cc} is not included in your key scope` }, 403));
    }

    // --- reserve credits (commit only on delivered success) ---
    const cost = costForRecord(rec, path, mcpBody);
    const ipCap = Math.max(300, (rec.limits?.perMin || 0) * 3);
    if (!ipWindow(ipCredits, ip, now, cost, ipCap))
      return finish(json({ error: `rate limit: ${ipCap} credits per minute per IP address`, limitScope: "ip-minute" }, 429));
    const stub = env.LIMITER.get(env.LIMITER.idFromName(keyId));
    const reservationId = crypto.randomUUID();
    const limRes = await stub.fetch("https://limiter/reserve", {
      method: "POST", body: JSON.stringify({ id: reservationId, cost, limits: rec.limits, rec }),
    });
    const lim = await limRes.json();
    const bwCap = rec.limits?.bandwidthMB ? rec.limits.bandwidthMB * 1024 * 1024 : null;
    const rateHeaders = {
      "X-Plan": rec.planName || rec.plan, "X-Credits-Cost": String(cost),
      "X-RateLimit-Limit-Day": String(rec.limits?.daily ?? ""),
      "X-RateLimit-Remaining-Day": String(lim.remainingDay ?? ""),
      "X-RateLimit-Limit-Month": String(rec.limits?.monthly ?? ""),
      "X-RateLimit-Remaining-Month": String(lim.remainingMonth ?? ""),
      ...(bwCap ? { "X-Bandwidth-Limit-Month": String(bwCap),
        "X-Bandwidth-Remaining-Month": String(Math.max(0, bwCap - (lim.usedBytesMonth || 0))) } : {}),
    };
    if (!lim.ok) {
      ipWindow(ipCredits, ip, now, -cost, ipCap);
      const planName = rec.planName || rec.plan;
      const msg = lim.reason === "minute"
        ? `rate limit: ${rec.limits.perMin} credits per minute on the ${planName} plan (this call costs ${cost})`
        : lim.reason === "month"
          ? `monthly limit of ${rec.limits.monthly} credits reached on the ${planName} plan`
          : lim.reason === "bandwidth"
            ? `monthly fair-use bandwidth limit of ${rec.limits.bandwidthMB} MB reached on the ${planName} plan`
            : `daily burst limit of ${rec.limits.daily} credits reached on the ${planName} plan`;
      const scope = { minute: "minute", month: "month", bandwidth: "bandwidth", day: "day" }[lim.reason] || "day";
      return finish(json({ error: msg, limitScope: scope }, 429, rateHeaders));
    }

    let response;
    try {
      response = await serve(env, request, url, { rec, stub, sym, priceM, chartM, rateHeaders, lim, cost, mcpBodyText });
    } catch {
      response = json({ error: "gateway error" }, 502, rateHeaders);
    }
    let success = (response.status >= 200 && response.status < 300) || response.status === 304;
    // MCP notifications are fire-and-forget protocol traffic: origin
    // flags them apiNoCharge (202, no body), but the 202 read as a
    // delivered success here and debited 1 credit per notification —
    // gateway/origin credit parity break (post-962 audit).
    if (success && isMcp && typeof mcpBody?.method === "string" &&
        mcpBody.method.startsWith("notifications/")) success = false;
    if (success && isMcp) {
      try { const j = await response.clone().json(); if (j && j.error) success = false; } catch { /* non-JSON: status decides */ }
    }
    if (success) {
      const bytes = Number(response.headers.get("content-length")) ||
        (head || response.status === 304 ? 0 : (await response.clone().arrayBuffer().catch(() => new ArrayBuffer(0))).byteLength);
      budget.charged += cost;
      await stub.fetch("https://limiter/commit", {
        method: "POST", body: JSON.stringify({ id: reservationId, bytes }),
      }).catch(() => {});
    } else {
      ipWindow(ipCredits, ip, now, -cost, ipCap);
      await stub.fetch("https://limiter/release", {
        method: "POST", body: JSON.stringify({ id: reservationId }),
      }).catch(() => {});
    }
    return finish(response);
  },
};

async function serve(env, request, url, { rec, stub, sym, priceM, chartM, rateHeaders, lim, cost, mcpBodyText = null }) {
  const path = url.pathname;
  const freshnessMs = Math.max(10, rec.freshnessSec || 60) * 1000;
  const ttlMs = Math.min(Number(env.SNAPSHOT_TTL_SEC || 15) * 1000, freshnessMs);
  const snapshotRoutes = ["/v1/overview", "/v1/rates", "/v1/currencies", "/v1/symbols"];
  const plainPrice = priceM && !url.searchParams.get("unit") && !url.searchParams.get("currency");

  if (path === "/mcp") {
    const r = await proxy(env, request, url, { bodyText: mcpBodyText ?? "" });
    for (const [k, v] of Object.entries(rateHeaders)) r.headers.set(k, v);
    return r;
  }
  if (path === "/v1/usage") {
    const peek = await (await stub.fetch("https://limiter/peek")).json();
    return json({ plan: rec.plan, scopes: rec.scopes, unit: "credits",
      creditCosts: rec.costs && typeof rec.costs === "object" ? rec.costs : CREDIT_COSTS,
      grandfathered: !!rec.grandfathered,
      usedToday: peek.usedDay + cost, dailyBurstLimit: rec.limits?.daily ?? null,
      usedThisMonth: peek.usedMonth + cost, monthlyLimit: rec.limits?.monthly ?? null,
      perMinute: rec.limits?.perMin ?? null,
      bandwidthUsedBytesThisMonth: peek.usedBytesMonth || 0,
      bandwidthLimitMB: rec.limits?.bandwidthMB ?? null,
      expiresAt: rec.expiresAt || null }, 200, rateHeaders);
  }

  if (snapshotRoutes.includes(path) || plainPrice || chartM) {
    let snap;
    try { snap = await getSnapshot(env, chartM ? Number(env.SNAPSHOT_TTL_SEC || 15) * 1000 : ttlMs); }
    catch { return json({ error: "snapshot unavailable" }, 503, rateHeaders); }
    const ageSec = Math.max(0, Math.floor((Date.now() - snap.data.updatedMs) / 1000));
    const snapHeaders = { "X-Snapshot-Age": String(ageSec),
      ...(snap.stale ? { "X-Gateway-Stale": "1", Warning: `110 - "snapshot ${ageSec}s old"` } : {}) };
    if (chartM) {
      const cat = catalogEntry(snap.data, sym);
      if (!cat) return json({ error: "unknown symbol" }, 404, rateHeaders);
      if (!inScope(rec.scopes, cat))
        return json({ error: "symbol not included in your key scope" }, 403, rateHeaders);
      const r = await proxy(env, request, url, { cacheTtlSec: 300 });
      for (const [k, v] of Object.entries({ ...rateHeaders, ...snapHeaders })) r.headers.set(k, v);
      return r;
    }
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
    } else {
      if (!snap.data.rates?.updated) return json({ error: "rates not ready" }, 503, rateHeaders);
      bodyObj = { ...snap.data.rates, source: "Radar Price" };
    }
    const bodyText = JSON.stringify(bodyObj);
    const etag = await etagFor(bodyText);
    const headers = { ...rateHeaders, ...snapHeaders, ETag: etag,
      "Cache-Control": `private, max-age=${rec.freshnessSec || 60}`,
      "Content-Length": String(new TextEncoder().encode(bodyText).length) };
    if (etagMatches(request.headers.get("if-none-match"), etag))
      return new Response(null, { status: 304, headers: { ...headers, "X-Gateway": "edge", ...CORS } });
    return new Response(bodyText, { headers: { "Content-Type": "application/json; charset=utf-8", "X-Gateway": "edge", ...CORS, ...headers } });
  }

  // local / unit-currency price / future: edge-authenticated + reserved,
  // origin-answered, edge-cached 300s where the origin snapshot-caches.
  const cacheable = path.startsWith("/v1/local") || plainPrice === false && !!priceM;
  const r = await proxy(env, request, url, { cacheTtlSec: cacheable ? 300 : 0,
    cacheScope: [...(rec.scopes || [])].sort().join(",") });
  for (const [k, v] of Object.entries(rateHeaders)) r.headers.set(k, v);
  return r;
}
