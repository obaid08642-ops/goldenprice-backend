// snapshot-push.js — Phase 4 slice A: Render (collector) pushes ONE
// bundled snapshot of every asset + FX rates to Cloudflare R2; all
// distribution (site/app/API gateway) reads from there. Collection
// stays on Render (owner law); Render stays on the FREE plan forever.
//
// Why push, never pull: per-colo pull of an ~17 KB snapshot every 60 s
// costs ~23.5 GB/mo of Render egress at 30 colos and breaks the 5 GB
// free cap at ~6 active colos (audit 10 §1.3). One central push costs
// the same regardless of visitors/subscribers/colos. Measured live
// 2026-12-31: full overview gzip = 17,228 B; this trimmed snapshot is
// smaller. Cadence 15 s ≈ ≤2.98 GB/mo at that size; the pace governor
// below backs off to 30 s / 60 s before the cap is threatened, keeping
// a ≥2% safe-side reserve of the 5 GB cap unspent, alerting at 70%.
//
// Layout in R2 (bucket dedicated to snapshots, least-privilege keys):
//   snapshot/<seq>.json   immutable epoch object, gzip-encoded JSON
//   snapshot/latest.json  tiny pointer {seq, updated, key, sha256,
//                         bytes} — written only AFTER its epoch object
//                         succeeded, so latest always names a complete
//                         snapshot and the previous epoch stays the
//                         last-good if a push dies half-way.
// Epoch objects accumulate (~17 KB × 172,800/mo at 15 s ≈ 2.9 GB/mo);
// the owner sets a bucket lifecycle rule expiring snapshot/ objects
// after 1 day (docs/snapshot-push-owner.md) — storage stays ~100 MB
// and the last-good window is a full day, far beyond any outage the
// stale-if-error policy serves.
//
// Snapshot document shape (contract with web/functions edge-fresh and
// the Phase 4 gateway): { v, seq, updated, generatedAt, items, rates,
// kinds, sig? } — kinds is the compact {SYM: kind} catalog map the
// gateway rebuilds its scope catalog from (the full [{sym,name,kind}]
// catalog exists only on the origin internal snapshot; without kinds
// "kind:"-scoped keys would fail closed on the R2 path). ~0.8 KB gz
// per push, inside the egress governor's accounting. where items is the overview item map trimmed to distribution
// fields and rates is the /api/rates document (neutral source). When
// SNAPSHOT_SIGNING_SECRET is set, sig = HMAC-SHA256 over the canonical
// JSON of the document without sig; consumers verify with
// verifySnapshotSignature() and must reject seq <= last seen
// (replay/rollback protection, audit 10 §3).
//
// Env-gated: without the R2 env below the pusher is OFF — no timer, no
// network, server behaviour byte-identical to before this slice.
//   SNAPSHOT_R2_BUCKET        bucket name (dedicated, not the video one)
//   R2_ACCESS_KEY_ID          S3 access key, bucket-scoped
//   R2_SECRET_ACCESS_KEY      S3 secret key
//   SNAPSHOT_R2_ACCOUNT_ID    Cloudflare account id (or CF_ACCOUNT_ID)
//   SNAPSHOT_R2_ENDPOINT      optional full S3 endpoint override
//   SNAPSHOT_SIGNING_SECRET   optional HMAC secret for sig
//   SNAPSHOT_PUSH             "off" = kill switch even when configured

import crypto from "node:crypto";
import zlib from "node:zlib";
import { CATALOG } from "./catalog.js";

export const SNAPSHOT_CAP_BYTES = 5e9; // Render free egress cap / month
export const SNAPSHOT_RESERVE_FRACTION = 0.02; // safe-side reserve, unspent
export const SNAPSHOT_ALERT_FRACTION = 0.7; // alert at 70% of cap
export const SNAPSHOT_CADENCES_SEC = [15, 30, 60];
const HEADER_ESTIMATE_BYTES = 512; // per PUT, same estimate as http egress
const MIN_ITEMS = 100; // implausibility floor: catalog is 157 assets
const HEARTBEAT_MS = 55_000; // push at least this often even if unchanged

const trim = (v) => String(v || "").trim();

export function snapshotPushConfig(env = process.env) {
  const bucket = trim(env.SNAPSHOT_R2_BUCKET);
  const accessKeyId = trim(env.R2_ACCESS_KEY_ID);
  const secretAccessKey = trim(env.R2_SECRET_ACCESS_KEY);
  const accountId = trim(env.SNAPSHOT_R2_ACCOUNT_ID) || trim(env.CF_ACCOUNT_ID);
  const endpoint = trim(env.SNAPSHOT_R2_ENDPOINT).replace(/\/+$/, "");
  const signingSecret = trim(env.SNAPSHOT_SIGNING_SECRET);
  const killed = trim(env.SNAPSHOT_PUSH).toLowerCase() === "off";
  const configured = !killed && !!(bucket && accessKeyId && secretAccessKey && (accountId || endpoint));
  return {
    configured, killed, bucket, accessKeyId, secretAccessKey, accountId,
    endpoint: endpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : ""),
    signingSecret,
  };
}

// Distribution fields only: perf/hi52/ath/atl/provider/validated etc.
// stay on the origin endpoints; the snapshot carries what the site
// poll, edge injection and gateway overview/price/rates serve.
const ITEM_FIELDS = ["price", "unit", "src", "t", "stale", "status", "delayStatus", "exchangeStatus", "changePct", "spark"];

export function buildSnapshot({ overview, rates, seq, now = Date.now(), signingSecret = "" } = {}) {
  const srcItems = overview?.items;
  if (!srcItems || typeof srcItems !== "object") throw new Error("snapshot: overview items missing");
  const items = {};
  for (const [sym, it] of Object.entries(srcItems)) {
    if (!it || typeof it !== "object") continue;
    const out = {};
    for (const f of ITEM_FIELDS) if (it[f] !== undefined) out[f] = it[f];
    items[sym] = out;
  }
  const count = Object.keys(items).length;
  if (count < MIN_ITEMS) throw new Error(`snapshot: implausible item count ${count}`);
  if (!(typeof items.GOLD?.price === "number" && items.GOLD.price > 0))
    throw new Error("snapshot: GOLD price missing/implausible — refusing to publish");
  const doc = {
    v: 1,
    seq,
    updated: typeof overview.updated === "number" ? overview.updated : now,
    generatedAt: now,
    items,
    rates: rates && typeof rates === "object"
      ? { base: rates.base || "USD", rates: rates.rates || {}, updated: rates.updated || 0, source: "Radar Price" }
      : { base: "USD", rates: {}, updated: 0, source: "Radar Price" },
    kinds: Object.fromEntries(CATALOG.map((c) => [c.sym, c.kind])),
  };
  if (signingSecret) doc.sig = signSnapshot(doc, signingSecret);
  return doc;
}

export function signSnapshot(doc, secret) {
  const { sig, ...unsigned } = doc;
  return crypto.createHmac("sha256", secret).update(JSON.stringify(unsigned)).digest("hex");
}

export function verifySnapshotSignature(doc, secret) {
  if (!doc || typeof doc.sig !== "string" || !secret) return false;
  const expected = Buffer.from(signSnapshot(doc, secret), "hex");
  const got = Buffer.from(doc.sig, "hex");
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

/** Pace governor: choose cadence from egress pace. projectedBytes is
 *  the month-end projection of ALL Render egress (EgressGuard), bytes
 *  is month-to-date. 15 s while projection fits inside the usable cap
 *  (cap minus 2% reserve) with headroom; 30 s as it approaches; 60 s
 *  past it or when month-to-date burn is far ahead of the calendar. */
export function chooseCadenceSec({ projectedBytes = 0, bytes = 0, now = new Date(), capBytes = SNAPSHOT_CAP_BYTES } = {}) {
  // NaN figures made every comparison below false and chose the FASTEST
  // cadence — the exact opposite of egress safety. Unknown burn = slow.
  if (!Number.isFinite(projectedBytes) || !Number.isFinite(bytes) ||
      !Number.isFinite(capBytes) || capBytes <= 0) return 60;
  const usable = capBytes * (1 - SNAPSHOT_RESERVE_FRACTION);
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const monthFraction = Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
  const burned = capBytes > 0 ? bytes / capBytes : 0;
  if (projectedBytes > usable || (burned > 0.85 && monthFraction < 0.85)) return 60;
  if (projectedBytes > usable * 0.85 || (burned > SNAPSHOT_ALERT_FRACTION && monthFraction < SNAPSHOT_ALERT_FRACTION)) return 30;
  return 15;
}

export function egressAlert({ projectedBytes = 0, bytes = 0, capBytes = SNAPSHOT_CAP_BYTES } = {}) {
  return bytes >= capBytes * SNAPSHOT_ALERT_FRACTION || projectedBytes >= capBytes * SNAPSHOT_ALERT_FRACTION;
}

// ---- SigV4 (S3, region "auto" for R2) ----
const sha256Hex = (data) => crypto.createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => crypto.createHmac("sha256", key).update(data).digest();

export function signS3Put({ cfg, key, body, contentType, contentEncoding, cacheControl, now = new Date() }) {
  const url = new URL(`${cfg.endpoint}/${cfg.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const headers = {
    "cache-control": cacheControl,
    "content-type": contentType,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentEncoding) headers["content-encoding"] = contentEncoding;
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers).sort().map((h) => `${h}:${headers[h]}\n`).join("");
  const canonicalRequest = ["PUT", url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, "auto");
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return {
    url: url.toString(),
    headers: {
      ...headers,
      Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class SnapshotPusher {
  /** deps: getOverview() -> overview body, getRates() -> rates doc,
   *  egressStatus() -> {bytes, projectedBytes, capBytes} (EgressGuard),
   *  onEgress(bytes, kind) accounting sink, fetchImpl, now, log. */
  constructor({ cfg, getOverview, getRates, egressStatus, onEgress, fetchImpl, now, log = console, random = Math.random } = {}) {
    this.cfg = cfg;
    this.getOverview = getOverview;
    this.getRates = getRates;
    this.egressStatus = egressStatus || (() => ({}));
    this.onEgress = onEgress || (() => {});
    this.fetchImpl = fetchImpl || fetch;
    this.now = now || (() => Date.now());
    this.log = log;
    this.random = random;
    this.seq = 0;
    this.cadenceSec = 15;
    this.pushes = 0;
    this.failures = 0;
    this.skippedUnchanged = 0;
    this.bytesMonth = 0;
    this.pushesMonth = 0;
    this.bytesMonthKey = null;
    this.lastPushAt = null;
    this.lastSuccessAt = null;
    this.lastError = null;
    this.lastGood = null; // {seq, updated, key, sha256, bytes, at}
    this.lastHash = null;
    this.alertedMonth = null;
    this.running = false;
    this.timer = null;
    this.stopped = true;
  }

  async putWithRetry(key, body, opts) {
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(Math.min(4000, 1000 * 2 ** (attempt - 1)) + Math.floor(this.random() * 250));
      const { url, headers } = signS3Put({ cfg: this.cfg, key, body, now: new Date(this.now()), ...opts });
      // Every attempt is real egress, success or not — account it.
      this.account(body.length + HEADER_ESTIMATE_BYTES);
      try {
        const res = await this.fetchImpl(url, {
          method: "PUT", headers, body,
          signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
        });
        try { res?.body?.cancel?.()?.catch?.(() => {}); } catch {}
        if (res.ok) return;
        const err = new Error(`R2 PUT ${key} -> HTTP ${res.status}`);
        err.status = res.status;
        if (res.status !== 429 && res.status < 500) throw err; // 4xx: retrying cannot help
        lastErr = err;
      } catch (e) {
        if (e.status && e.status !== 429 && e.status < 500) throw e;
        lastErr = e;
      }
    }
    throw lastErr || new Error(`R2 PUT ${key} failed`);
  }

  account(bytes) {
    const monthKey = new Date(this.now()).toISOString().slice(0, 7);
    if (monthKey !== this.bytesMonthKey) {
      this.bytesMonthKey = monthKey; this.bytesMonth = 0; this.pushesMonth = 0;
    }
    this.bytesMonth += bytes;
    try { this.onEgress(bytes, "snapshot-push"); } catch {}
  }

  /** One push cycle. Returns {pushed, skipped?, seq?, cadenceSec}. */
  async pushOnce() {
    if (!this.cfg.configured) return { pushed: false, reason: "not-configured" };
    if (this.running) return { pushed: false, reason: "in-flight" };
    this.running = true;
    try {
      const nowMs = this.now();
      const eg = this.egressStatus() || {};
      this.cadenceSec = chooseCadenceSec({
        projectedBytes: eg.projectedBytes || 0, bytes: eg.bytes || 0,
        now: new Date(nowMs), capBytes: eg.capBytes || SNAPSHOT_CAP_BYTES,
      });
      if (egressAlert({ projectedBytes: eg.projectedBytes || 0, bytes: eg.bytes || 0, capBytes: eg.capBytes || SNAPSHOT_CAP_BYTES })) {
        const monthKey = new Date(nowMs).toISOString().slice(0, 7);
        if (this.alertedMonth !== monthKey) {
          this.alertedMonth = monthKey;
          this.log.error?.(`[snapshot-push] egress at/over 70% of the 5GB free cap (bytes=${eg.bytes || 0} projected=${eg.projectedBytes || 0}) — cadence now ${this.cadenceSec}s`);
        }
      }
      const overview = await this.getOverview();
      const rates = this.getRates ? await this.getRates() : null;
      // Seq is time-based so it stays monotonic across restarts, and
      // strictly increases within a process even inside one millisecond.
      const seq = Math.max(this.seq + 1, nowMs);
      const doc = buildSnapshot({ overview, rates, seq, now: nowMs, signingSecret: this.cfg.signingSecret });
      const json = JSON.stringify(doc);
      // Content hash excludes seq/generatedAt/sig, which change every
      // cycle; it is the dedupe key and the pointer's integrity hash
      // of the price content (consumers re-hash items+rates+updated).
      const hash = sha256Hex(JSON.stringify({ updated: doc.updated, items: doc.items, rates: doc.rates }));
      // Unchanged content (weekend/holiday freeze): skip the upload,
      // but heartbeat at least every HEARTBEAT_MS so consumers can
      // tell a frozen market from a dead collector by generatedAt.
      if (hash === this.lastHash && this.lastSuccessAt && nowMs - this.lastSuccessAt < HEARTBEAT_MS) {
        this.skippedUnchanged++;
        return { pushed: false, skipped: "unchanged", cadenceSec: this.cadenceSec };
      }
      const gz = zlib.gzipSync(json, { level: 9 });
      const key = `snapshot/${seq}.json`;
      this.lastPushAt = nowMs;
      await this.putWithRetry(key, gz, {
        contentType: "application/json", contentEncoding: "gzip",
        cacheControl: "public, max-age=31536000, immutable",
      });
      const pointer = Buffer.from(JSON.stringify({
        v: 1, seq, updated: doc.updated, generatedAt: nowMs, key,
        sha256: hash, bytes: gz.length, encoding: "gzip",
      }));
      await this.putWithRetry("snapshot/latest.json", pointer, {
        contentType: "application/json",
        cacheControl: "public, max-age=0, s-maxage=10, stale-while-revalidate=30, stale-if-error=60",
      });
      this.seq = seq;
      this.lastHash = hash;
      this.lastGood = { seq, updated: doc.updated, key, sha256: hash, bytes: gz.length, at: nowMs };
      this.lastSuccessAt = nowMs;
      this.lastError = null;
      this.pushes++;
      this.pushesMonth++;
      return { pushed: true, seq, bytes: gz.length, cadenceSec: this.cadenceSec };
    } catch (e) {
      this.failures++;
      this.lastError = String(e?.message || e).slice(0, 300);
      this.log.warn?.(`[snapshot-push] push failed, last-good retained: ${this.lastError}`);
      return { pushed: false, error: this.lastError, cadenceSec: this.cadenceSec };
    } finally {
      this.running = false;
    }
  }

  start(initialDelayMs = 15_000) {
    if (!this.cfg.configured || !this.stopped) return false;
    this.stopped = false;
    const tick = async () => {
      if (this.stopped) return;
      await this.pushOnce().catch(() => {});
      if (this.stopped) return;
      this.timer = setTimeout(tick, this.cadenceSec * 1000);
      this.timer.unref?.();
    };
    this.timer = setTimeout(tick, initialDelayMs);
    this.timer.unref?.();
    return true;
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  status() {
    const eg = this.egressStatus() || {};
    const capBytes = eg.capBytes || SNAPSHOT_CAP_BYTES;
    // bytesMonth resets monthly; dividing by lifetime pushes understated
    // the average (and the month projection) after every rollover.
    const avgBytes = this.pushesMonth ? Math.round(this.bytesMonth / this.pushesMonth) : null;
    return {
      enabled: !!this.cfg.configured,
      killed: !!this.cfg.killed,
      cadenceSec: this.cadenceSec,
      seq: this.seq || null,
      pushes: this.pushes,
      failures: this.failures,
      skippedUnchanged: this.skippedUnchanged,
      bytesMonth: this.bytesMonth,
      avgPushBytes: avgBytes,
      projectedSnapshotMonthBytes: avgBytes ? Math.round(avgBytes * (30 * 24 * 3600 / this.cadenceSec)) : null,
      egressBytes: eg.bytes ?? null,
      egressProjectedBytes: eg.projectedBytes ?? null,
      egressCapBytes: capBytes,
      egressPctOfCap: eg.bytes != null ? Number((100 * eg.bytes / capBytes).toFixed(2)) : null,
      alert70: egressAlert({ projectedBytes: eg.projectedBytes || 0, bytes: eg.bytes || 0, capBytes }),
      lastPushAt: this.lastPushAt,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
      lastGood: this.lastGood,
    };
  }
}
