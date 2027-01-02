// server.js - final consolidated version
// Features:
// - SLX loop (geckoterminal / dexscreener pair / dexscreener token / coincap)
// - Silver: scrape SaudigoldPrice every 5 minutes + metals.dev every 8 hours
// - Metals: specific metals updated from metals.dev API keys (22 hours) or Yahoo fallback
// - Crypto: top 10 coins via CoinGecko + Binance WS for BTC/ETH realtime
// - 30-day daily history cache (for chart / change endpoints)
// - Admin endpoints, existing APIs preserved
// - Care to define all referenced functions to avoid ReferenceError
//
// ENV variables used:
// PORT, ADMIN_TOKEN, TWELVEDATA_KEY, ALPHAVANTAGE_KEY, EXR_HOST,
// METALS_DEV_KEY1, METALS_DEV_KEY2, METALS_DEV_API_KEY (fallback),
// SLX_BSC_TOKEN, SLX_PAIR_ADDRESS
//
// Dependencies: express, node-fetch, cheerio, ws, fs, path
// package.json should include those.

import express from "express";
import fetch from "node-fetch";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as cheerio from "cheerio";
import crypto from "node:crypto";
import { mountClients } from "./clients.js";
import { mountPrivacyRights } from "./privacy-rights.js";
import { mountAdTelemetry } from "./ad-telemetry.js";
import { mountEmailSuppression, isSuppressed } from "./email-suppression.js";
import { PARTNER_REGISTRY, PAGE_TYPES, defaultPartnerConfig, sanitizePartnerConfig, publicPartnerConfig } from "./partners.js";
import { ingestLocalHistory } from "./local-history.js";
import { localGapGlobalInput } from "./local-gap-snapshots.js";
import { mountTelegram, buildBriefTexts, buildVideoCaption, sendChannelVideo } from "./telegram.js";
import { mountCard, mountBriefCard } from "./card.js";
import { mountEmbedBadges, defaultBadgeConfig, sanitizeBadgeConfig, asOfOf } from "./embed-badge.js";
import { buildOEmbed } from "./oembed.js";
import { sparklineSvg } from "./embed-chart.js";
import { signSession, verifySession, verifySessionKind, SESSION_COOKIE, SESSION_TTL_SEC } from "./admin-session.js";
import { createAuditLog, auditAdminMutations, adminOriginGuard } from "./admin-audit.js";
import { b64url as waB64url, fromB64url as waFromB64url, verifyRegistration, verifyAssertion, createChallengeStore } from "./webauthn.js";
import WebSocket from "ws";
import { CATALOG, BY_SYM } from "./catalog.js";
import { buildOpenApiSpec } from "./openapi-spec.js";
import { classifyStatus, priceModel, publicEntry, publicSrc, staleWindowMs, validTimestamp, evaluateWrite } from "./data-quality.js";
import { validateFxTable, fxTablesAgree, fxSourceUpdatedAt, fxHealthState } from "./fx-table.js";
import { forecastSummary } from "./forecast-honesty.js";
import { sourceRegistry } from "./data-sources.js";
import { MAJOR_PUBLISH_MS, fallbackDue, majorNeedsFallback, reconnectDelayMs, streamEntryFresh, streamSilent, runMajorsFallbackLegs, parseKrakenMajorsTicker } from "./crypto-watchdog.js";
import { buildBrief, buildWeeklyBrief } from "./brief.js";
import { singleFlight } from "./single-flight.js";
import { getNews } from "./news.js";
import { videoPublishFields } from "./video-date.js";
import { videoStorageConfig, uploadVideoAssets, fetchStoredVideoAsset, deleteVideoAssets, isAbsoluteHttpUrl } from "./video-storage.js";
import { fetchIndustrial, fetchFred, fetchPinksheetMonthly, FRED } from "./sources.js";
import { loadMonthly } from "./monthly.js";
import { getJSON, getText, setEgressRecorder } from "./egress-fetch.js";
import { isOpen, classFor, CADENCE_B, EgressGuard, egressSeedFromEnv, scheduleCadence } from "./cadence.js";
import { sql as dbSql, dbHealth, flushDbBatches, DB_WINDOW_MS } from "./db.js";
import { alignedExpiry, nextWindowBoundary, CadenceCache } from "./db-cadence.js";
import { dbEnabled, initDb, recordPrice, pruneTicks, dailyHistory, recentTicks, listSymbols, bulkDaily, repairDailyOhlc, overviewStats, saveContact, createKey, keyActive, addAlert, activeAlerts, markAlertFired, markAlertCrossed, cancelAlert, confirmAlert, savePushSubscription, addPushAlert, countPushAlerts, activePushAlerts, markPushAlertFired, markPushAlertCrossed, listPushAlerts, deletePushAlert, deletePushSubscription, addTgAlert, countTgAlerts, activeTgAlerts, markTgAlertFired, markTgAlertCrossed, listTgAlerts, deleteTgAlert, addTgLocalAlert, countTgLocalAlerts, activeTgLocalAlerts, markTgLocalAlertSent, retireTgLocalAlert, listTgLocalAlerts, deleteTgLocalAlert, setPushDigest, pushDigestState, setPushPrefs, pushPrefsState, digestSubscribers, pushAlertSyms, markDigestSent, recordHit, hitsStats, apiStats, recordBackfillRun, latestBackfillRun, saveWebauthnCredential, listWebauthnCredentials, getWebauthnCredential, updateWebauthnCounter, deleteWebauthnCredential, insertAdminAudit, listAdminAudit } from "./db.js";
import { mailFrom, optInEmail, newOptInToken } from "./retention.js";
import webpush from "web-push";
import { sendFcmPush, fcmConfigured, radarPushUrl, tokenKindFor } from "./fcm-push.js";
import { classifyTokenKind, isFcmSendable } from "./push-token-kind.js";
import { validateNativeAlert, checkNativeAlerts, isTokenHash, rotationPlan, LATCH_MAX_AGE_MS, MAX_NATIVE_ALERTS_PER_TOKEN } from "./native-price-alerts.js";
import { attemptDue, recordAttemptFailure, clearAttempts } from "./alert-attempts.js";
import { normalizePrefs, canSend, NOTIF_TYPES } from "./notification-prefs.js";
import { runPrismaMigration, MIGRATE_CONFIRM, REPLACE_CONFIRM } from "./db-migrate.js";
import { SlidingWindowLimiter, AdminFailTracker, applyHttpTimeouts, parseTrustProxyHops, resolveClientIp, wrapAsyncHandlers, installRejectionGuard, isAllowedPushEndpoint, securityHeadersFor } from "./server-hardening.js";
import { readResponseBodyCapped, discardResponseBody } from "./api-limits.js";
import { SnapshotPusher, snapshotPushConfig } from "./snapshot-push.js";
import { mountGateway } from "./gateway/backend/gateway-sync.js";
import { PLANS } from "./plans.js";
import { createLogger, createErrorTracker, createAlerter } from "./observability.js";
import { cleanRows, parseWindow, filterWindow, downsample, summarize, lookupOnDate, toCsv, qualityReport } from "./long-history.js";
const obsLog = createLogger();
const errorTracker = createErrorTracker({});
const opsAlerter = createAlerter({});

// ---------- paths ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, "cache.json");
const SITES_FILE = path.join(__dirname, "sites.json");

// ---------- env ----------
const PORT = Number(process.env.PORT || 10000);
// No default token: admin endpoints are disabled until ADMIN_TOKEN is set.
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const TWELVEDATA_KEY = process.env.TWELVEDATA_KEY || "";
const ALPHAVANTAGE_KEY = process.env.ALPHAVANTAGE_KEY || "";
const EXR_HOST = process.env.EXR_HOST || "https://api.exchangerate.host";
const METALS_DEV_KEY1 = process.env.METALS_DEV_KEY1 || ""; // for zinc/aluminum/copper example
const METALS_DEV_KEY2 = process.env.METALS_DEV_KEY2 || ""; // for lead/nickel/platinum/palladium
const METALS_DEV_API_KEY = process.env.METALS_DEV_API_KEY || ""; // fallback single key
const SLX_BSC_TOKEN = (process.env.SLX_BSC_TOKEN || "0x34317C020E78D30feBD2Eb9f5fa8721aA575044d").toLowerCase();
const SLX_PAIR_ADDRESS = (process.env.SLX_PAIR_ADDRESS || "0x7c755e961a8d415c4074bc7d3ba0b85f039c5168").toLowerCase();

// ---------- app ----------
const app = express();
// Phase 1 H1/H5: trust exactly N proxy hops for req.ip (default 1 =
// Render; see parseTrustProxyHops for why 2 is unsafe while the Render
// hostname is directly reachable), wrap every handler registered from
// here on (mount* modules register through these same methods) so an
// async rejection reaches the error middleware instead of killing the
// process, and keep stray timer/fire-and-forget rejections non-fatal.
app.set("trust proxy", parseTrustProxyHops(process.env.TRUST_PROXY_HOPS));
wrapAsyncHandlers(app);
installRejectionGuard();
// Routing must be case-sensitive: every gate below (security headers,
// CORS selection, the Origin gate, cache/privacy classification, the
// admin lockout counter, billing raw-body capture) matches lowercase
// path prefixes, while Express routing defaulted to case-insensitive —
// so /API/OVERVIEW reached the same handler past every gate, and
// /API/ADMIN/HEALTH answered with a shared-cache Cache-Control instead
// of no-store. All documented paths are lowercase; segment values
// (/embed/:symbol) are unaffected.
app.set("case sensitive routing", true);
// CORS is registered BEFORE the body parsers below, on purpose: a
// body-parser error (malformed JSON, a body over the 256kb limit, an
// unsupported charset) jumps straight to the error handler, skipping
// every middleware registered after the parser — so with the parsers
// first, POST /mcp answered its 400/413 with no
// Access-Control-Allow-Origin and browser MCP clients that had passed
// preflight could not read the error body (live, 2026-12-24). Running
// pickCors first stamps the headers before any parser can fail; the
// own-origins surface is unchanged (foreign origins still get no
// ACAO, on parse errors exactly as on normal answers).
// CORS policy: the key-gated developer API (/v1 and /mcp) and the public embed
// surfaces stay open to every origin — the API key and the embed product are
// their control. Everything else (the public /api data that feeds our own
// site, app and widget, plus billing and admin) answers only to our own
// origins, so another website's browser cannot call our data endpoints from
// its pages. Non-browser clients send no Origin; they are governed by the
// per-IP rate limits on each endpoint instead.
const OUR_ORIGINS = new Set(["https://radarprice.org", "https://www.radarprice.org", "https://world.radarprice.org", "capacitor://localhost", "https://localhost", "http://localhost", "http://localhost:4321", "https://goldenprice-backend.onrender.com", "https://api.radarprice.org"]);
if (process.env.API_PUBLIC_URL) OUR_ORIGINS.add(process.env.API_PUBLIC_URL.replace(/\/$/, ""));
// Explicit CORS, not the cors package: its origin callback answering
// false for a foreign origin fell through to the router, so a real
// preflight (Origin + Access-Control-Request-Method) to every
// own-origins path (/openapi.json, /csp-report, /api/health, unknown
// paths) answered 404 {"error":"not found"} instead of a preflight
// answer (live, 2026-12-24), and every surface advertised
// x-admin-token in Allow-Headers. Here: open surfaces (/v1, /mcp,
// /embed, /widget.js and the public /openapi.json spec) answer ACAO *;
// own-origins surfaces echo only our origins; a foreign preflight gets
// a bare 204 with no ACAO (the browser blocks it — the correct shape,
// no route existence leaked); x-admin-token is advertised only on
// /api/admin/* preflights from our own origins; Max-Age lets browsers
// cache the preflight instead of paying one per keyed request.
const pickCors = (req, res, next) => {
  const p = req.path || "";
  const origin = req.headers.origin;
  const open = p.startsWith("/v1/") || p === "/v1" || req.path === "/mcp" || p.startsWith("/embed") || p === "/widget.js" || p === "/oembed" || p === "/openapi.json";
  const allowed = open || !origin || OUR_ORIGINS.has(origin);
  if (origin && !open) res.vary("Origin");
  if (origin && allowed) res.set("Access-Control-Allow-Origin", open ? "*" : origin);
  const preflight = req.method === "OPTIONS" && origin && req.headers["access-control-request-method"];
  if (!preflight) return next();
  if (allowed) {
    res.set({
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": p.startsWith("/api/admin/") ? "Content-Type,x-admin-token" : "Content-Type,x-api-key",
      "Access-Control-Max-Age": "86400",
    });
  }
  return res.status(204).end();
};
app.use(pickCors);
app.options("*", pickCors);
// Page-view beacon sends text/plain (simple request, no CORS preflight —
// application/json beacon failed preflight on every page, PageSpeed 2026-12-16).
app.use("/api/hit", express.text({ type: "text/plain", limit: "4kb" }));
app.use("/api/email/resend-webhook", express.text({ type: "application/json", limit: "64kb" })); // Svix signs the raw body
app.use(express.json({ limit: "256kb", verify: (req, _res, buf) => { if (String(req.url).startsWith("/api/billing/")) req.rawBody = buf; } }));
// Baseline security headers, scoped: the documented embed surfaces must stay
// loadable from third-party sites — /widget.js is included via <script src> and
// /embed/:symbol is iframed — so the framing/cross-origin restrictions apply to
// the API and the admin page only, never to /widget.js or /embed/*.
app.use((req, res, next) => {
  // CSP/HSTS per surface (Phase 1 H10); embed/widget stay iframable.
  res.set(securityHeadersFor(req.path || "", { secure: !!req.secure }));
  next();
});
// Explicit bounds (defaults were 100kb / 1000 params): no form surface
// here needs more — one-click unsubscribe and admin forms are tiny,
// payment webhooks are JSON. qs parsing cost stays capped per request.
app.use(express.urlencoded({ extended: true, limit: "64kb", parameterLimit: 100 }));
// Origin gate for the public data endpoints: when a browser does send an
// Origin that is not ours, the call did not come from our site, app or
// widget — refuse it. Requests without an Origin (servers, curl, health
// checks, the site's own build) pass through to the rate limits.
const DATA_PATHS = ["/api/overview", "/api/rates", "/api/crypto-board", "/api/history/", "/api/chart/", "/api/ticks/"];
app.use((req, res, next) => {
  if (!DATA_PATHS.some((p) => req.path.startsWith(p))) return next();
  const o = req.headers.origin;
  if (o && !OUR_ORIGINS.has(o)) return res.status(403).json({ error: "origin not allowed" });
  next();
});
app.disable("x-powered-by");
// Serve only ./public (admin page). Never expose server.js, cache.json or sites.json.
// Phase 1 audit: the API root answered the Express HTML 404. A JSON
// index is the discovery surface tools/crawlers probe first; every URL
// below is a real route on this origin or the canonical docs page.
app.get("/", (req, res) => res.json({
  name: "Radar Price API",
  docs: "https://radarprice.org/en/developers/",
  openapi: "https://api.radarprice.org/openapi.json",
  mcp: { endpoint: "https://api.radarprice.org/mcp", method: "POST", auth: "x-api-key header" },
  v1: { plans: "https://api.radarprice.org/v1/plans", auth: "x-api-key header" },
  health: "https://api.radarprice.org/api/health",
}));
// robots.txt for the API origin: there are no indexable pages here —
// every path is a JSON data endpoint, a key-gated surface, or an embed
// asset — so crawlers are told to stay out entirely, except the public
// OpenAPI document, which is the one discovery file answer engines and
// API directories legitimately fetch from this origin (the apex/world
// ai.txt + openapi.json announce it). Without this handler the origin
// answered the JSON 404 and Cloudflare's managed robots served only its
// content-signals preamble with no rules at all (live 2026-12-25), i.e.
// the whole API was crawlable by default. Disallow is an indexing rule,
// not access control: direct fetches (embed/widget/oEmbed consumers,
// keyed clients) are unaffected.
app.get("/robots.txt", (req, res) => {
  res.set("Content-Type", "text/plain; charset=utf-8");
  res.set("Cache-Control", "public, max-age=86400");
  res.send("User-agent: *\nAllow: /openapi.json\nDisallow: /\n");
});
// CSP violation collector (Phase 3 security): browsers POST report-only
// violations here so enforcement can be decided from evidence, not guesses.
// Aggregate counts only (directive + blocked host); no URLs, IPs or bodies
// stored. Bounded body, always 204 so reporting never breaks a page.
const cspCounts = new Map();
app.post("/csp-report", express.raw({ type: "*/*", limit: "32kb" }), (req, res) => {
  try {
    const parsed = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "{}");
    const reports = Array.isArray(parsed) ? parsed : [parsed];
    for (const r of reports.slice(0, 20)) {
      const body = r["csp-report"] || r.body || r;
      const directive = String(body["effective-directive"] || body.effectiveDirective || body["violated-directive"] || "unknown").slice(0, 40);
      let host = "inline/other";
      try { host = new URL(body["blocked-uri"] || body.blockedURL || "").host || host; } catch {}
      const key = directive + " " + host;
      if (cspCounts.size < 500 || cspCounts.has(key)) cspCounts.set(key, (cspCounts.get(key) || 0) + 1);
    }
  } catch {}
  res.status(204).end();
});
app.get("/api/csp-report-stats", (req, res) => res.json({ ok: true, counts: Object.fromEntries([...cspCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 100)) }));
app.use(express.static(path.join(__dirname, "public")));

// ---------- persisted cache (prices + history) ----------
let cache = {
  prices: {}, // symbol -> {price, unit, src, t}
  lastUpdate: {}, // group/symbol -> timestamp
  rotate: {
    gold: 0,
    silver: 0,
    crypto: 0,
    fx: 0,
    slxLoop: 0,
    silverLoop: 0,
    metalsLoop: {}, // per-metal index
  },
  history: {}, // symbol -> [{date, value}] (daily snapshots up to N days)
  lastChange: {}, // symbol -> { price, since } — when the stored value last actually changed (flat-line detection; persisted so a restart cannot mask a frozen feed)
};

function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const j = JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8"));
      cache = { ...cache, ...j };
      cache.rotate = cache.rotate || {};
      cache.rotate.metalsLoop = cache.rotate.metalsLoop || {};
      cache.history = cache.history || {};
      cache.lastChange = cache.lastChange || {};
    }
  } catch (e) {
    console.error("loadCache error", e.message || e);
  }
}
let saveTimer = null;
function writeCacheNow() {
  try {
    const tmp = CACHE_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
    fs.renameSync(tmp, CACHE_FILE);
  } catch (e) {
    console.error("saveCache error", e.message || e);
  }
}
function saveCache() {
  // Debounced + atomic: price updates arrive in bursts of hundreds; writing the
  // whole cache synchronously on every update blocks the event loop, and a crash
  // mid-write corrupts cache.json. Coalesce to one tmp-file + rename per 3s.
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeCacheNow();
  }, 3000);
  if (saveTimer.unref) saveTimer.unref();
}
// Flush a pending debounced save before exiting: without this, a restart
// inside the 3s window silently loses the newest cached prices (the timer is
// unref'd, so it never fires on shutdown). Registered once; no other signal
// handlers exist in this process.
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      writeCacheNow();
    }
    process.exit(0);
  });
}
loadCache();

// ---------- bandwidth guardrail (cadence plan B) ----------
// Render Hobby: 5 GB outbound/month, suspension past it without a card.
// Count upstream bodies + HTTP response bytes (conservative, pre-gzip),
// project month-end linearly, and let scheduleCadence slow non-critical
// classes x2 past a 4.5 GB projection (x4 past the cap itself). State
// persists in cache.json so a restart cannot reset the month.
// Seed with already-metered usage (Dec 2026 actuals by default) so the
// projection alarms this month despite the counter starting at deploy.
// Override/disable via EGRESS_SEED* env; seed expires with its month.
const egressGuard = new EgressGuard({ state: cache.egress || null, seed: egressSeedFromEnv(process.env) });
setEgressRecorder((bytes, kind) => { egressGuard.record(bytes, kind); cache.egress = egressGuard.serialize(); });
app.use((req, res, next) => {
  let sent = 0;
  const write = res.write.bind(res), end = res.end.bind(res);
  res.write = (chunk, ...a) => { if (chunk) sent += Buffer.byteLength(chunk); return write(chunk, ...a); };
  res.end = (chunk, ...a) => {
    if (chunk && typeof chunk !== "function") sent += Buffer.byteLength(chunk);
    // Per-plan accounting: requireKey has run by response end, so the
    // plan is known; public/site traffic records under no plan.
    egressGuard.record(sent + 512, "http", new Date(), req.apiClient?.plan || null); // + headers estimate
    cache.egress = egressGuard.serialize();
    return end(chunk, ...a);
  };
  next();
});

// ---------- sites (rotation plan) ----------
let SITES = {
  gold: [
    "twelvedata:XAU/USD",
    "yahoo:XAUUSD=X",
    "kitco:gold",
    "thestreetgold:gold",
  ],
  silver: ["scrape:saudigold:silver", "metalsdev:silver"], // prefer scrape first, then metals.dev
  crypto: [
    "binancews:BTCUSDT,ETHUSDT",
    "coingecko:bitcoin,ethereum,binancecoin,cardano,solana,ripple,dogecoin,litecoin,polkadot,chainlink",
    "coincap:bitcoin,ethereum",
    "dexscreener:SLX",
  ],
  fx: ["exchangeratehost:USD,EGP", "frankfurter:USD,EGP", "alphavantage:USD,EGP"],
  metals: {
    // Only real futures symbols are used as fallback. Other metals rely on metals.dev + manual admin entry.
    zinc: ["metalsdev:zinc"],
    aluminum: ["metalsdev:aluminum", "yahoo:ALI=F"],
    copper: ["metalsdev:copper", "yahoo:HG=F"],
    lead: ["metalsdev:lead"],
    nickel: ["metalsdev:nickel"],
    platinum: ["metalsdev:platinum", "yahoo:PL=F"],
    palladium: ["metalsdev:palladium", "yahoo:PA=F"],
    cobalt: ["metalsdev:cobalt"],
    lithium: ["metalsdev:lithium"],
    uranium: ["metalsdev:uranium"],
    tin: ["metalsdev:tin"],
    iron: ["metalsdev:iron"],
    steel: ["metalsdev:steel"],
  },
  energy: {
    wti: ["yahoo:CL=F"],
    brent: ["yahoo:BZ=F"],
    natgas: ["yahoo:NG=F"],
  },
};

try {
  if (fs.existsSync(SITES_FILE)) {
    const j = JSON.parse(fs.readFileSync(SITES_FILE, "utf-8"));
    SITES = { ...SITES, ...j };
  }
} catch (e) {
  console.error("load sites.json error", e.message || e);
}

// ---------- helpers ----------
const now = () => Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const weekend = () => {
  const d = new Date();
  const day = d.getUTCDay(); // 0=Sun,6=Sat
  return day === 0 || day === 6;
};
function isValidNumber(n) {
  if (n === null || n === undefined) return false;
  const num = Number(n);
  if (!Number.isFinite(num)) return false;
  if (num <= 0) return false;
  if (num > 1e9) return false;
  return true;
}
function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

// put: updates cache.prices and appends daily history (max 30 days).
// Returns true only when the value was actually published.
// Phase 1 unified write gate: put() is the single write gate — every
// feed path ends here, so range + jump protection lives here and no
// loop can publish a bad tick by calling put() directly (crypto
// majors/alts, streamed majors, energy and legacy FX pairs used to
// bypass the jump check entirely). Jump candidates are held until 3
// agreeing reports confirm them (evaluateWrite in data-quality.js);
// opts.maxJump lets stricter callers (flagship/metals/energy, 20%)
// keep their tighter threshold inside the same gate. Manual admin
// entry is exempt (it is the correction path).
const jumpPending = {};
function put(symbol, price, unit = "usd", src = "unknown", force = false, atMs = null, opts = {}) {
  try {
    if (!isValidNumber(price)) return false;
    const num = Number(price);
    const cat = BY_SYM[symbol];
    const gate = evaluateWrite({
      c: cat || null, sym: symbol, value: num, unit, src,
      prev: cache.prices[symbol] || null, pending: jumpPending[symbol] || null,
      maxJump: opts.maxJump ?? null, force,
    });
    jumpPending[symbol] = gate.pending;
    if (gate.action !== "accept") {
      console.warn(`${symbol} ${gate.action === "hold" ? "held at write gate (jump unconfirmed)" : "rejected at write gate"} (${gate.reasons.join(",")}): ${num} from ${src}`);
      return false;
    }
    const prevStored = cache.prices[symbol];
    const stamp = Number.isFinite(atMs) && atMs > 0 && atMs <= now() ? atMs : now();
    cache.prices[symbol] = { price: num, unit, src, t: stamp };
    // Flat-line detection (data-integrity): remember when each symbol's value
    // last actually changed. put() is the single write gate, so every feed —
    // scrapes, Yahoo, rotations — is tracked here, and the record persists in
    // cache.json so a process restart cannot reset the clock on a frozen feed.
    if (!prevStored || prevStored.price !== num) {
      cache.lastChange = cache.lastChange || {};
      cache.lastChange[symbol] = { price: num, since: stamp };
    }
    // history: append one entry per day (if latest entry date !== today)
    cache.history = cache.history || {};
    const hist = cache.history[symbol] || [];
    const today = todayISO();
    if (!hist.length || hist[hist.length - 1].date !== today) {
      hist.push({ date: today, value: num });
      // keep only last N days (30)
      const MAX_DAYS = 30;
      if (hist.length > MAX_DAYS) hist.splice(0, hist.length - MAX_DAYS);
      cache.history[symbol] = hist;
    } else {
      // replace today's value with latest (keep one entry per day)
      hist[hist.length - 1].value = num;
      cache.history[symbol] = hist;
    }
    saveCache();
    recordPrice(symbol, num, src, force).catch((e) => console.error("db record error", e.message || e));
    return true;
  } catch (e) {
    console.error("put error", e.message || e);
    return false;
  }
}
function get(symbol) {
  return cache.prices[symbol] || null;
}
// Bounded, type-safe ?list= parsing (post-950): an unbounded list made
// /api/crypto|metals|energy build an arbitrarily large response from
// one query string, and ?list[]=x (array via qs) crashed .split into
// a 500. Cap 50, dedupe, drop empties/oversized tokens.
function parseSymbolList(raw, fallback) {
  const s = typeof raw === "string" && raw ? raw : fallback;
  return [...new Set(s.split(",").map((x) => x.trim().toUpperCase()).filter((x) => x && x.length <= 20))].slice(0, 50);
}
const withStale = (v, sym) => ({ ...publicEntry(v), stale: !(typeof v?.t === "number" && v.t > 0 && v.t <= Date.now() + 5 * 60 * 1000) || Date.now() - v.t > staleWindowMs(v, sym) });

// ---------- metals sanity rules ----------
// Canonical units: industrial metals USD/metric ton, precious USD/troy oz, uranium USD/lb.
// Values outside [min,max] or jumping > maxJump vs. the last stored price are rejected,
// so a broken scraper/API can never publish a wildly wrong number.
const METAL_RULES = {
  COPPER: { min: 5000, max: 20000 }, ALUMINUM: { min: 1500, max: 5000 }, ZINC: { min: 1500, max: 6000 },
  LEAD: { min: 1500, max: 4000 }, NICKEL: { min: 8000, max: 40000 }, TIN: { min: 15000, max: 60000 },
  COBALT: { min: 15000, max: 80000 }, LITHIUM: { min: 5000, max: 100000 }, URANIUM: { min: 30, max: 250 },
  IRON: { min: 50, max: 250 }, STEEL: { min: 300, max: 1500 },
  PLATINUM: { min: 500, max: 3000 }, PALLADIUM: { min: 500, max: 3500 },
};
const MAX_JUMP = 0.2; // 20% between consecutive updates
function putMetal(name, price, src) {
  const sym = String(name).toUpperCase();
  const r = METAL_RULES[sym];
  const v = Number(price);
  if (r && (v < r.min || v > r.max)) {
    console.warn(`metal ${sym} rejected (out of range): ${v} from ${src}`);
    return false;
  }
  // Jump protection is the unified gate's, at this lane's tighter 20%.
  return put(sym, v, "usd", src, false, null, { maxJump: MAX_JUMP });
}

// GOLD/SILVER write the flagship prices through scrapers and rotations that bypass
// putCatalog's bounds (they are live:false in the catalog). Route every write through
// the same protection: catalog min/max + jump rejection, so a broken scrape (e.g. a
// per-gram figure or a stray number from a page body) can never publish as USD/oz.
const FLAGSHIP_RULES = { GOLD: { min: 500, max: 20000 }, SILVER: { min: 5, max: 400 } };
function putChecked(sym, price, unit, src) {
  const r = FLAGSHIP_RULES[sym];
  const v = Number(price);
  if (!r || !isValidNumber(v)) return false;
  if (v < r.min || v > r.max) {
    console.warn(`flagship ${sym} rejected (out of range): ${v} from ${src}`);
    return false;
  }
  return put(sym, v, unit, src, false, null, { maxJump: MAX_JUMP });
}

// text/JSON fetch helpers live in egress-fetch.js: conditional GET
// (ETag/Last-Modified revalidation) + no retry on 4xx, to cut Render
// bandwidth without changing any polling cadence.

// try find numeric candidates in page text
function parsePriceCandidates(text, { min = 0.01, max = 1e7 } = {}) {
  if (!text || typeof text !== "string") return null;
  const matches = text.match(/(\d{1,3}(?:[,\d]{0,})?(?:\.\d+)?|\d+\.\d+)/g);
  if (!matches) return null;
  // prefer numbers with decimals and not "1" repeated; return first plausible
  for (const m of matches) {
    const cleaned = m.replace(/,/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num) && num >= min && num <= max) return num;
  }
  return null;
}

// ---------- source resolvers (kept + new) ----------

// twelvedata
async function fromTwelveData(pair) {
  if (!TWELVEDATA_KEY) throw new Error("no TWELVEDATA_KEY");
  const url = `https://api.twelvedata.com/price?symbol=${encodeURIComponent(pair)}&apikey=${TWELVEDATA_KEY}`;
  const j = await getJSON(url);
  const v = Number(j?.price);
  if (!v) throw new Error("TD no price");
  return v;
}
// yahoo
const YAHOO_HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", Accept: "application/json" };
async function fromYahoo(ticker) {
  // Yahoo answers 429 to requests without a browser User-Agent, so always send one; try both hosts.
  let lastErr;
  for (const host of ["query1", "query2"]) {
    try {
      // range/interval=1d: we read only meta.regularMarketPrice, so ask Yahoo
      // for a one-point series instead of the default intraday OHLC arrays
      // (the catalog loop does this 127 tickers x 96/day — the single
      // largest service-initiated egress line in the 2026-12-10 audit).
      const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?region=US&lang=en-US&range=1d&interval=1d`;
      const j = await getJSON(url, { headers: YAHOO_HEADERS });
      const v = j?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (v) return Number(v);
      lastErr = new Error("Yahoo no price");
    } catch (e) { lastErr = e; }
  }
  console.warn(`yahoo ${ticker} failed: ${lastErr?.message || lastErr}`);
  throw lastErr;
}
// kitco
async function fromKitco(metal) {
  const map = { gold: "gold-price-today-usa", silver: "silver-price-today-usa" };
  const slug = map[metal] || "gold-price-today-usa";
  const html = await getText(`https://www.kitco.com/${slug}.html`);
  const $ = cheerio.load(html);
  let txt = ($("span:contains(USD)").first().text() || $("td:contains(USD)").first().text() || "").replace(/[^\d.]/g, "");
  const v = Number(txt);
  if (!v) throw new Error("Kitco parse fail");
  return v;
}
async function fromTheStreetGold() {
  const html = await getText("https://www.thestreet.com/quote/gold-price");
  const $ = cheerio.load(html);
  let txt = $("*[data-test='last-price']").first().text().replace(/[^\d.]/g, "");
  const v = Number(txt);
  if (!v) throw new Error("TheStreetGold parse fail");
  return v;
}

// fallback simple scrapper used for metals when others fail
async function fromMetalFallback(name) {
  const slug = `${name.toLowerCase()}-price`;
  const url = `https://www.metalary.com/${slug}/`;
  const html = await getText(url);
  const $ = cheerio.load(html);
  let txt = $("body").text();
  const p = parsePriceCandidates(txt, { min: 0.1, max: 1e7 });
  if (!p) throw new Error("Metalary parse fail");
  return p;
}

// alpha energy / fx helpers
async function fromAlphaFX(base, quote) {
  if (!ALPHAVANTAGE_KEY) throw new Error("no ALPHAVANTAGE_KEY");
  const j = await getJSON(`https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE&from_currency=${base}&to_currency=${quote}&apikey=${ALPHAVANTAGE_KEY}`);
  const val = Number(j?.["Realtime Currency Exchange Rate"]?.["5. Exchange Rate"]);
  if (!val) throw new Error("AlphaFX no price");
  return val;
}
async function fromExchangeRateHost(base, quote) {
  const j = await getJSON(`${EXR_HOST}/convert?from=${base}&to=${quote}`);
  const val = Number(j?.result);
  if (!val) throw new Error("ERH no price");
  return val;
}
async function fromFrankfurter(base, quote) {
  const j = await getJSON(`https://api.frankfurter.app/latest?from=${base}&to=${quote}`);
  const val = Number(j?.rates?.[quote]);
  if (!val) throw new Error("Frankfurter no price");
  return val;
}

// coin gecko simple
async function fromCoinGecko(ids, retries = 1) {
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`;
  const j = await getJSON(url, {}, retries);
  const out = {};
  ids.split(",").forEach((id) => {
    const v = Number(j?.[id]?.usd);
    if (v) out[id.toUpperCase()] = v;
  });
  if (!Object.keys(out).length) throw new Error("CG no prices");
  return out;
}
async function fromCoinCapBatch(ids, retries = 1) {
  const j = await getJSON(`https://api.coincap.io/v2/assets?ids=${ids.join(",")}`, {}, retries);
  const out = {};
  for (const a of j?.data || []) { const v = Number(a?.priceUsd); if (v) out[a.id] = v; }
  return out;
}
// Keyless public ticker for the majors fallback (no account/key):
// one request carries both pairs; the parser owns the envelope and
// internal pair-name quirks (crypto-watchdog.js).
async function fromKrakenMajors() {
  const j = await getJSON("https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD", {}, 0);
  const out = parseKrakenMajorsTicker(j);
  if (!Object.keys(out).length) throw new Error("ticker no prices");
  return out;
}
async function fromCoinCap(id) {
  const j = await getJSON(`https://api.coincap.io/v2/assets/${id}`);
  const v = Number(j?.data?.priceUsd);
  if (!v) throw new Error("CoinCap no price");
  return v;
}
async function fromDexScreenerByToken(token) {
  // tokens endpoint, not search: search returns every matching pair
  // (100+ KB) for a price we read from pairs[0].
  const j = await getJSON(`https://api.dexscreener.com/latest/dex/tokens/${token}`);
  const pair = j?.pairs?.[0];
  const v = Number(pair?.priceUsd);
  if (!v) throw new Error("DexScreener no price");
  return v;
}
async function fromDexScreenerByPair(pairAddress) {
  const url = `https://api.dexscreener.com/latest/dex/pairs/bsc/${pairAddress.toLowerCase()}`;
  const j = await getJSON(url);
  const pair = j?.pairs?.[0];
  const v = Number(pair?.priceUsd);
  if (!v) throw new Error("DexScreener pair no price");
  return v;
}
async function fromGeckoTerminal(tokenAddress) {
  const url = `https://api.geckoterminal.com/api/v2/networks/bsc/tokens/${tokenAddress.toLowerCase()}`;
  const j = await getJSON(url, {}, 1);
  const v = Number(j?.data?.attributes?.price_usd || j?.data?.attributes?.priceUsd);
  if (!v) throw new Error("GeckoTerminal no price");
  return v;
}

// metals.dev wrapper that supports two keys per user request and long polling intervals
async function fromMetalsDevWithKey(metal, keySelector = 1) {
  const key =
    (keySelector === 1 && METALS_DEV_KEY1) ||
    (keySelector === 2 && METALS_DEV_KEY2) ||
    METALS_DEV_API_KEY ||
    "";
  if (!key) throw new Error("no metals.dev key");
  const url = `https://api.metals.dev/v1/metal/spot?api_key=${encodeURIComponent(key)}&metal=${encodeURIComponent(metal)}&currency=USD`;
  const j = await getJSON(url, {}, 1);
  const price = Number(j?.rate?.price || j?.rate?.ask || j?.rate?.bid || j?.rate?.last);
  if (!price) throw new Error("MetalsDev no price");
  return price;
}

// generic scrapers (we rely on parsePriceCandidates on page body)
async function genericScrape(url) {
  const html = await getText(url, {}, 1);
  const $ = cheerio.load(html);
  const text = $("body").text();
  const v = parsePriceCandidates(text, { min: 0.01, max: 1e8 });
  if (!v) throw new Error("generic scrape fail");
  return v;
}

// specific scraper for saudigoldprice.com/silverprice/ (target: silver)
async function fromSaudiGoldSilver() {
  // This function attempts targeted extraction from saudigoldprice.com
  try {
    const url = "https://saudigoldprice.com/silverprice/";
    const html = await getText(url, {}, 1);
    const $ = cheerio.load(html);
    // Try find table cell that includes "أونصة الفضة" or "سعر أونصة الفضة" or numbers in first table.
    let candidate = null;
    // 1) common selectors: table rows with numbers
    $("table, tbody, tr, td").each((i, el) => {
      const txt = $(el).text().replace(/\s+/g, " ").trim();
      if (!candidate) {
        // look for Arabic 'الفضة' and number nearby
        if (/الفضة|فِضة|سعر أونصة الفضة|أونصة الفضة/i.test(txt)) {
          const found = parsePriceCandidates(txt, { min: 1, max: 1e6 });
          if (found) candidate = found;
        }
      }
    });
    // 2) fallback: search any text on page for a number that seems plausible (1..1000)
    if (!candidate) {
      const textBody = $("body").text();
      candidate = parsePriceCandidates(textBody, { min: 1, max: 1e6 });
    }
    if (!candidate) throw new Error("saudigold parse fail");
    return candidate;
  } catch (e) {
    throw new Error("saudigold parse fail");
  }
}

// additional site-specific scrapers (if used later)
async function fromInvestingSilver() {
  return await genericScrape("https://www.investing.com/commodities/silver");
}
async function fromMarketWatchSilver() {
  return await genericScrape("https://www.marketwatch.com/investing/future/silver");
}
async function fromTradingEconomicsSilver() {
  return await genericScrape("https://tradingeconomics.com/commodity/silver");
}

// generic scrapers for other metals using SITES entries (scrape:site:metal)
async function fromScrapeSite(site, metal) {
  const map = {
    tradingview: (m) => `https://www.tradingview.com/symbols/${m.toUpperCase()}/`,
    investing: (m) => `https://www.investing.com/search/?q=${encodeURIComponent(m)}`,
    tradingeconomics: (m) => `https://tradingeconomics.com/commodity/${encodeURIComponent(m)}`,
    fxnewstoday: (m) => `https://fxnewstoday.com/?s=${encodeURIComponent(m)}`,
    dailyforex: (m) => `https://www.dailyforex.com/search?search=${encodeURIComponent(m)}`,
    arincen: (m) => `https://www.arincen.com/?s=${encodeURIComponent(m)}`,
    bloomberg: (m) => `https://www.bloomberg.com/search?query=${encodeURIComponent(m)}`,
    marketwatch: (m) => `https://www.marketwatch.com/search?q=${encodeURIComponent(m)}`,
    goldmaker: (m) => `https://goldmaker.fr/?s=${encodeURIComponent(m)}`,
    kitco: (m) => `https://www.kitco.com/${m === "silver" ? "silver-price-today-usa" : ""}`,
    saudigold: (m) => `https://saudigoldprice.com/${m === "silver" ? "silverprice/" : ""}`,
  };
  const builder = map[site];
  if (!builder) throw new Error("unknown scrape site");
  const url = builder(metal);
  return await genericScrape(url);
}

// ---------- crypto WS + watchdog ----------
// Stream entries carry their receipt stamp ({ price, at }): the previous
// bare-price map let the 15 s publisher re-put a frozen number with a
// fresh t forever, so a silently dead (half-open) socket froze BTC/ETH
// for 21–26 minutes while stale stayed false (measured live 2026-12-24).
// Now: publish only freshly received values, ping + silence watchdog
// force-reconnects a dead socket with backoff, and a stored major
// 45 s old triggers the REST fallback preemptively — one tick before
// the 60 s stale window — instead of waiting for the rotation.
const wsPrices = new Map(); // "BTCUSDT" -> { price, at }
let wsSocket = null, wsLastSeenAt = 0, wsStartedAt = 0, wsAttempt = 0, wsReconnectTimer = null;
function scheduleWsReconnect(symbols) {
  if (wsReconnectTimer) return;
  const delay = reconnectDelayMs(wsAttempt++);
  wsReconnectTimer = setTimeout(() => { wsReconnectTimer = null; startBinanceWS(symbols); }, delay);
  wsReconnectTimer.unref?.();
}
function startBinanceWS(symbols = ["btcusdt", "ethusdt"]) {
  try {
    // @miniTicker carries the same close price (c) as @ticker at roughly
    // half the bytes, pushed every second around the clock.
    const streams = symbols.map((s) => `${s}@miniTicker`).join("/");
    const ws = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${streams}`);
    wsSocket = ws;
    wsStartedAt = now();
    wsLastSeenAt = 0;
    ws.on("open", () => { wsLastSeenAt = now(); });
    ws.on("pong", () => { wsLastSeenAt = now(); });
    ws.on("message", (buf) => {
      wsLastSeenAt = now();
      wsAttempt = 0; // a live message proves the socket; reset backoff
      try {
        const j = JSON.parse(buf.toString());
        const d = j?.data;
        const price = Number(d?.c);
        if (d?.s && Number.isFinite(price) && price > 0) wsPrices.set(d.s, { price, at: wsLastSeenAt });
      } catch {}
    });
    ws.on("close", () => { if (wsSocket === ws) { wsSocket = null; scheduleWsReconnect(symbols); } });
    ws.on("error", () => { try { ws.terminate(); } catch {} });
  } catch (err) {
    console.error("WS error:", err.message || err);
    scheduleWsReconnect(symbols);
  }
}
startBinanceWS();
// Keepalive ping: a half-open socket answers neither messages nor pongs,
// which is what the silence watchdog below detects.
setInterval(() => { try { if (wsSocket?.readyState === WebSocket.OPEN) wsSocket.ping(); } catch {} }, 20 * 1000).unref?.();

// Immediate REST fallback for the majors: single-flight, paced, and
// one attempt walks every leg sequentially until BOTH majors are
// written (2027-01-02) — the old one-alternating-leg-per-attempt rule
// made a dead leg cost a full 30 s pacing window before the next leg
// was even tried, and with both rotation legs failing there was no
// third path. Legs run with retries=0: the next leg IS the retry, so
// a hung leg cannot stack its own retry delay in front of recovery.
// Only prices put() actually accepts count as written (a jump-gate
// hold is not a recovery). Returns true when both majors were written.
let majorsFallbackInflight = null, majorsFallbackLastAt = 0;
// Fallback outcomes were silent (catch -> false): live 2026-12-25 the
// majors aged to 95 s / stale while /api/health said ok:true and nothing
// anywhere recorded that the REST legs were failing. Count attempts /
// failures / leg failures / last success so /api/health can state it
// (neutral fields only — provider names never leave in a public payload).
const majorsFallbackStats = { attempts: 0, failures: 0, legAttempts: 0, legFailures: 0, lastAttemptAt: 0, lastSuccessAt: 0, lastFailureAt: 0 };
function fetchMajorsFallback() {
  if (majorsFallbackInflight) return majorsFallbackInflight;
  majorsFallbackLastAt = now();
  majorsFallbackStats.attempts++;
  majorsFallbackStats.lastAttemptAt = majorsFallbackLastAt;
  const writeMajors = (prices, src) => {
    const wrote = [];
    if (prices.BTC && put("BTC", prices.BTC, "usd", src)) wrote.push("BTC");
    if (prices.ETH && put("ETH", prices.ETH, "usd", src)) wrote.push("ETH");
    return wrote;
  };
  const legs = [
    async () => { const j = await fromCoinGecko("bitcoin,ethereum", 0); return writeMajors({ BTC: j.BITCOIN, ETH: j.ETHEREUM }, "coingecko"); },
    async () => { const cc = await fromCoinCapBatch(["bitcoin", "ethereum"], 0); return writeMajors({ BTC: cc.bitcoin, ETH: cc.ethereum }, "coincap"); },
    async () => writeMajors(await fromKrakenMajors(), "kraken"),
  ];
  majorsFallbackInflight = runMajorsFallbackLegs(legs.map((leg) => async () => { majorsFallbackStats.legAttempts++; return leg(); }), (leg, e) => {
    majorsFallbackStats.legFailures++;
    console.warn(`majors fallback leg ${leg} failed: ${e?.message || e || "no usable prices"}`);
  }).then((wrote) => {
    if (wrote) majorsFallbackStats.lastSuccessAt = now();
    else { majorsFallbackStats.failures++; majorsFallbackStats.lastFailureAt = now(); }
    return wrote;
  }).finally(() => { majorsFallbackInflight = null; });
  return majorsFallbackInflight;
}

// Publish the streamed majors every 15 s — the advertised cadence. Only
// freshly received values are published (with their receipt stamp); a
// silent socket is terminated for reconnect, and a major whose stored
// value ages past the 45 s trigger falls back to REST on this same
// tick, landing the refresh before the 60 s stale window.
function publishMajors() {
  const t = now();
  if (wsSocket && streamSilent(wsLastSeenAt, wsStartedAt, t)) {
    console.warn("crypto stream silent — terminating socket for reconnect");
    try { wsSocket.terminate(); } catch {}
  }
  let needFallback = false;
  for (const [sym, pair] of [["BTC", "BTCUSDT"], ["ETH", "ETHUSDT"]]) {
    const entry = wsPrices.get(pair);
    if (streamEntryFresh(entry, t)) put(sym, entry.price, "usd", "binancews", false, entry.at);
    else if (majorNeedsFallback(cache.prices[sym], entry, t)) needFallback = true;
  }
  if (needFallback && fallbackDue(majorsFallbackLastAt, t)) fetchMajorsFallback().catch(() => {});
}
setInterval(publishMajors, MAJOR_PUBLISH_MS);

// ---------- rotation helper ----------
function pickRotate(group) {
  const list = Array.isArray(SITES[group]) ? SITES[group] : null;
  if (!list || !list.length) return null;
  const idx = (cache.rotate[group] || 0) % list.length;
  const src = list[idx];
  cache.rotate[group] = (idx + 1) % list.length;
  saveCache();
  return src;
}

// ---------- update routines (original kept, run as before) ----------

async function updateGold() {
  // Cadence scheduler gates session/heartbeat; no weekend() block here —
  // it would wrongly suppress the Sunday-evening CME open.
  let src = pickRotate("gold");
  if (!src) return;
  let price = null,
    unit = "oz",
    used = src;
  try {
    if (src.startsWith("twelvedata:")) price = await fromTwelveData(src.split(":")[1]);
    else if (src.startsWith("yahoo:")) price = await fromYahoo(src.split(":")[1]);
    else if (src.startsWith("kitco:")) price = await fromKitco("gold");
    else if (src.startsWith("thestreetgold:")) price = await fromTheStreetGold();
    if (price && isValidNumber(price)) {
      putChecked("GOLD", price, unit, used);
      cache.lastUpdate.gold = now();
      saveCache();
    }
  } catch (e) {
    // ignore
  }
}

async function updateSilver_originalRotation() {
  // Legacy rotation, retained for reference; not scheduled (silver scrape
  // loop + cross-check leg cover it under cadence B).
  let src = Array.isArray(SITES.silver) ? SITES.silver[cache.rotate.silver % SITES.silver.length] : null;
  if (!src) return;
  let price = null,
    unit = "oz",
    used = src;
  try {
    if (typeof src === "string" && src.startsWith("twelvedata:")) price = await fromTwelveData(src.split(":")[1]);
    else if (typeof src === "string" && src.startsWith("yahoo:")) price = await fromYahoo(src.split(":")[1]);
    else if (typeof src === "string" && src.startsWith("kitco:")) price = await fromKitco("silver");
    if (price && isValidNumber(price)) {
      putChecked("SILVER", price, unit, used);
      cache.lastUpdate.silver = now();
      saveCache();
    }
  } catch (e) {
    // ignore
  }
}

// crypto update (expanded to top 10)
async function updateCrypto() {
  const rotationBefore = { ...cache.prices };
  let src = pickRotate("crypto");
  if (!src) return;
  try {
    if (src.startsWith("binancews:")) {
      // Fresh stream values only — a stale entry must not be republished
      // with a new stamp; if a major is past the 45 s preemptive
      // trigger, the REST fallback runs now instead of waiting for
      // its rotation turn or for the 60 s stale window.
      const t = now();
      let needFallback = false;
      for (const [sym, pair] of [["BTC", "BTCUSDT"], ["ETH", "ETHUSDT"]]) {
        const entry = wsPrices.get(pair);
        if (streamEntryFresh(entry, t)) put(sym, entry.price, "usd", "binancews", false, entry.at);
        else if (majorNeedsFallback(cache.prices[sym], entry, t)) needFallback = true;
      }
      if (needFallback) await fetchMajorsFallback();
    } else if (src.startsWith("coingecko:")) {
      const ids = src.split(":")[1]; // expecting comma-separated ids
      const j = await fromCoinGecko(ids);
      // map common ids to symbols
      const map = {
        bitcoin: "BTC",
        ethereum: "ETH",
        binancecoin: "BNB",
        cardano: "ADA",
        solana: "SOL",
        ripple: "XRP",
        dogecoin: "DOGE",
        litecoin: "LTC",
        polkadot: "DOT",
        chainlink: "LINK",
      };
      Object.entries(map).forEach(([id, symbol]) => {
        if (j[id.toUpperCase()]) put(symbol, j[id.toUpperCase()], "usd", "coingecko");
      });
    } else if (src.startsWith("coincap:")) {
      const cc = await fromCoinCapBatch(["bitcoin", "ethereum"]);
      const BTC = cc.bitcoin;
      const ETH = cc.ethereum;
      if (BTC) put("BTC", BTC, "usd", "coincap");
      if (ETH) put("ETH", ETH, "usd", "coincap");
    } else if (src.startsWith("dexscreener:")) {
      try {
        const v = await fromDexScreenerByToken(SLX_BSC_TOKEN);
        if (v) put("SLX", v, "usd", "dexscreener");
      } catch {}
    }
    // lastUpdate.crypto is an update stamp, not an attempt stamp: it was
    // set unconditionally after the catch, so /api/health showed a fresh
    // crypto clock while BTC/ETH sat stale (live 2026-12-25). Stamp only
    // when this rotation leg actually wrote a price. (The majors' own
    // clock is reported separately on /api/health — publishMajors does
    // not pass through here.)
    const wroteCrypto = Object.keys(cache.prices).some((sym) => cache.prices[sym] !== rotationBefore[sym]);
    if (wroteCrypto) cache.lastUpdate.crypto = now();
    saveCache();
  } catch (e) {
    // ignore
  }
}

async function updateFX(base = "USD", quote = "EGP") {
  let src = pickRotate("fx");
  if (!src) return;
  try {
    if (src.startsWith("exchangeratehost:")) {
      const v = await fromExchangeRateHost(base, quote);
      put(`FX_${base}_${quote}`, v, "rate", "ERH");
    } else if (src.startsWith("frankfurter:")) {
      const v = await fromFrankfurter(base, quote);
      put(`FX_${base}_${quote}`, v, "rate", "Frankfurter");
    } else if (src.startsWith("alphavantage:")) {
      const v = await fromAlphaFX(base, quote);
      put(`FX_${base}_${quote}`, v, "rate", "AlphaVantage");
    }
    cache.lastUpdate.fx = now();
    saveCache();
  } catch (e) {
    // ignore
  }
}

// ---------- metals update using metals.dev keys (22 hours) ----------
async function updateMetals() {
  // Iterate configured SITES.metals and prefer metals.dev entries if present.
  const m = SITES.metals || {};
  for (const [name, sources] of Object.entries(m)) {
    let got = false;
    // If site sources include metalsdev with explicit key token, use that; else default mapping:
    try {
      // Try metals.dev with key selection by grouping:
      const lower = name.toLowerCase();
      // group assignment per user: zinc, aluminum, copper => KEY1; lead,nickel,platinum,palladium => KEY2
      const group1 = ["zinc", "aluminum", "copper"];
      const group2 = ["lead", "nickel", "platinum", "palladium"];
      let price = null;
      try {
        if (group1.includes(lower) && (METALS_DEV_KEY1 || METALS_DEV_API_KEY)) {
          price = await fromMetalsDevWithKey(lower, 1);
          if (isValidNumber(price)) {
            got = putMetal(name, price, "metals.dev:key1");
          }
        } else if (group2.includes(lower) && (METALS_DEV_KEY2 || METALS_DEV_API_KEY)) {
          price = await fromMetalsDevWithKey(lower, 2);
          if (isValidNumber(price)) {
            got = putMetal(name, price, "metals.dev:key2");
          }
        } else if (METALS_DEV_API_KEY) {
          // fallback single key
          price = await fromMetalsDevWithKey(lower, 0);
          if (isValidNumber(price)) {
            got = putMetal(name, price, "metals.dev");
          }
        }

      } catch (e) {
        console.warn(`metals.dev ${lower} failed: ${e.message || e}`);
      }
      // If not gotten yet, try configured sources (yahoo / others) in order
      if (!got && Array.isArray(sources)) {
        for (const src of sources) {
          try {
            if (typeof src === "string" && src.startsWith("yahoo:")) {
              const tk = src.split(":")[1];
              let v = await fromYahoo(tk);
              if (tk === "HG=F") v = v * 2204.62; // USD/lb -> USD/ton
              if (isValidNumber(v)) {
                got = putMetal(name, v, src);
                break;
              }
            } else if (typeof src === "string" && src.startsWith("twelvedata:")) {
              const v = await fromTwelveData(src.split(":")[1]);
              if (isValidNumber(v)) {
                got = putMetal(name, v, src);
                break;
              }
            } else if (typeof src === "string" && src.startsWith("scrape:")) {
              // format scrape:site:metal
              const parts = src.split(":");
              const site = parts[1];
              const metal = parts[2] || name.toLowerCase();
              const v = await fromScrapeSite(site, metal);
              if (isValidNumber(v)) {
                got = putMetal(name, v, `scrape:${site}`);
                break;
              }
            }
          } catch (e) {
            // continue to next source
          }
        }
      }
    } catch (e) {
      // ignore per-metal failures
    }
    // continue to next metal
  }
  cache.lastUpdate.metals = now();
  saveCache();
}

// near real-time prices for the whole catalog from Yahoo (futures, crops, indices, crypto). No API quota, batched.
async function updateCatalogLive(filterFn = null) {
  // Dedupe by symbol defensively: catalog.js already throws on duplicate
  // sym/slug at import, but a duplicated entry must never double-fetch.
  const seen = new Set();
  const list = CATALOG.filter((c) => {
    if (!c.yahoo || c.live === false || seen.has(c.sym)) return false;
    seen.add(c.sym);
    return !filterFn || filterFn(c);
  });
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(list.slice(i, i + 8).map(async (c) => {
      try {
        const cur = cache.prices[c.sym];
        // a dedicated live feed (e.g. CoinGecko) wrote a fresh price recently: leave it alone
        if (cur && !String(cur.src).startsWith("yahoo") && cur.src !== "manual" && Date.now() - cur.t < 30 * 60 * 1000) return;
        if (cur && cur.src === "manual" && Date.now() - cur.t < 48 * 3600 * 1000) return;
        const v = await fromYahoo(c.yahoo) * (c.factor || 1);
        putCatalog(c, v, `yahoo:${c.yahoo}`);
      } catch {}
    }));
  }
}
function putCatalog(c, price, src) {
  const v = Number(price);
  const unit = c.kind === "forex" ? "rate" : c.index ? "points" : c.nativeCur ? c.nativeCur.toLowerCase() : "usd";
  // Range/unit/jump all live in the unified write gate inside put()
  // (agreement-confirmed jumps, per-class thresholds). The old local
  // counter accepted the 3rd jump report whatever its value.
  return put(c.sym, v, unit, src);
}
async function updateMetalsLive() { return updateCatalogLive(); } // legacy alias
// LME base metals, battery metals, uranium, iron ore, steel from public pages (see sources.js). Every few hours, validated by bounds and a cross-check.
async function updateIndustrial() {
  if (process.env.INDUSTRIAL_SCRAPE === "0" || !RATES.rates.CNY) return;
  try {
    const got = await fetchIndustrial(RATES.rates);
    for (const [sym, v] of Object.entries(got)) { const c = BY_SYM[sym]; if (c) putCatalog(c, v.price, v.src); }
  } catch (e) { console.warn("industrial update failed:", e.message || e); }
}

// update energy (kept)// update energy (kept)
const ENERGY_RULES = { WTI: { min: 20, max: 250 }, BRENT: { min: 20, max: 250 }, NATGAS: { min: 0.5, max: 30 } };
async function updateEnergy() {
  const e = SITES.energy || {};
  for (const [name, sources] of Object.entries(e)) {
    const sym = name.toUpperCase();
    // WTI/BRENT/NATGAS are also catalog-live Yahoo tickers refreshed on the
    // same 15-minute cadence by updateCatalogLive — refetching them here
    // doubles that egress for the identical figure. Only fetch when the
    // catalog write is missing or stale.
    const cur = cache.prices[sym];
    if (cur && String(cur.src).startsWith("yahoo") && Date.now() - cur.t < 16 * 60 * 1000) continue;
    const r = ENERGY_RULES[sym];
    for (const src of sources) {
      try {
        // Alpha Vantage parsing is unreliable (it returned junk like 1); only trust Yahoo futures.
        if (!src.startsWith("yahoo:")) continue;
        const v = await fromYahoo(src.split(":")[1]);
        if (!isValidNumber(v)) continue;
        if (r && (v < r.min || v > r.max)) { console.warn(`energy ${sym} rejected: ${v} from ${src}`); continue; }
        if (put(sym, v, "usd", src, false, null, { maxJump: 0.2 })) break;
      } catch {}
    }
  }
  cache.lastUpdate.energy = now();
  saveCache();
}

// ---------- SLX loop (4-source rotation) ----------
const SLX_SOURCES = [
  { type: "geckoterminal", fn: async () => await fromGeckoTerminal(SLX_BSC_TOKEN) },
  { type: "dex_pair", fn: async () => await fromDexScreenerByPair(SLX_PAIR_ADDRESS) },
  { type: "dex_token", fn: async () => await fromDexScreenerByToken(SLX_BSC_TOKEN) },
  { type: "coincap", fn: async () => await fromCoinCap("silverx") },
];

async function updateSLXOnce() {
  let idx = cache.rotate.slxLoop || 0;
  for (let i = 0; i < SLX_SOURCES.length; i++) {
    const pick = (idx + i) % SLX_SOURCES.length;
    const src = SLX_SOURCES[pick];
    try {
      const price = await src.fn();
      if (isValidNumber(price) && put("SLX", price, "usd", src.type)) {
        cache.lastUpdate.slx = now();
        cache.rotate.slxLoop = (pick + 1) % SLX_SOURCES.length;
        saveCache();
        return;
      }
    } catch (e) {
      // continue
    }
  }
  // nothing succeeded -> keep old cached value
}
function startSLXLoop() {
  scheduleCadence({ name: "slx", market: "crypto", openMs: CADENCE_B["crypto-alt"].fetchMs, closedMs: CADENCE_B["crypto-alt"].fetchMs, guard: egressGuard, fn: updateSLXOnce });
}

// ---------- Silver loop implementation ----------
// We'll run targeted saudigold scrape every 5 minutes; metals.dev every 8 hours if key present.
async function updateSilverScrapeOnce() {
  const list = [
    { name: "saudigold", fn: fromSaudiGoldSilver },
    { name: "investing", fn: fromInvestingSilver },
    { name: "marketwatch", fn: fromMarketWatchSilver },
    { name: "tradingeconomics", fn: fromTradingEconomicsSilver },
    { name: "kitco", fn: async () => await fromKitco("silver") },
  ];
  const idx = cache.rotate.silverLoop || 0;
  for (let i = 0; i < list.length; i++) {
    const pick = (idx + i) % list.length;
    const src = list[pick];
    try {
      const price = await src.fn();
      if (isValidNumber(price)) {
        putChecked("SILVER", price, "usd", `scrape:${src.name}`);
        cache.lastUpdate.silver = now();
        cache.rotate.silverLoop = (pick + 1) % list.length;
        saveCache();
        return;
      }
    } catch (e) {
      // continue
    }
  }
}
async function updateSilverFromMetalsDev() {
  try {
    const price =
      (METALS_DEV_KEY1 && await fromMetalsDevWithKey("silver", 1)) ||
      (METALS_DEV_KEY2 && await fromMetalsDevWithKey("silver", 2)) ||
      (METALS_DEV_API_KEY && await fromMetalsDevWithKey("silver", 0));
    if (isValidNumber(price)) {
      putChecked("SILVER", price, "usd", "metals.dev");
      cache.lastUpdate.silver = now();
      saveCache();
    }
  } catch (e) {
    // ignore
  }
}
function startSilverLoop() {
  // Cadence B: silver scrape every 3 min in CME session (source ceiling),
  // 6 h heartbeat while closed.
  scheduleCadence({ name: "silver-scrape", market: "cme", openMs: CADENCE_B.silver.fetchMs, closedMs: CADENCE_B.silver.closedMs, critical: true, guard: egressGuard, fn: updateSilverScrapeOnce });

  // run metals.dev every ~8 hours (if key present)
  if (METALS_DEV_KEY1 || METALS_DEV_KEY2 || METALS_DEV_API_KEY) {
    updateSilverFromMetalsDev().catch(() => {});
    setInterval(() => updateSilverFromMetalsDev().catch(() => {}), 8 * 60 * 60 * 1000); // every 8 hours
  }
}

// ---------- start loops for metals (we will schedule updateMetals periodically) ----------
function startMetalsLoops() {
  // updateMetals will use metals.dev keys for the mapped metals every 22 hours
  updateMetals().catch(() => {});
  // schedule 22 hours (22 * 3600 * 1000)
  setInterval(() => updateMetals().catch(() => {}), 8 * 60 * 60 * 1000); // metals.dev (quota-limited)
  // Catalog Yahoo fetching is scheduled per cadence class below.
}

// ---------- schedules (cadence plan B, owner-approved 2026-12-10) ----------
// Gold 210 s in CME session (upstream quota/licence ceiling), 6 h heartbeat
// closed. Crypto rotation 3 min 24/7 (BTC/ETH stream separately at 15 s).
scheduleCadence({ name: "gold", market: "cme", openMs: CADENCE_B.gold.fetchMs, closedMs: CADENCE_B.gold.closedMs, critical: true, guard: egressGuard, fn: updateGold });
scheduleCadence({ name: "crypto-rotation", market: "crypto", openMs: CADENCE_B["crypto-alt"].fetchMs, closedMs: CADENCE_B["crypto-alt"].fetchMs, guard: egressGuard, fn: updateCrypto });
// Legacy USD/EGP pair rotation stays 2 h (Alpha Vantage quota in the
// rotation); the catalog USD/EGP Yahoo pair refreshes at FX-pair cadence.
scheduleCadence({ name: "fx-legacy", market: "fx", openMs: 2 * 3600 * 1000, closedMs: 6 * 3600 * 1000, guard: egressGuard, fn: () => updateFX("USD", "EGP") });
// Catalog Yahoo classes, one scheduler per (class, market): pgm / energy /
// industrial-Yahoo / indices 3 min in session, stocks 5 min in their own
// exchange session (Tadawul/EGX Sun-Thu included), FX pairs 5 min, crypto
// alts 3 min 24/7, coal 10 min. Agri runs on ET snapshot times below.
{
  const groups = new Map();
  for (const c of CATALOG) {
    if (!c.yahoo || c.live === false) continue;
    const { cls, market, critical } = classFor(c);
    if (cls === "agri" || cls === "pinksheet") continue;
    const key = `${cls}:${market}`;
    if (!groups.has(key)) groups.set(key, { cls, market, critical, syms: new Set() });
    groups.get(key).syms.add(c.sym);
  }
  for (const [key, g] of groups) {
    const cad = CADENCE_B[g.cls] || CADENCE_B.other;
    scheduleCadence({
      name: `catalog-${key}`, market: g.market, openMs: cad.fetchMs, closedMs: cad.closedMs,
      critical: !!g.critical, guard: egressGuard,
      fn: () => updateCatalogLive((c) => g.syms.has(c.sym)),
    });
  }
}
// Agriculture (B): 4 snapshots per US workday ET — 08:00 pre-Arab-evening,
// then through settlement; source itself is 10-30 min delayed, labelled so.
{
  const done = new Set();
  const agriTick = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    if (["Sat", "Sun"].includes(parts.weekday)) return;
    const slot = ["08:00", "11:00", "13:00", "15:00"].find((t) => {
      const [h, m] = t.split(":").map(Number);
      const nowMin = Number(parts.hour) * 60 + Number(parts.minute);
      return nowMin >= h * 60 + m && nowMin < h * 60 + m + 10;
    });
    if (!slot) return;
    const key = `${parts.year}-${parts.month}-${parts.day} ${slot}`;
    if (done.has(key)) return;
    done.add(key);
    updateCatalogLive((c) => classFor(c).cls === "agri").catch(() => {});
  };
  setInterval(agriTick, 5 * 60 * 1000).unref?.();
  // Boot snapshot so agri is never empty after a restart.
  updateCatalogLive((c) => classFor(c).cls === "agri").catch(() => {});
}
// Cross-source verification leg (B value spend): every 30 min in CME
// session compare cached gold/silver/WTI against an independent Yahoo
// futures quote; log + expose divergence, never overwrite the price.
let lastCrossCheck = { at: 0, divergences: [] };
async function crossCheck() {
  const legs = [["GOLD", "GC=F"], ["SILVER", "SI=F"], ["WTI", "CL=F"]];
  const divergences = [];
  for (const [sym, tk] of legs) {
    try {
      const ref = await fromYahoo(tk);
      const cur = cache.prices[sym]?.price;
      if (ref && cur && Math.abs(ref - cur) / cur > 0.01) divergences.push(`${sym}: cached ${cur} vs cross-check ${ref} (${(((ref - cur) / cur) * 100).toFixed(2)}%)`);
    } catch {}
  }
  lastCrossCheck = { at: Date.now(), divergences };
  if (divergences.length) console.error(`[cross-check] ${divergences.join("; ")}`);
}
scheduleCadence({ name: "cross-check", market: "cme", openMs: 30 * 60 * 1000, closedMs: 6 * 3600 * 1000, guard: egressGuard, fn: crossCheck });
// Cache warming (B value spend, in-process only, zero egress): keep the
// overview/rates payloads rebuilt so first poll after idle is warm.
setInterval(() => { getOverviewBody().catch(() => {}); ratesPayload(); }, 60 * 1000).unref?.();

// start new loops
startSLXLoop(); // every 5 minutes
startSilverLoop(); // scrapers every 5 minutes + metals.dev every 8 hours
startMetalsLoops(); // metals.dev scheduled every 22 hours

// kick-off: cadence schedulers run their first tick immediately.
updateEnergy();

// ---------- history / chart / change endpoints ----------
app.get("/api/history/:symbol", async (req, res) => {
  if (limited(clientIp(req), "history", 120, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  const days = Math.min(36500, Math.max(1, Number(req.query.days) || 365));
  try {
    const rows = await dailyHistory(symbol, days);
    if (rows && rows.length) { res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600"); return res.json({ symbol, source: "db", history: rows }); }
  } catch (e) { console.error("history db error", e.message || e); }
  const cached = (cache.history && cache.history[symbol]) || [];
  // Unknown symbol with no data anywhere is a 404, matching /v1/chart's
  // { error: "unknown symbol" } — a 200 with an empty history made typos
  // indistinguishable from a real asset with no rows yet. Known-but-empty
  // stays 200 []: catalog symbols (BY_SYM) and live non-catalog symbols
  // recorded outside the catalog (FX_USD_EGP, SLX — present in
  // cache.prices) are real even when this window has no rows, and any
  // symbol with DB/cache rows already returned above.
  if (!cached.length && !BY_SYM[symbol] && !(cache.prices && cache.prices[symbol]))
    return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600"); res.json({ symbol, source: "cache", history: cached });
});

// Phase 7 slice D — long history (up to 10y where rows exist), date
// lookup, CSV. Coverage/gaps stated from actual rows, never the
// requested window; no interpolation. /api/history/:symbol/long
// ?years=10|5|1|max or ?from=&to=, &interval=daily|weekly|monthly,
// &format=json|csv. /api/history/:symbol/on/:date = last close on or
// before that date, distance stated.
async function longHistoryRows(symbol) {
  let rows = null;
  try { rows = await dailyHistory(symbol, 3653); } catch (e) { console.error("long history db error", e.message || e); }
  if (!rows || !rows.length) rows = (cache.history && cache.history[symbol]) || [];
  return cleanRows(rows);
}
const knownSymbol = (symbol, rows) => rows.length || BY_SYM[symbol] || (cache.prices && cache.prices[symbol]);
app.get("/api/history/:symbol/long", async (req, res) => {
  if (limited(clientIp(req), "history-long", 60, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  let win, interval = String(req.query.interval || "daily");
  try { win = parseWindow(req.query); downsample([], interval); }
  catch (e) { return res.status(400).set("Cache-Control", "no-store").json({ error: e.message }); }
  const { rows, invalid, duplicates } = await longHistoryRows(symbol);
  if (!knownSymbol(symbol, rows)) return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
  const inWin = filterWindow(rows, win);
  const coverage = summarize(inWin, { invalid, duplicates });
  const out = downsample(inWin, interval);
  res.set("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
  if (String(req.query.format || "json") === "csv") {
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set("Content-Disposition", `attachment; filename="radarprice-${symbol}-${win.from}-${win.to}.csv"`);
    return res.send(toCsv(out, symbol));
  }
  if (req.query.format && req.query.format !== "json") return res.status(400).json({ error: "format must be json or csv" });
  res.json({ symbol, window: win, interval, coverage, history: out });
});
app.get("/api/history/:symbol/on/:date", async (req, res) => {
  if (limited(clientIp(req), "history-on", 120, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  const { rows } = await longHistoryRows(symbol);
  if (!knownSymbol(symbol, rows)) return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
  let hit;
  try { hit = lookupOnDate(rows, String(req.params.date || "")); }
  catch (e) { return res.status(400).set("Cache-Control", "no-store").json({ error: e.message }); }
  res.set("Cache-Control", "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400");
  if (!hit) return res.json({ symbol, requestedDate: req.params.date, found: false, firstDay: rows[0]?.date ?? null });
  res.json({ symbol, found: true, ...hit });
});

// chart endpoint: /api/chart/:symbol?days=30 (daily points; ?days up to 3650 when DB is on)
app.get("/api/chart/:symbol", async (req, res) => {
  if (limited(clientIp(req), "chart", 120, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  const days = Math.min(dbEnabled ? 3650 : 90, Math.max(1, Number(req.query.days) || 30));
  try {
    let rows = await dailyHistory(symbol, days);
    const maxPts = Math.min(1500, Math.max(1, Number(req.query.points) || 400));
    if (rows && rows.length > maxPts) { const step = rows.length / maxPts; rows = rows.filter((_, i) => Math.floor(i % step) === 0 || i === rows.length - 1); }
    if (rows && rows.length) { res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600"); return res.json({ symbol, source: "db", data: rows }); }
  } catch (e) { console.error("chart db error", e.message || e); }
  const cached = ((cache.history && cache.history[symbol]) || []).slice(-days);
  // Unknown symbol = 404 like /api/history (was 200 [] — typos looked like
  // a real asset with no data); known-but-empty stays 200 [].
  if (!cached.length && !BY_SYM[symbol] && !(cache.prices && cache.prices[symbol]))
    return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
  res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600"); res.json({ symbol, source: "cache", data: cached });
});

app.get("/api/ticks/:symbol", async (req, res) => {
  if (limited(clientIp(req), "ticks", 120, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  try {
    const rows = await recentTicks(symbol, Math.min(720, Math.max(1, Number(req.query.hours) || 24)));
    if ((!rows || !rows.length) && !BY_SYM[symbol] && !(cache.prices && cache.prices[symbol]))
      return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
    res.set("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60"); res.json({ symbol, data: rows || [] });
  } catch (e) { console.error("ticks db error", e.message || e); res.set("Cache-Control", "public, max-age=60"); res.json({ symbol, source: "cache", data: [] }); }
});

app.get("/api/symbols", async (req, res) => {
  try { res.json({ symbols: (await listSymbols()) || Object.keys(cache.prices) }); }
  catch (e) { res.json({ symbols: Object.keys(cache.prices) }); }
});

// change percent: /api/change/:symbol?period=24h
// Was computed from cache.history alone, which holds at most today's
// in-memory close per symbol: live 2026-12-24 every sampled symbol
// answered change_percent:null for 24h and a fabricated 0 for 48h/7d/
// 30d/365d (last row compared with itself), while /api/overview carried
// the real changePct for the same symbols. 24h now serves the overview
// figure (one definition site-wide); longer periods compute from
// dailyHistory closes (cache.history fallback when the DB is off),
// comparing the latest close with the last close on/before the target
// date. No reference row = null, never 0; unknown symbol = 404, matching
// /api/history; malformed/zero/negative period = 400.
app.get("/api/change/:symbol", async (req, res) => {
  if (limited(clientIp(req), "change", 120, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const symbol = String(req.params.symbol || "").toUpperCase();
  const period = String(req.query.period || "24h");
  const m = period.match(/^(\d+)(h|d)$/);
  if (!m || Number(m[1]) <= 0 || (m[2] === "d" ? Number(m[1]) : Math.ceil(Number(m[1]) / 24)) > 3650)
    return res.status(400).json({ error: "period must look like 24h or 30d (max 3650d)" });
  if (!BY_SYM[symbol] && !(cache.prices && cache.prices[symbol]))
    return res.status(404).set("Cache-Control", "no-store").json({ error: "unknown symbol" });
  const days = m[2] === "d" ? Number(m[1]) : Math.ceil(Number(m[1]) / 24);
  try {
    if (days <= 1 && BY_SYM[symbol]) {
      const body = await getOverviewBody();
      return res.json({ symbol, change_percent: body.items[symbol]?.changePct ?? null });
    }
    let rows = null;
    try { rows = await dailyHistory(symbol, days + 10); } catch (e) { console.error("change db error", e.message || e); }
    if (!rows || !rows.length) rows = (cache.history && cache.history[symbol]) || [];
    rows = rows.filter((r) => r && r.date && Number.isFinite(Number(r.value)) && Number(r.value) > 0);
    if (rows.length < 2) return res.json({ symbol, change_percent: null });
    const last = rows[rows.length - 1];
    const target = new Date(Date.parse(last.date) - days * 86400000).toISOString().slice(0, 10);
    const prev = [...rows].reverse().find((r) => r.date <= target);
    if (!prev || prev.date === last.date) return res.json({ symbol, change_percent: null });
    const change = ((Number(last.value) - Number(prev.value)) / Number(prev.value)) * 100;
    return res.json({ symbol, change_percent: Number(change.toFixed(4)) });
  } catch (e) {
    console.error("change error", e.message || e);
    return res.json({ symbol, change_percent: null });
  }
});

// ---------- existing APIs (keep intact) ----------
// Read-only price endpoints serve from the in-memory cache (refreshed on a
// minutes cadence): a short shared cache header is safe and cuts origin load.
app.use("/api", (req, res, next) => {
  // Public price reads are shared-cacheable for seconds so a Cloudflare
  // proxy in front of this origin (api.radarprice.org — see
  // docs/cloudflare-api-proxy.md) can absorb polls instead of Render
  // egress paying for every one. Anything credentialed or personal is
  // no-store, explicitly, so no shared cache can ever hold it. The
  // key-gated /v1 API sets its own `private` header in clients.js and
  // never passes through here.
  const priv =
    req.headers.authorization || req.headers["x-api-key"] || req.headers["x-admin-token"] ||
    req.path.startsWith("/admin") || req.path.startsWith("/keys") || req.path.startsWith("/billing") ||
    req.path.startsWith("/alerts") || req.path.startsWith("/push") ||
    req.path === "/health" || req.path === "/status" || req.path === "/cache";
  if (priv) res.set("Cache-Control", "no-store");
  else if (req.method === "GET")
    res.set("Cache-Control", "public, max-age=30, s-maxage=60, stale-while-revalidate=120");
  next();
});
// Admin brute-force throttle: after 10 failed (401) admin attempts from one
// IP inside 15 minutes, that IP gets 429 on admin paths for the rest of the
// window. Legit admin traffic (header token, first-try success) never counts.
const adminFails = new AdminFailTracker(); // bounded; expired records dropped
app.use("/api", (req, res, next) => {
  if (!req.path.startsWith("/admin") && req.path !== "/cache") return next();
  const ip = clientIp(req);
  if (adminFails.locked(ip)) return res.status(429).json({ error: "too many failed admin attempts" });
  res.on("finish", () => { if (res.statusCode === 401) adminFails.recordFailure(ip); });
  next();
});
// Admin audit log + CSRF origin guard (Phase 6). Actor is resolved at
// finish time from the credential actually presented; bodies never stored.
const adminAudit = createAuditLog({ persist: (e) => insertAdminAudit(e) });
app.use(adminOriginGuard({ allowedHosts: [new URL(process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com").host] }));
app.use(auditAdminMutations({
  log: adminAudit, ipOf: (req) => clientIp(req),
  actorOf: (req) => adminTokenOk(req) ? "token" : (adminSessionKind(req) ? `${adminSessionKind(req)}-session` : "anon"),
}));
// Public OpenAPI document on the API domain (audit 2026-12-17 item 26):
// api.radarprice.org/openapi.json reaches this backend origin (the gateway
// Worker covers /v1/* only) and answered 404 while only the site domain
// generated the spec. Same shared builder as the site build, so both
// domains serve one identical document. No key: the spec is public docs.
const OPENAPI_SPEC_JSON = JSON.stringify(buildOpenApiSpec(CATALOG), null, 1);
app.get("/openapi.json", (req, res) => {
  res.set("Content-Type", "application/json; charset=utf-8");
  res.set("Cache-Control", "public, max-age=300");
  res.send(OPENAPI_SPEC_JSON);
});
app.get("/api/health", (req, res) => {
  // Public liveness + data-degraded signal. Egress accounting, DB
  // cadence/queue stats, cross-check divergences and flatline/FX
  // alerts are internals on the admin-gated /api/admin/health.
  // Neutral majors stream/fallback ages and counters ARE public
  // (2027-01-02): a stale BTC/ETH with no visible stream age or
  // fallback outcome was undiagnosable from outside. Provider names
  // never appear here. FX degraded is fxHealthState's exact rule
  // (!ready, received > 12 h, or source > 36 h — a daily table's
  // source age alone no longer degrades health for most of the day).
  const t = Date.now();
  const majors = {};
  for (const sym of ["BTC", "ETH"]) {
    const v = cache.prices[sym] || null;
    const m = priceModel(sym, v, t);
    majors[sym] = { ageSec: v?.t ? Math.max(0, Math.round((t - v.t) / 1000)) : null, stale: m.stale, status: m.dataStatus };
  }
  const fx = fxHealthState(RATES, t);
  const rates = { ready: fx.ready, ageSec: fx.ageSec, sourceAgeSec: fx.sourceAgeSec,
    receivedAgeSec: fx.receivedAgeSec, currencies: fx.currencies };
  const ageSecOf = (stamp) => (stamp ? Math.max(0, Math.round((t - stamp) / 1000)) : null);
  const majorsFallback = {
    attempts: majorsFallbackStats.attempts,
    failures: majorsFallbackStats.failures,
    legAttempts: majorsFallbackStats.legAttempts,
    legFailures: majorsFallbackStats.legFailures,
    lastAttemptAgeSec: ageSecOf(majorsFallbackStats.lastAttemptAt),
    lastSuccessAgeSec: ageSecOf(majorsFallbackStats.lastSuccessAt),
    lastFailureAgeSec: ageSecOf(majorsFallbackStats.lastFailureAt),
  };
  res.json({ ok: true, ts: t, data: {
    degraded: majors.BTC.stale || majors.ETH.stale || fx.degraded,
    majors, rates,
    majorsStreamAgeSec: ageSecOf(wsLastSeenAt),
    majorsFallback,
  } });
});
// Public freshness: every symbol's source and data age (no admin data exposed).
// Transparency for users and answer engines: which prices are live, which are stale.
// Universe = catalog ∪ live cache keys (2026-12-24): iterating cache.prices
// alone hid catalog assets with no live entry (COBALT/LITHIUM were absent
// here while /api/overview listed them unavailable/delayed — 156 vs 157
// symbols, one endpoint silently incomplete), and the one non-catalog
// tracked symbol (FX_USD_EGP) looked like a catalog asset. Missing catalog
// entries now report ageSec:null / stale:true / status from priceModel
// (unavailable), and every row carries `catalog` so the overview count
// (catalog only) and this count (catalog + tracked extras) reconcile.
// Cache-Control matches /api/overview exactly: stale/status are
// time-derived, and the generic /api middleware's s-maxage=60/swr=120 let
// this endpoint contradict overview (s-maxage=10/swr=30) for minutes —
// e.g. BTC delayed there, near-real-time here, in the same minute.
app.get("/api/freshness", (req, res) => {
  const now = Date.now();
  const syms = new Set([...CATALOG.map((c) => c.sym), ...Object.keys(cache.prices || {})]);
  const out = [...syms].map((sym) => {
    const v = (cache.prices || {})[sym] || null;
    const m = priceModel(sym, v, now);
    return {
      symbol: sym, catalog: !!BY_SYM[sym], src: v ? publicSrc(v.src) : null,
      ageSec: v?.t ? Math.round((now - v.t) / 1000) : null,
      stale: m.stale,
      status: m.dataStatus, delayStatus: m.delayStatus, exchangeStatus: m.exchangeStatus, updateIntervalSec: m.updateIntervalSec,
    };
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
  res.set("Cache-Control", "public, max-age=0, s-maxage=10, stale-while-revalidate=30");
  res.json({ ts: now, count: out.length, catalogCount: CATALOG.length, symbols: out });
});
// Phase 5 (§5.3): the per-asset source attribution registry — primary and
// backup source, source URL, licensing, update frequency, transformation,
// conversion and rounding rules, missing-data behaviour — generated from
// the catalog and the feed rotations, so it cannot drift from the data.
app.get("/api/sources", (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(sourceRegistry());
});
app.get("/api/status", (req, res) => {
  const stamps = Object.values(cache.lastUpdate || {}).filter((n) => typeof n === "number");
  // Feed freshness for the public /status page: feed names + the age of each
  // feed's freshest price — no prices, no keys, no other internals. The price
  // cache is in-memory, so this works with the DB off; an empty cache yields
  // an empty feeds list, still 200.
  const bySrc = new Map();
  for (const v of Object.values(cache.prices || {})) {
    if (!v || !v.src || !v.t) continue;
    // Sources are named "provider" or "provider:detail" (e.g. "yahoo:CL=F") —
    // the feed is the provider, so group on the part before the first colon.
    const name = String(v.src).split(":")[0];
    const ageSec = Math.max(0, Math.floor((Date.now() - v.t) / 1000));
    if (!bySrc.has(name) || ageSec < bySrc.get(name)) bySrc.set(name, ageSec);
  }
  // Owner rule: feed ids are upstream provider names — emit neutral
  // numbered labels only (the status page already renumbers rows).
  const feeds = [...bySrc.values()].sort((a, b) => a - b).map((ageSec, i) => ({ name: `feed-${i + 1}`, ageSec }));
  const worstAgeSec = feeds.length ? feeds[feeds.length - 1].ageSec : null;
  res.json({
    ok: feeds.length > 0, degraded: !feeds.length || (worstAgeSec != null && worstAgeSec > 86400),
    worstFeedAgeSec: worstAgeSec, ts: Date.now(), generatedAt: new Date().toISOString(), feeds, lastUpdate: cache.lastUpdate,
    cacheAgeMs: stamps.length ? Date.now() - Math.max(...stamps) : null,
    dbEnabled, symbols: Object.keys(cache.prices || {}).length,
  });
});

// ---- Daily market brief + bank forecast tracker (public, read-only) ----
const FORECASTS = (() => { try { return JSON.parse(fs.readFileSync(new URL("./web/src/data/forecasts.json", import.meta.url), "utf-8")); } catch { return { asset: "GOLD", entries: [] }; } })();
let briefCache = { at: 0, body: null };
app.get("/api/brief", async (req, res) => {
  if (briefCache.body && Date.now() - briefCache.at < 30 * 60e3) return res.json(briefCache.body);
  try { const body = await buildBrief({ getOverview: getOverviewBody, dailyHistory, catalog: CATALOG, bySym: BY_SYM }); briefCache = { at: Date.now(), body }; res.json(body); }
  catch (e) { console.error("brief", e.message || e); res.status(503).json({ error: "brief unavailable" }); }
});
app.get("/api/news", async (req, res) => { try { const items = await getNews(); if (!items.length) return res.status(503).json({ ok: false, error: "news unavailable" }); res.json({ ok: true, items }); } catch { res.status(503).json({ ok: false, error: "news unavailable" }); } });
app.get("/api/forecasts", (req, res) => {
  // Expired horizons are flagged, never presented as future targets;
  // the summary median is per-horizon (forecast-honesty.js).
  const s = forecastSummary(FORECASTS.entries);
  const expiredSet = new Set(s.expired);
  res.json({
    ...FORECASTS,
    entries: (FORECASTS.entries || []).map((e) => ({ ...e, expired: expiredSet.has(e) })),
    currentCount: s.current.length,
    expiredCount: s.expired.length,
    summaryByHorizon: s.byHorizon.map(({ horizonKey, count, median, low, high, dispersionPct }) => ({ horizonKey, count, median, low, high, dispersionPct })),
  });
});

app.get("/api/gold", (req, res) => {
  const v = get("GOLD");
  if (!v) return res.status(404).json({ error: "Not found" });
  res.json(withStale(v, "GOLD"));
});
app.get("/api/silver", (req, res) => {
  const v = get("SILVER");
  if (!v) return res.status(404).json({ error: "Not found" });
  res.json(withStale(v, "SILVER"));
});
app.get("/api/crypto", (req, res) => {
  // Same shared-cache window as /api/freshness + /api/overview: the
  // generic /api header (s-maxage=60/swr=120) let a baked stale:false
  // for BTC/ETH sit in the CDN for up to 3 minutes while freshness
  // already said delayed — the exact contradiction #850 removed from
  // overview, still live here (header verified 2026-12-25).
  res.set("Cache-Control", "public, max-age=0, s-maxage=10, stale-while-revalidate=30");
  const list = parseSymbolList(req.query.list, "BTC,ETH,BNB,ADA,SOL,XRP,DOGE,LTC,DOT,LINK,SLX");
  const out = {};
  for (const s of list) {
    const v = get(s);
    out[s] = v ? { ...publicEntry(v), stale: Date.now() - v.t > staleWindowMs(v, s) } : { error: "Not found" };
  }
  res.json(out);
});
app.get("/api/crypto/bitcoin", (req, res) => { res.set("Cache-Control", "public, max-age=0, s-maxage=10, stale-while-revalidate=30"); const v = get("BTC"); if (!v) return res.status(404).json({ error: "Not found" }); res.json({ ...publicEntry(v), stale: Date.now() - v.t > staleWindowMs(v, "BTC") }); });
app.get("/api/crypto/ethereum", (req, res) => { res.set("Cache-Control", "public, max-age=0, s-maxage=10, stale-while-revalidate=30"); const v = get("ETH"); if (!v) return res.status(404).json({ error: "Not found" }); res.json({ ...publicEntry(v), stale: Date.now() - v.t > staleWindowMs(v, "ETH") }); });
app.get("/api/crypto/silverx", (req, res) => { const v = get("SLX"); if (!v) return res.status(404).json({ error: "Not found" }); res.json(withStale(v, "SLX")); });

app.get("/api/fx", (req, res) => {
  const from = (typeof req.query.from === "string" && req.query.from ? req.query.from : "USD").toUpperCase().slice(0, 10);
  const to = (typeof req.query.to === "string" && req.query.to ? req.query.to : "EGP").toUpperCase().slice(0, 10);
  const v = get(`FX_${from}_${to}`);
  if (v) return res.json({ from, to, ...withStale(v, `FX_${from}_${to}`) });
  const rf = RATES.rates[from], rt = RATES.rates[to];
  if (rf && rt) return res.json({ from, to, price: rt / rf, unit: "fx", src: "rates-cross", t: RATES.updated || null,
    stale: !RATES.updated || Date.now() - RATES.updated > 36 * 3600 * 1000 });
  return res.status(404).json({ error: "Not found" });
});

// ---------- all-currency rates (free, no key) ----------
// Data-integrity: result of the last FX deviation cross-check (see
// checkFxTripwire below); exposed on /api/health and via the freshness
// monitor. Declared here so the health route can read it at request time.
let lastFxCheck = { at: 0, breaches: [] };
// updated = the SOURCE table's own update time (honest age of the
// data); receivedAt = when we fetched/accepted it. A day-old daily
// table fetched now must not read as fresh.
let RATES = { base: "USD", rates: {}, updated: 0, receivedAt: 0, source: "" };
// Restore the last accepted table from cache.json (Phase 4 ops fix): the
// table used to live only in memory, so every restart — or a source/gate
// failure at boot — left /api/rates at 503 "rates not ready" until the
// next 8h cadence tick. The restored table keeps its honest source
// `updated` stamp; it is re-validated so a corrupt cache cannot publish.
if (cache.fxRates?.rates) {
  const restored = validateFxTable(cache.fxRates.rates, null);
  if (restored.ok && cache.fxRates.updated > 0) {
    RATES = { base: "USD", rates: restored.rates, updated: cache.fxRates.updated,
      receivedAt: cache.fxRates.receivedAt || 0, source: cache.fxRates.source || "cache" };
  }
}
// Durable restore: cache.json lives on Render's ephemeral disk, so a
// restart/deploy loses it (live 2026-12-31). The accepted table is also
// kept in app_kv (Neon) and restored from there when newer than cache.
const FX_KV_KEY = "fx_rates_table";
async function loadFxFromKv() {
  try {
    const raw = await kvGet(FX_KV_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved?.rates || !(saved.updated > (RATES.updated || 0))) return;
    const restored = validateFxTable(saved.rates, null);
    if (!restored.ok) return;
    RATES = { base: "USD", rates: restored.rates, updated: saved.updated,
      receivedAt: saved.receivedAt || 0, source: saved.source || "kv" };
    cache.fxRates = { rates: RATES.rates, updated: RATES.updated, receivedAt: RATES.receivedAt, source: RATES.source };
    saveCache();
    console.log(`[fx] restored ${Object.keys(RATES.rates).length} rates from durable KV, source age ${Math.round((Date.now()-RATES.updated)/3600000)}h`);
  } catch (e) { console.warn("[fx] KV restore failed:", e.message || e); }
}
let heldFxTable = null; // deviating candidate awaiting confirmation
async function updateRates() {
  const sources = [
    ["open.er-api.com", async () => getJSON("https://open.er-api.com/v6/latest/USD")],
    ["exchangerate-api.com", async () => getJSON("https://api.exchangerate-api.com/v4/latest/USD")],
    // Independent CDN mirror (daily): lowercase codes incl. crypto;
    // keep only 3-letter codes, gate still validates the whole table.
    ["currency-api-cdn", async () => {
      const j = await getJSON("https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json");
      const rates = {};
      for (const [k, v] of Object.entries(j?.usd || {})) if (/^[a-z]{3}$/.test(k)) rates[k.toUpperCase()] = v;
      return { rates, date: j?.date };
    }],
  ];
  for (const [name, fn] of sources) {
    try {
      const payload = await fn();
      const candidate = payload?.rates;
      // Validate BEFORE publish (fx-table.js): per-rate sanity, peg
      // bands, deviation vs the last good table, coverage. A held
      // table never replaces the last good one; it is accepted only
      // when another fetch/source agrees with it (real devaluation),
      // and peg breaches never auto-confirm.
      const verdict = validateFxTable(candidate, RATES.updated ? RATES.rates : null);
      if (!verdict.ok) {
        const pegBreach = verdict.breaches.some((b) => b.kind === "peg");
        const confirmed = !pegBreach && verdict.rates && heldFxTable && fxTablesAgree(verdict.rates, heldFxTable);
        if (!confirmed) {
          if (verdict.rates && !pegBreach) heldFxTable = verdict.rates;
          lastFxCheck = { at: Date.now(), breaches: [...verdict.reasons, ...verdict.breaches.map((b) => `${b.cur}: ${b.rate} vs ${b.reference} (${b.devPct.toFixed(2)}%)`)] };
          console.error(`[fx-gate] table from ${name} held, last good kept: ${lastFxCheck.breaches.join("; ")}`);
          continue;
        }
        console.warn(`[fx-gate] deviating table from ${name} confirmed by agreement, accepting`);
      }
      heldFxTable = null;
      const receivedAt = Date.now();
      RATES = {
        base: "USD", rates: verdict.rates,
        updated: fxSourceUpdatedAt(payload, receivedAt) ?? receivedAt,
        receivedAt, source: name,
      };
      cache.fxRates = { rates: RATES.rates, updated: RATES.updated,
        receivedAt: RATES.receivedAt, source: RATES.source };
      saveCache();
      kvSet(FX_KV_KEY, JSON.stringify(cache.fxRates)).catch((e) => console.warn("[fx] KV persist failed:", e.message || e));
      if (verdict.dropped?.length) console.warn(`[fx-gate] dropped ${verdict.dropped.join(", ")}`);
      fxRetryAttempt = 0;
      if (verdict.rates.EGP) put("FX_USD_EGP", verdict.rates.EGP, "egp", name);
      checkFxTripwire(verdict.rates).catch(() => {}); // reference cross-check on the accepted table
      return;
    } catch (e) { console.warn(`rates from ${name} failed: ${e.message || e}`); }
  }
}
let fxRetryAttempt = 0;
// While no table has been accepted (cold cache + source/gate failure),
// retry with backoff 1m→2m→5m→10m cap instead of leaving /api/rates at
// 503 until the 8h cadence tick. Also re-check hourly when the table is
// >12h old (daily source, so 12h stale means fetches are failing).
function scheduleFxRetry() {
  const delays = [60e3, 120e3, 300e3, 600e3];
  const timer = setTimeout(async () => {
    if (!RATES.updated || Date.now() - RATES.updated > 12 * 3600e3) {
      fxRetryAttempt++;
      await loadFxFromKv().catch(() => {});
      if (!RATES.updated || Date.now() - RATES.updated > 12 * 3600e3) await updateRates().catch(() => {});
    }
    scheduleFxRetry();
  }, RATES.updated ? 3600e3 : delays[Math.min(fxRetryAttempt, delays.length - 1)]);
  if (timer.unref) timer.unref();
}
setImmediate(() => loadFxFromKv().then(() => updateRates()).then(() => updateIndustrial()));
setInterval(() => updateRates(), CADENCE_B["fx-table"].fetchMs); // 3x/day; source table is daily
scheduleFxRetry();
// ---------- data-integrity: FX deviation tripwire ----------
// The FX table multiplies into every local price and the paid /v1 API.
// Acceptance is gated BEFORE publish in updateRates() (fx-table.js:
// per-rate sanity, peg bands, deviation-vs-previous hold). This
// reference cross-check then runs on the ACCEPTED table as an alarm
// for slow drift the deviation gate cannot see. Legs:
//  - EUR, GBP, JPY, INR, TRY against the ECB reference via Frankfurter
//    (free, keyless, already used by the legacy pair rotation). Frankfurter
//    does not publish EGP or the Gulf currencies, so those are covered by:
//  - SAR / AED against their hard USD pegs (3.75 / 3.6725 — any real move
//    is a regime break), and KWD against the Central Bank of Kuwait
//    reference (0.3094 on 2026-12-09; the basket peg drifts only ±~0.25%,
//    so the 1% band is ~4x its observed movement).
// A deviation >1% on any leg is logged as [fx-tripwire], stored in
// lastFxCheck (exposed on /api/health), and surfaced by the freshness
// monitor below. EGP has no free machine-readable official reference; it
// stays covered by the acceptance test in updateRates() and the audit's
// CBE-band verification (FX-AND-SOURCE-INTEGRITY-AUDIT-2026-12-09).
const FX_TRIPWIRE_BAND = 0.01;
const FX_PEG_REFERENCE = { SAR: 3.75, AED: 3.6725, KWD: 0.3094 };
function fxBreaches(mine, ref) {
  const out = [];
  const legs = [
    ...["EUR", "GBP", "JPY", "INR", "TRY"].map((cur) => [cur, ref ? ref[cur] : null, "reference"]),
    ...Object.entries(FX_PEG_REFERENCE).map(([cur, peg]) => [cur, peg, "reference"]),
  ];
  for (const [cur, theirs, label] of legs) {
    const m = mine ? mine[cur] : null;
    if (!m || !theirs) continue;
    const dev = (m - theirs) / theirs;
    if (Math.abs(dev) > FX_TRIPWIRE_BAND) out.push(`${cur}: rate ${m} vs ${label} ${theirs} (${dev >= 0 ? "+" : ""}${(dev * 100).toFixed(2)}%)`);
  }
  return out;
}
async function checkFxTripwire(rates) {
  let ref = null;
  try {
    const j = await getJSON("https://api.frankfurter.app/latest?from=USD");
    if (j && j.rates) ref = j.rates;
  } catch (e) { console.warn(`[fx-tripwire] Frankfurter reference fetch failed: ${e.message || e}`); }
  const breaches = fxBreaches(rates, ref);
  lastFxCheck = { at: Date.now(), breaches };
  if (breaches.length) console.error(`[fx-tripwire] accepted FX table deviates >1% from reference — ${breaches.join("; ")}`);
}
scheduleCadence({ name: "industrial-scrape", market: "cme", openMs: CADENCE_B["industrial-scrape"].fetchMs, closedMs: CADENCE_B["industrial-scrape"].closedMs, guard: egressGuard, fn: updateIndustrial });
const runMonthly = () => loadMonthly({ bulkDaily, cache, saveCache }).catch((e) => console.warn("monthly update failed:", e.message || e));
setTimeout(runMonthly, 20000);
// Pink Sheet data changes monthly; a daily full-file refetch + DB rewrite
// was pure egress. Weekly re-check (conditional GET makes it cheaper still).
setInterval(runMonthly, CADENCE_B.pinksheet.fetchMs); // every 6 days (B): catch the monthly release earlier
// History backfill is automatic now: the coverage-driven scheduler sits
// right below the manual /api/admin/backfill route and runs a heal pass on
// boot and every 24 hours (thin symbols, stale tails, interior holes).
app.get("/api/rates", (req, res) => {
  if (limited(clientIp(req), "rates", 3000, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  if (!RATES.updated) return res.status(503).json({ error: "rates not ready" });
  sendJsonEtag(req, res, ratesPayload(), "public, max-age=0, s-maxage=300, stale-while-revalidate=600");
});

// ---------- history backfill from Yahoo (admin) ----------
const BACKFILL = Object.fromEntries(CATALOG.filter((c) => c.yahoo).map((c) => [c.sym, c.yahoo]));
async function backfillSymbol(sym, tk, range = "5y") {
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(tk)}?range=${range}&interval=1d`, { headers: YAHOO_HEADERS });
  const r = j?.chart?.result?.[0];
  const ts = r?.timestamp || [], q = r?.indicators?.quote?.[0] || {};
  const cl = q.close || [], op = q.open || [], hi = q.high || [], lo = q.low || [];
  const rows = [];
  for (let i = 0; i < ts.length; i++) {
    let v = cl[i];
    if (!isValidNumber(v)) continue;
    if (!validTimestamp(ts[i] * 1000)) continue; // Phase 5 (§5.4): never store a row on an invalid timestamp
    const c = BY_SYM[sym];
    v *= c.factor || 1;
    if (c.min != null && (v < c.min * 0.4 || v > c.max * 2.5)) continue; // skip obviously broken points
    const row = { day: new Date(ts[i] * 1000).toISOString().slice(0, 10), close: Number(v) };
    // Yahoo returns real open/high/low alongside the close — keep them, or the
    // daily candles have no body and no wick. A leg that is missing, invalid or
    // inconsistent is dropped, and that day falls back to close-only.
    if (isValidNumber(op[i]) && isValidNumber(hi[i]) && isValidNumber(lo[i])) {
      const f = c.factor || 1;
      row.open = Number(op[i] * f); row.high = Number(hi[i] * f); row.low = Number(lo[i] * f);
      if (row.high < row.low || row.high < Math.max(row.open, row.close) || row.low > Math.min(row.open, row.close)) { delete row.open; delete row.high; delete row.low; }
    }
    rows.push(row);
  }
  const inserted = await bulkDaily(sym, rows, "backfill:yahoo");
  const healed = await repairDailyOhlc(sym, rows).catch(() => 0); // fix flat candles stored by the old close-only backfill
  return healed ? `${inserted} (+${healed} ohlc healed)` : inserted;
}
app.post("/api/admin/backfill", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const range = ["1y", "2y", "5y", "10y", "max"].includes(req.body?.range) ? req.body.range : "5y";
  const only = Array.isArray(req.body?.only) ? req.body.only : null;
  // Manual override: a full pass over the requested symbols at the chosen
  // range, exactly as this endpoint always behaved — it now runs through
  // the same pass the automatic scheduler uses, so both paths heal (and
  // log) identically. The response shape is unchanged.
  const out = await runBackfillPass({ trigger: "manual", only, range });
  if (out === null) return res.status(409).json({ error: "a backfill pass is already running" });
  res.json({ ok: true, range, inserted: out });
});

// ---------- automatic history backfill (scheduler) ----------
// What "backfill" means in this codebase: the live feeds write TODAY's
// candle into price_daily as prices arrive (recordPrice in db.js), so the
// day-to-day series builds itself. Backfill is the other half — the
// historical depth behind today (years of daily candles for the charts,
// /v1/chart and the overview performance figures) plus healing: the days
// a feed outage, a deploy or a stalled source left missing inside a
// series. Until now the depth pass effectively waited for the owner to
// press the admin button (a boot-time top-up covered only symbols under
// 60 rows), so a hole could sit unhealed for weeks. This scheduler removes
// the human from that loop: a coverage check on boot and every 24 hours
// finds thin symbols, stale tails and interior holes, and heals each one
// through the SAME sources the manual pass uses — Yahoo daily history for
// the catalog symbols that carry a Yahoo ticker, FRED monthly (World Bank
// Pink Sheet fallback) for the six metals without a futures feed, and the
// daily Pink Sheet load for the 17 monthly series. Every pass is logged
// to backfill_runs and surfaced on /api/admin/status. The manual endpoint
// above stays as an override.
// Licensing note: the Yahoo leg is the existing pipeline the Phase 11
// audit flagged (R1). This change automates that pipeline; it adds NO new
// Yahoo flow and no new source of any kind.
const backfillState = { running: false, lastRunAt: null, lastTrigger: null, nextCheckAt: Date.now() + 60000, unhealable: [] };
const backfillSkipUntil = new Map(); // sym -> { holeFrom, until }: a hole that already refused one heal is not retried daily
// Symbols with no history source anywhere in this codebase (no Yahoo
// ticker, no FRED series, not a monthly Pink Sheet series): their rows
// exist only from live recording, so a hole there can be REPORTED on the
// admin status surface but never honestly filled after the fact.
const NO_HEAL_SOURCE = CATALOG.filter((c) => !c.yahoo && !FRED[c.sym] && !c.monthly).map((c) => c.sym);

// Per-symbol row count, span and interior holes (consecutive stored days
// more than 10 calendar days apart) in one pass over price_daily.
async function historyCoverage() {
  const rows = await dbSql`
    WITH agg AS (
      SELECT symbol, count(*)::int AS n, to_char(min(day), 'YYYY-MM-DD') AS first_day, to_char(max(day), 'YYYY-MM-DD') AS last_day
      FROM price_daily GROUP BY symbol
    ), gaps AS (
      SELECT symbol, to_char(lag(day) OVER (PARTITION BY symbol ORDER BY day), 'YYYY-MM-DD') AS gap_from,
             to_char(day, 'YYYY-MM-DD') AS gap_to,
             (day - lag(day) OVER (PARTITION BY symbol ORDER BY day))::int AS span
      FROM price_daily
    )
    SELECT a.symbol, a.n, a.first_day, a.last_day, g.gap_from, g.gap_to, g.span
    FROM agg a LEFT JOIN gaps g ON g.symbol = a.symbol AND g.gap_from IS NOT NULL AND g.span > 10`;
  const bySym = new Map();
  for (const r of rows) {
    if (!bySym.has(r.symbol)) bySym.set(r.symbol, { n: r.n, firstDay: r.first_day, lastDay: r.last_day, holes: [] });
    if (r.gap_from) bySym.get(r.symbol).holes.push({ from: r.gap_from, to: r.gap_to, span: r.span });
  }
  return bySym;
}

function rangeForAge(days) {
  if (days <= 366) return "1y";
  if (days <= 731) return "2y";
  if (days <= 1827) return "5y";
  if (days <= 3653) return "10y";
  return "max";
}

// The manual route's FRED leg, extracted unchanged: FRED monthly series,
// with the World Bank Pink Sheet monthly series as the fallback when the
// FRED host stalls — same honest monthly closes either way.
async function healFredSymbol(sym, id) {
  let rows, via = "backfill:fred-monthly";
  try { rows = await fetchFred(id); } catch (fredErr) {
    rows = await fetchPinksheetMonthly(sym).catch(() => null);
    if (!rows || !rows.length) return `skipped: ${fredErr.message || fredErr}; no pink-sheet fallback series`;
    via = "backfill:worldbank-pinksheet";
  }
  const n = await bulkDaily(sym, rows, via);
  return via === "backfill:fred-monthly" ? n : `${n} (worldbank-pinksheet fallback)`;
}

// One heal pass. Manual: every requested symbol at the caller's range (the
// historical behaviour). Auto: only what the coverage check flags, each at
// the smallest range covering the damage. Returns the per-symbol results
// map, or null when another pass is already running.
async function runBackfillPass({ trigger = "auto", only = null, range = null } = {}) {
  if (!dbEnabled || !dbSql || backfillState.running) return null;
  backfillState.running = true;
  const startedAt = Date.now();
  const out = {};
  try {
    let yahooTargets = null; // Map sym -> range (auto mode)
    const targetHoles = new Map(); // sym -> hole.from the auto target was aimed at
    let fredTargets = Object.keys(FRED);
    if (trigger !== "manual") {
      let cov;
      try { cov = await historyCoverage(); } catch (e) {
        // Without a trustworthy coverage read an auto pass would treat
        // every symbol as empty and refetch the world — skip the pass.
        console.warn("backfill coverage check failed — auto pass skipped:", e.message || e);
        return out;
      }
      const today = new Date().toISOString().slice(0, 10);
      const ageDays = (d) => Math.floor((Date.parse(today) - Date.parse(d)) / 86400000);
      yahooTargets = new Map();
      for (const sym of Object.keys(BACKFILL)) {
        const c = cov.get(sym);
        if (!c) { yahooTargets.set(sym, "max"); continue; } // no rows at all: full history
        if (c.n < 60) { yahooTargets.set(sym, "max"); continue; } // thin (e.g. a new asset): the old boot rule
        const hole = c.holes[0] || null;
        const skip = backfillSkipUntil.get(sym);
        if (hole) {
          if (!(skip && skip.until > Date.now() && skip.holeFrom === hole.from)) { yahooTargets.set(sym, rangeForAge(ageDays(hole.from))); targetHoles.set(sym, hole.from); }
        } else if (ageDays(c.lastDay) > 10) {
          yahooTargets.set(sym, rangeForAge(ageDays(c.lastDay))); // stale tail: the series stops early
        }
      }
      fredTargets = Object.keys(FRED).filter((sym) => {
        const c = cov.get(sym);
        return !c || c.n < 12 || ageDays(c.lastDay) > 70 || c.holes.some((h) => h.span > 70);
      });
      backfillState.unhealable = NO_HEAL_SOURCE.filter((sym) => (cov.get(sym)?.holes || []).length > 0);
      // The 17 monthly Pink Sheet series heal through the daily load
      // itself; if one has no rows at all, run that load now instead of
      // waiting for its next daily tick.
      if (CATALOG.some((c) => c.monthly && !cov.get(c.sym))) runMonthly();
    }
    const yahooEntries = trigger === "manual" ? Object.entries(BACKFILL).map(([sym, tk]) => [sym, tk, range]) : [...yahooTargets.entries()].map(([sym, r]) => [sym, BACKFILL[sym], r]);
    for (const [sym, tk, r] of yahooEntries) {
      if (only && !only.includes(sym)) continue;
      try { out[sym] = await backfillSymbol(sym, tk, r); } catch (e) { out[sym] = "error: " + (e.message || e); }
      // A targeted hole that inserted nothing is a market closure, not a
      // defect: do not refetch it every day for a week.
      if (trigger !== "manual" && targetHoles.has(sym) && parseInt(String(out[sym]), 10) === 0) {
        backfillSkipUntil.set(sym, { holeFrom: targetHoles.get(sym), until: Date.now() + 7 * 24 * 3600 * 1000 });
      }
      await new Promise((res2) => setTimeout(res2, 1500));
    }
    for (const sym of fredTargets) {
      if (only && !only.includes(sym)) continue;
      try { out[sym] = await healFredSymbol(sym, FRED[sym]); } catch (e) { out[sym] = "error: " + (e.message || e); }
    }
    backfillState.lastRunAt = startedAt;
    backfillState.lastTrigger = trigger;
    await recordBackfillRun(trigger, { startedAt, durationMs: Date.now() - startedAt, healed: out, unhealable: backfillState.unhealable }).catch(() => {});
    console.log(`backfill pass (${trigger}) done in ${Date.now() - startedAt}ms:`, out);
    return out;
  } finally {
    backfillState.running = false;
  }
}

async function backfillStatusView() {
  let last = null;
  try { last = await latestBackfillRun(); } catch { /* the status surface must not fail on the log read */ }
  return {
    automatic: true,
    running: backfillState.running,
    lastRunAt: backfillState.lastRunAt,
    lastTrigger: backfillState.lastTrigger,
    nextCheckAt: backfillState.nextCheckAt,
    lastPersistedRun: last ? { ts: last.ts, trigger: last.trigger, summary: last.summary } : null,
    unhealableHoles: backfillState.unhealable,
  };
}

async function scheduledBackfill(trigger) {
  backfillState.nextCheckAt = Date.now() + 24 * 3600 * 1000;
  try { await runBackfillPass({ trigger }); } catch (e) { console.warn("backfill pass failed:", e.message || e); }
}
setTimeout(() => scheduledBackfill("boot"), 60000);
setInterval(() => scheduledBackfill("daily"), 24 * 3600 * 1000);

// ---------- one-call overview for the website (prices + 24h change + 7-day sparkline) ----------
const OVERVIEW = CATALOG.map((c) => c.sym);
let overviewCache = { t: 0, body: null, hash: "" };
// Poll-cadence (2026-12-10): the website polls /api/overview every 15 s on
// fast asset classes. Render meters outbound BANDWIDTH, not requests, and
// the Hobby workspace allowance is 5 GB/mo — so unchanged polls must cost
// headers only. Three mechanisms: (1) this body rebuilds at most every
// 10 s and `updated` only moves when the items actually change, (2) a
// strong ETag over the items lets browsers revalidate to a 304, (3) the
// ?lite=1 variant carries only the fields a poll repaint needs. Render's
// load balancer already brotli/gzip-compresses, so no compression
// middleware is added here.
async function buildOverviewBody() {
  if (overviewCache.body && Date.now() - overviewCache.t < 10000) return overviewCache.body;
  let st = null;
  try { st = await overviewStats(); } catch (e) { console.error("overview stats error", e.message || e); }
  const today = new Date().toISOString().slice(0, 10);
  const histBy = {};
  for (const h of st?.hist || []) (histBy[h.symbol] ||= []).push(h);
  const items = {};
  for (const sym of OVERVIEW) {
    const cur = cache.prices[sym];
    // DB-down fallback (Neon quota): the in-memory daily history (one live
    // close per day, persisted in cache.json) still yields an honest
    // changePct/spark instead of null/empty for the whole catalog.
    const hist = (histBy[sym] && histBy[sym].length) ? histBy[sym]
      : (cache.history?.[sym] || []).map((h) => ({ date: h.date, value: h.value, src: "live-cache" }));
    const closes = hist.map((h) => h.value);
    const price = cur ? cur.price : closes[closes.length - 1] ?? null;
    // Gold/silver are fed from spot sources while history is futures, so skip the change until a live-recorded previous close exists.
    const prevRow = [...hist].reverse().find((h) => h.date < today);
    // changePct is read as the short-horizon (day) move everywhere it is
    // displayed. overviewStats now also returns the last closes of series
    // with no row in 12 days (monthly/manual — for their spark), so the
    // previous row can be a month or more old: a month-over-month or
    // stale-feed move must not be presented as the day move (same honesty
    // rule that nulls perf d7/d30 for monthly below). 4 days covers a
    // long weekend/holiday gap for daily series.
    const prevAgeDays = prevRow ? (Date.parse(today) - Date.parse(prevRow.date)) / 86400000 : Infinity;
    const comparable = prevRow && prevAgeDays <= 4 && (!String(prevRow.src || "").startsWith("backfill") || !["GOLD", "SILVER"].includes(sym));
    const pc = (ref) => (price && ref ? Number((((price - ref) / ref) * 100).toFixed(2)) : null);
    const ag = st?.agg[sym];
    const perf = st ? { d7: pc(st.refs.d7[sym]?.close), d30: pc(st.refs.d30[sym]?.close), d90: pc(st.refs.d90[sym]?.close), ytd: pc(st.refs.ytd[sym]?.close), y1: pc(st.refs.y1[sym]?.close), y5: pc(st.refs.y5[sym]?.close) }
      : { d7: pc(hist[Math.max(0, hist.length - 8)]?.value), d30: pc(hist[0]?.value), d90: null, ytd: null, y1: null, y5: null };
    // Monthly averages are stamped with the first day of their data
    // month, so the d7/d30 references land on the current row itself and
    // perf came out exactly 0 — a fabricated "moved 0.00% in the past
    // week" on every monthly asset page, not a measurement. y1 likewise
    // reused the ytd reference row (11 months between two monthly
    // averages, not a year). Null the horizons a monthly series cannot
    // honestly state; d90/ytd/y5 keep real, distinct references. The
    // page templates already skip null perf values.
    if (BY_SYM[sym]?.monthly) { perf.d7 = null; perf.d30 = null; perf.y1 = null; }
    // Phase 5 (§5.1/§5.2): every overview price carries the standard
    // data model — status taxonomy, delay and exchange status, expected
    // update interval, provider and validation timestamp (data-quality.js).
    const model = priceModel(sym, cur || (closes.length ? { price, src: "history", t: null } : null));
    items[sym] = {
      price, unit: cur?.unit || (BY_SYM[sym]?.index ? "points" : "usd"), src: cur ? publicSrc(cur.src) : (closes.length ? "history" : null), t: cur?.t || null,
      stale: model.stale,
      status: model.dataStatus, delayStatus: model.delayStatus, exchangeStatus: model.exchangeStatus,
      updateIntervalSec: model.updateIntervalSec, provider: model.provider, validated: model.validatedTimestamp,
      changePct: comparable ? pc(prevRow.value) : null,
      spark: closes.slice(-8),
      perf, hi52: ag?.hi52 ?? null, lo52: ag?.lo52 ?? null, ath: ag?.ath ?? null, athDay: ag?.ath_day ?? null, atl: ag?.atl ?? null, atlDay: ag?.atl_day ?? null, since: ag?.since ?? null,
    };
  }
  const hash = crypto.createHash("sha1").update(JSON.stringify(items)).digest("hex");
  const changed = hash !== overviewCache.hash;
  const body = { updated: changed || !overviewCache.body ? Date.now() : overviewCache.body.updated, items };
  overviewCache = { t: Date.now(), body, hash };
  return body;
}
// Single-flight (brief.js/monthly.js pattern): the 10 s cache check above
// was check-then-build with no sharing — the build's first step awaits
// overviewStats(), so at cache expiry every concurrent caller (overview
// polls, crypto-board, brief/card/telegram mounts, the 60 s warmer) ran
// its own full rebuild: one overviewStats round-trip plus the 157-asset
// walk and items hash each, exactly when the cache was cold. Concurrent
// callers now share the one in-flight build and its body object (the
// same object a cache hit already handed every caller), the slot clears
// when it settles success or failure so a failed build retries on the
// next call, and nothing else changes: the 10 s cache, `updated` moving
// only on an items-hash change, and the ETag derivation below are
// untouched — a sequential call inside 10 s still returns the cached
// body without rebuilding.
const getOverviewBody = singleFlight(buildOverviewBody);
// Pre-serialised payloads with strong ETags (quoted, so they survive
// Render/Cloudflare handling that strips weak validators). The ETag is
// over the data only — never over `updated` — so a rebuild with identical
// prices still revalidates to 304.
const payloadCache = new Map();
function jsonPayload(key, value) {
  const json = JSON.stringify(value);
  const hit = payloadCache.get(key);
  if (hit && hit.json === json) return hit;
  const entry = { json, etag: '"' + crypto.createHash("sha1").update(json).digest("hex") + '"' };
  payloadCache.set(key, entry);
  return entry;
}
function sendJsonEtag(req, res, payload, cacheControl) {
  res.set({ "Cache-Control": cacheControl, ETag: payload.etag, "Content-Type": "application/json; charset=utf-8" });
  const inm = req.headers["if-none-match"];
  if (inm && inm.split(",").map((x) => x.trim().replace(/^W\//, "")).includes(payload.etag)) return res.status(304).end();
  return res.send(payload.json);
}
function ratesPayload() {
  // Owner rule: RATES.source is an upstream host name internally; the
  // public payload carries the neutral source only.
  return jsonPayload("rates", { ...RATES, source: "Radar Price" });
}
// stale/status are functions of wall-clock time, but the overview body is
// built at most every 10 s and then shared-cached (s-maxage=10 + swr=30):
// a BTC/ETH feed crossing its 60 s honesty window inside that span kept
// reporting stale:false / near-real-time from the baked body while
// /api/freshness (computed per request) already said delayed — the two
// endpoints contradicted each other in the same minute (2026-12-24).
// Re-derive stale at serve time from each item's own t/src (public src
// keeps the monthly/manual/history classes staleWindowMs keys on, and
// BTC/ETH key on symbol), downgrading a live status to delayed when the
// window has passed. Only flipped items are cloned; an unchanged body is
// returned as-is so its ETag stays stable.
function refreshOverviewStale(body, now = Date.now()) {
  let items = null;
  for (const [sym, it] of Object.entries(body.items)) {
    const stale = !(typeof it.t === "number" && it.t > 0 && it.t <= now + 5 * 60 * 1000) || now - it.t > staleWindowMs({ src: it.src, t: it.t }, sym);
    if (stale === it.stale) continue;
    items ||= { ...body.items };
    const next = { ...it, stale };
    if (stale && (next.status === "real-time" || next.status === "near-real-time")) { next.status = "delayed"; next.delayStatus = "delayed"; }
    items[sym] = next;
  }
  return items ? { ...body, items } : body;
}
async function overviewPayload(lite, since) {
  const body = refreshOverviewStale(await getOverviewBody());
  if (!lite) return jsonPayload("overview", body);
  // Delta polls: BTC/ETH now move every 15 s, so the full item set changes
  // on almost every poll and ETag alone would rarely 304. With ?since=<ms>
  // only symbols whose feed timestamp moved are sent (typically BTC/ETH
  // plus a handful); the client merges them and resyncs with a full lite
  // payload every 5 min, bounding any drift from history-tier rows.
  const items = {};
  for (const [sym, it] of Object.entries(body.items)) {
    if (since && !(typeof it.t === "number" && it.t > since - 5000)) continue;
    items[sym] = { price: it.price, unit: it.unit, t: it.t, stale: it.stale, changePct: it.changePct, spark: it.spark };
  }
  return jsonPayload(since ? "overview-delta" : "overview-lite", { updated: body.updated, items });
}
app.get("/api/overview", async (req, res) => {
  if (limited(clientIp(req), "overview", 3000, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const since = req.query.lite === "1" ? Number(req.query.since) || 0 : 0;
  sendJsonEtag(req, res, await overviewPayload(req.query.lite === "1", since), "public, max-age=0, s-maxage=10, stale-while-revalidate=30");
});

// Phase 4 slice A: push ONE bundled snapshot (all assets + rates) to
// Cloudflare R2 every 15 s (adaptive 30/60 s on egress pace) so site,
// app and API subscribers distribute from the edge and Render free
// egress stops scaling with audience. Env-gated OFF without the R2
// env (docs/snapshot-push-owner.md); collection stays here.
const snapshotPusher = new SnapshotPusher({
  cfg: snapshotPushConfig(process.env),
  getOverview: async () => refreshOverviewStale(await getOverviewBody()),
  getRates: () => ({ ...RATES, source: "Radar Price" }),
  egressStatus: () => egressGuard.status(),
  onEgress: (bytes, kind) => { egressGuard.record(bytes, kind); cache.egress = egressGuard.serialize(); },
});
if (snapshotPusher.start()) console.log("[snapshot-push] R2 snapshot push enabled (15s adaptive)");
else console.log("[snapshot-push] disabled (R2 env not set or SNAPSHOT_PUSH=off)");

// Compact crypto-board payload for /{lang}/crypto/ (2026-12-10): the 39
// catalogue coins as [symbol, priceUSD, change24hPct, feedTs] arrays
// (~1.6 KB), no source/provider fields. The page polls every 30 s (the
// fast-surface check interval); the s-maxage=30 shared-cache header lets
// the CDN edge absorb those polls (one origin hit per 30 s) instead of
// metering every visitor against
// the origin bandwidth allowance. Values come from the same overview body
// the asset pages use, so the board can never disagree with them.
const CRYPTO_SYMS = CATALOG.filter((c) => c.kind === "crypto").map((c) => c.sym);
app.get("/api/crypto-board", async (req, res) => {
  if (limited(clientIp(req), "crypto-board", 3000, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  const body = await getOverviewBody();
  const coins = CRYPTO_SYMS.map((sym) => {
    const it = body.items[sym] || {};
    return [sym, it.price ?? null, it.changePct ?? null, it.t ?? null];
  });
  sendJsonEtag(req, res, jsonPayload("crypto-board", { updated: body.updated, coins }), "public, max-age=0, s-maxage=30, stale-while-revalidate=60");
});

// ---------- daily video post (Telegram channel -> site embed) ----------
// The admin posts the rendered daily-brief MP4 (file upload or a URL the
// server fetches itself); the server sends it to the Telegram channel via
// the bot and stores a pointer row. The site's brief block and gold page
// read /api/video/latest and embed the post with Telegram's official
// widget. No row = no embed (no placeholder, per the owner's rule).
let videoTableReady = false;
async function ensureVideoPosts() {
  if (!dbSql) return false;
  if (!videoTableReady) {
    await dbSql`CREATE TABLE IF NOT EXISTS video_posts (channel TEXT, message_id BIGINT, url TEXT, at TIMESTAMPTZ DEFAULT now())`;
    // Owner order 2026-12-12: video bytes live on Cloudflare (R2/KV, see
    // video-storage.js), NEVER in Neon — the BYTEA copy burned the free
    // public-network transfer quota. The DB keeps metadata only: sha,
    // video_url, poster_url, size (+ url/at = Telegram post/publish time).
    // mp4/poster BYTEA columns are legacy-only: read exactly once by the
    // one-time migration below, then nulled; nothing writes them anymore.
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS mp4 BYTEA`;
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS poster BYTEA`;
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS sha TEXT`;
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS video_url TEXT`;
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS poster_url TEXT`;
    await dbSql`ALTER TABLE video_posts ADD COLUMN IF NOT EXISTS size BIGINT`;
    videoTableReady = true;
  }
  return true;
}

// Cloudflare video storage config from env (Render). Unconfigured =
// publish refuses (503) rather than falling back to DB bytes.
const videoStorage = () => videoStorageConfig();
// One-time migration of the pre-2026-12-12 episode whose bytes still sit
// in Neon: upload them to Cloudflare once, store URL metadata, null the
// BYTEA. Idempotent and single-flight; triggered by the admin endpoint
// or lazily by the first file request after Cloudflare env is set, so
// the current episode self-migrates with no owner/cron re-render.
let videoMigrationInFlight = null;
function migrateLegacyVideo() {
  if (videoMigrationInFlight) return videoMigrationInFlight;
  videoMigrationInFlight = (async () => {
    const cfg = videoStorage();
    if (!cfg.mode) return { migrated: false, reason: "video_storage_not_configured" };
    await ensureVideoPosts();
    const rows = await dbSql`SELECT mp4, poster, sha, at, url FROM video_posts WHERE mp4 IS NOT NULL ORDER BY at DESC LIMIT 1`;
    if (!rows.length || !rows[0].mp4) return { migrated: false, reason: "no_legacy_bytes" };
    const buf = Buffer.isBuffer(rows[0].mp4) ? rows[0].mp4 : Buffer.from(rows[0].mp4);
    const posterBuf = rows[0].poster ? (Buffer.isBuffer(rows[0].poster) ? rows[0].poster : Buffer.from(rows[0].poster)) : null;
    const sha = rows[0].sha || crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
    const up = await uploadVideoAssets(cfg, { buf, posterBuf, sha });
    await dbSql`UPDATE video_posts SET sha = ${sha}, video_url = ${up.videoUrl}, poster_url = ${up.posterUrl}, size = ${buf.length}, mp4 = NULL, poster = NULL WHERE at = ${rows[0].at}`;
    await dbSql`UPDATE video_posts SET mp4 = NULL, poster = NULL WHERE mp4 IS NOT NULL`;
    videoLatestCache.invalidate(); videoBytesCache.clear();
    return { migrated: true, sha, size: buf.length, ...up, ...videoPublishFields(rows[0].at) };
  })().finally(() => { videoMigrationInFlight = null; });
  return videoMigrationInFlight;
}

// ---------- durable key/value store (app_kv) ----------
// Lazily created, mirroring ensureVideoPosts above. First consumer: the
// Telegram brief's dedupe day — telegram.js receives kvGet/kvSet through
// its mount deps. The brief used to dedupe on telegram-state.json, which
// sits on this host's ephemeral filesystem and is wiped by every redeploy
// (the data bot's price commits auto-deploy several times a day), so the
// brief re-fired repeatedly. Postgres survives deploys; the state file
// remains telegram.js's fallback when the DB is unconfigured.
let kvTableReady = false;
async function ensureAppKv() {
  if (!dbSql) return false;
  if (!kvTableReady) {
    await dbSql`CREATE TABLE IF NOT EXISTS app_kv (key TEXT PRIMARY KEY, value TEXT)`;
    kvTableReady = true;
  }
  return true;
}
// app_kv reads are served from a write-through memory cache refreshed on
// the database cadence window: the 5-minute telegram/digest checks and the
// partner/badge config reads no longer wake the database by themselves.
// Own writes update the cache immediately, so config changes and the brief
// dedupe day are never stale inside this process.
const kvCache = new Map(); // key -> {value, expiresAt}
const kvPersistTimers = new Map(); // key -> timer (deferred writes)
async function kvGet(key) {
  const hit = kvCache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.value;
  if (!(await ensureAppKv())) return hit ? hit.value : null;
  const rows = await dbSql`SELECT value FROM app_kv WHERE key = ${key}`;
  const value = rows.length ? rows[0].value : null;
  kvCache.set(key, { value, expiresAt: alignedExpiry(Date.now(), DB_WINDOW_MS) });
  return value;
}
async function kvSet(key, value, opts = {}) {
  kvCache.set(key, { value, expiresAt: alignedExpiry(Date.now(), DB_WINDOW_MS) });
  if (opts.defer) {
    // Loss-tolerant counters (partner clicks): persist in the next cadence
    // window instead of waking the database per click. A crash can lose
    // up to one window of clicks; config/dedupe writes never defer.
    if (!kvPersistTimers.has(key)) {
      const delay = Math.max(0, nextWindowBoundary(Date.now(), DB_WINDOW_MS) - Date.now());
      const timer = setTimeout(() => {
        kvPersistTimers.delete(key);
        const cur = kvCache.get(key);
        if (cur && cur.value != null) kvSet(key, cur.value).catch(() => {});
      }, delay);
      timer.unref?.();
      kvPersistTimers.set(key, timer);
    }
    return;
  }
  if (!(await ensureAppKv())) return;
  await dbSql`INSERT INTO app_kv (key, value) VALUES (${key}, ${value}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

// ---- Partner (affiliate) placements: owner-managed, ships OFF ----
// Config lives in app_kv ("partners_config"); click counts in
// "partners_clicks". Public endpoint serves only the sanitised public
// view (enabled partners with real https links); admin endpoints use
// the same token/session gate as every other admin route. Passkey and
// token flows are untouched.
const PARTNERS_KV_KEY = "partners_config";
const PARTNER_CLICKS_KV_KEY = "partners_clicks";
async function loadPartnerConfig() {
  try {
    const raw = await kvGet(PARTNERS_KV_KEY);
    if (raw) return sanitizePartnerConfig(JSON.parse(raw)).config;
  } catch {}
  return defaultPartnerConfig();
}
app.get("/api/partners", async (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(publicPartnerConfig(await loadPartnerConfig()));
});
// Click counts are authoritative in this process after a one-time seed
// load: the old read-modify-write awaited kvGet per click, so concurrent
// clicks each incremented the same stale snapshot and the later kvSet
// silently overwrote the earlier increment. Increments here are
// synchronous Map updates (serialized by the event loop, first load
// shared through one promise), and persistence rides the existing
// deferred kvSet flush — a crash can still lose up to one cadence
// window of clicks, exactly as the deferred write already allowed.
let partnerClicks = null; // Map<partnerId, count>, null until seeded
let partnerClicksLoad = null;
async function bumpPartnerClick(id) {
  if (!partnerClicks) {
    partnerClicksLoad ??= (async () => {
      let seed = {};
      try { const raw = await kvGet(PARTNER_CLICKS_KV_KEY); if (raw) seed = JSON.parse(raw); } catch {}
      const m = new Map();
      if (seed && typeof seed === "object")
        for (const [k, v] of Object.entries(seed)) if (Number.isFinite(Number(v))) m.set(k, Number(v));
      partnerClicks = m;
    })();
    await partnerClicksLoad;
  }
  partnerClicks.set(id, (partnerClicks.get(id) || 0) + 1);
  await kvSet(PARTNER_CLICKS_KV_KEY, JSON.stringify(Object.fromEntries(partnerClicks)), { defer: true });
}
app.post("/api/partners/click", async (req, res) => {
  if (limited(clientIp(req), "partner-click", 30, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  // sendBeacon posts text/plain; body may arrive as string or object.
  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
  const id = String(body?.partner || "");
  // Only a partner the public config actually serves (globally enabled,
  // partner enabled, real https link) may collect clicks — a registry id
  // that is disabled or linkless used to count clicks nobody could make.
  const pub = publicPartnerConfig(await loadPartnerConfig());
  if (!Object.hasOwn(pub.partners, id)) return res.status(400).json({ error: "unknown partner" });
  try { await bumpPartnerClick(id); } catch {}
  res.json({ ok: true });
});
app.get("/api/admin/partners", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  let clicks = {};
  try { const raw = await kvGet(PARTNER_CLICKS_KV_KEY); if (raw) clicks = JSON.parse(raw); } catch {}
  res.json({ config: await loadPartnerConfig(), registry: PARTNER_REGISTRY, pageTypes: PAGE_TYPES, clicks, db: dbEnabled });
});
app.post("/api/admin/partners", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const { config, errors } = sanitizePartnerConfig(req.body || {});
  await kvSet(PARTNERS_KV_KEY, JSON.stringify(config));
  res.json({ ok: true, config, errors });
});

// ---- Local-price embed badges: owner-managed, ON by default (Phase 7) ----
// Same pattern as partners above: config in app_kv
// ("embed_badges_config"), default { enabled: true }; while off the
// variant params on /embed/:symbol are ignored (legacy USD card),
// /embed/badge.svg 404s and the widget-page generator stays hidden.
// Env EMBED_BADGES_ENABLED=1/0, when set, wins over kv (deploy-time
// force on/off). See embed-badge.js for the full contract.
const EMBED_BADGES_KV_KEY = "embed_badges_config";
let badgeCfgCache = { t: 0, cfg: null };
async function loadBadgeConfig() {
  if (badgeCfgCache.cfg && Date.now() - badgeCfgCache.t < 60 * 1000) return badgeCfgCache.cfg;
  let cfg = defaultBadgeConfig();
  try {
    const raw = await kvGet(EMBED_BADGES_KV_KEY);
    if (raw) cfg = sanitizeBadgeConfig(JSON.parse(raw)).config;
  } catch {}
  badgeCfgCache = { t: Date.now(), cfg };
  return cfg;
}
app.get("/api/admin/embed-badges", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  res.json({ config: await loadBadgeConfig(), envOverride: process.env.EMBED_BADGES_ENABLED ?? null, db: dbEnabled });
});
app.post("/api/admin/embed-badges", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const { config, errors } = sanitizeBadgeConfig(req.body || {});
  await kvSet(EMBED_BADGES_KV_KEY, JSON.stringify(config));
  badgeCfgCache = { t: Date.now(), cfg: config };
  res.json({ ok: true, config, errors });
});
// Minimal multipart reader for the one file field of an admin upload: the
// JSON / urlencoded parsers leave a multipart body unread, so the raw
// stream is collected here (the size cap is enforced while reading) and
// the first part carrying a filename is taken as the video.
function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0, dead = false;
    req.on("data", (c) => {
      if (dead) return;
      n += c.length;
      if (n > maxBytes) { dead = true; reject(Object.assign(new Error("file too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => { if (!dead) resolve(Buffer.concat(chunks)); });
    req.on("error", (e) => { if (!dead) { dead = true; reject(e); } });
  });
}
function extractMultipartFiles(body, contentType) {
  const files = [];
  const m = /boundary=(?:"([^"]+)"|([^;]+))/.exec(String(contentType || ""));
  if (!m) return files;
  const boundary = Buffer.from(`--${m[1] || m[2]}`);
  let pos = 0;
  while (pos < body.length) {
    const start = body.indexOf(boundary, pos);
    if (start < 0) break;
    const headEnd = body.indexOf("\r\n\r\n", start);
    if (headEnd < 0) break;
    const head = body.subarray(start + boundary.length, headEnd).toString("utf8");
    const dataStart = headEnd + 4;
    const next = body.indexOf(boundary, dataStart);
    if (next < 0) break;
    if (/filename=/.test(head)) {
      const filename = /filename="([^"]*)"/.exec(head)?.[1] || "brief.mp4";
      const type = (/content-type:\s*([^\r\n]+)/i.exec(head)?.[1] || "").trim().toLowerCase();
      const name = /name="([^"]+)"/.exec(head)?.[1] || "";
      files.push({ name, buf: body.subarray(dataStart, Math.max(dataStart, next - 2)), filename, type });
    }
    pos = next;
  }
  return files;
}
function extractMultipartFile(body, contentType) {
  return extractMultipartFiles(body, contentType)[0] || null;
}
// Text fields from a multipart body (caption extras ride along with the
// video file part). Returns { name: value } for non-file parts only.
function extractMultipartFields(body, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/.exec(String(contentType || ""));
  if (!m) return {};
  const boundary = Buffer.from(`--${m[1] || m[2]}`);
  const out = {};
  let pos = 0;
  while (pos < body.length) {
    const start = body.indexOf(boundary, pos);
    if (start < 0) break;
    const headEnd = body.indexOf("\r\n\r\n", start);
    if (headEnd < 0) break;
    const head = body.subarray(start + boundary.length, headEnd).toString("utf8");
    const dataStart = headEnd + 4;
    const next = body.indexOf(boundary, dataStart);
    if (next < 0) break;
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (name && !/filename=/.test(head)) out[name] = body.subarray(dataStart, Math.max(dataStart, next - 2)).toString("utf8");
    pos = next;
  }
  return out;
}
app.post("/api/admin/telegram-video", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbSql) return res.status(503).json({ error: "storage unavailable" });
  const MAX_VIDEO = 50 * 1024 * 1024;
  try {
    let buf = null, filename = "brief.mp4", captionExtras = {}, posterBuf = null;
    const ct = String(req.headers["content-type"] || "");
    if (ct.includes("multipart/form-data")) {
      const body = await readRawBody(req, MAX_VIDEO + 1024 * 1024);
      captionExtras = extractMultipartFields(body, ct);
      const files = extractMultipartFiles(body, ct);
      const part = files.find((f) => f.name === "video") || files[0];
      const poster = files.find((f) => f.name === "poster");
      if (poster && poster.buf.length && poster.buf.length <= 2 * 1024 * 1024) posterBuf = poster.buf;
      if (!part) return res.status(400).json({ ok: false, error: "no file part in upload" });
      if (part.type && !part.type.startsWith("video/")) return res.status(400).json({ ok: false, error: "uploaded part is not a video" });
      buf = part.buf; filename = part.filename || filename;
    } else if (req.body && req.body.url) {
      captionExtras = req.body;
      let u;
      try { u = new URL(String(req.body.url)); } catch { return res.status(400).json({ ok: false, error: "invalid url" }); }
      if (u.protocol !== "https:") return res.status(400).json({ ok: false, error: "https url required" });
      // Bounded fetch: this was the one outbound call left without a
      // timeout, and its 50 MB cap was checked only AFTER arrayBuffer()
      // had loaded the whole body (Content-Length is absent on chunked
      // responses and is the compressed size under gzip), so a huge or
      // endless video/mp4 body grew process memory without limit and a
      // hung host held the request forever. 120 s matches the sendVideo
      // upload bound; the streamed reader enforces MAX_VIDEO as bytes
      // arrive and cancels the body the moment it is passed (413 via
      // the outer catch, same as the old post-load check). Early exits
      // discard the unread body so its socket is released at once.
      const r = await fetch(u.href, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) { discardResponseBody(r); return res.status(502).json({ ok: false, error: `fetch failed: ${r.status}` }); }
      const type = String(r.headers.get("content-type") || "").toLowerCase();
      if (!type.startsWith("video/") && !type.includes("mp4")) { discardResponseBody(r); return res.status(400).json({ ok: false, error: "url did not return a video" }); }
      if (Number(r.headers.get("content-length") || 0) > MAX_VIDEO) { discardResponseBody(r); return res.status(413).json({ ok: false, error: "file too large" }); }
      buf = await readResponseBodyCapped(r, MAX_VIDEO);
      const base = path.basename(u.pathname).replace(/[^\w.\-]+/g, "");
      if (base.toLowerCase().endsWith(".mp4")) filename = base;
    } else {
      return res.status(400).json({ ok: false, error: "send a multipart video upload or a JSON {url}" });
    }
    if (!buf || !buf.length) return res.status(400).json({ ok: false, error: "empty video" });
    if (buf.length > MAX_VIDEO) return res.status(413).json({ ok: false, error: "file too large" });
    // The t.me link needs the channel's public @username; validate BEFORE
    // posting so a numeric channel id fails without a channel post.
    const uname = String(process.env.TELEGRAM_CHANNEL_ID || "").replace(/^@/, "").trim();
    if (!/^[A-Za-z0-9_]{5,}$/.test(uname)) return res.status(400).json({ ok: false, error: "TELEGRAM_CHANNEL_ID must be a public @username to build the t.me link" });
    // Caption: the bilingual daily brief (the combined text when the
    // brief builder provides one) plus caption extras — hashtags at the
    // end and the AI disclosure, both defaulted in buildVideoCaption and
    // overridable per post. JSON body fields or multipart text fields:
    // captionExtra (free text), hashtags (string/array; "" omits),
    // aiDisclosure (string; false/"" omits). Multipart values arrive as
    // strings, so "false"/"0" there mean omit.
    let briefCaption = "";
    try {
      const texts = buildBriefTexts({ overview: await getOverviewBody(), rates: RATES.rates || {} });
      if (texts) briefCaption = String(texts.combined || `${texts.ar}\n\n➖ ➖ ➖\n\n${texts.en}`);
    } catch { /* a missing brief never blocks the video */ }
    const extras = { ...captionExtras };
    if (typeof extras.aiDisclosure === "string" && /^(false|0|no)$/i.test(extras.aiDisclosure.trim())) extras.aiDisclosure = false;
    const caption = buildVideoCaption(briefCaption, extras);
    // Bytes go to Cloudflare first (owner order 2026-12-12: never Neon).
    // Unconfigured/failed storage aborts BEFORE the Telegram post, so a
    // retry never double-posts and yesterday's episode stays up.
    const cfg = videoStorage();
    if (!cfg.mode) return res.status(503).json({ ok: false, error: "video storage not configured (Cloudflare KV/R2 env missing); refusing to store video in database" });
    const sha = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
    let up;
    try { up = await uploadVideoAssets(cfg, { buf, posterBuf, sha }); }
    catch (e) { console.error("video storage upload error", e.code || e.message || e, e.status || ""); return res.status(502).json({ ok: false, error: "video storage upload failed" }); }
    const sent = await sendChannelVideo(buf, filename, caption);
    if (!sent.ok) return res.status(502).json({ ok: false, error: sent.reason || "telegram send failed" });
    if (sent.messageId == null) return res.status(502).json({ ok: false, error: "telegram returned no message_id" });
    const url = `https://t.me/${uname}/${sent.messageId}`;
    await ensureVideoPosts();
    const prev = await dbSql`SELECT sha FROM video_posts WHERE url IS NOT NULL ORDER BY at DESC LIMIT 1`;
    // Metadata only — no file bytes ever enter the database again.
    const inserted = await dbSql`INSERT INTO video_posts (channel, message_id, url, sha, video_url, poster_url, size) VALUES (${process.env.TELEGRAM_CHANNEL_ID || ""}, ${sent.messageId}, ${url}, ${sha}, ${up.videoUrl}, ${up.posterUrl}, ${buf.length}) RETURNING at`;
    // Zero any legacy BYTEA left on older rows.
    await dbSql`UPDATE video_posts SET mp4 = NULL, poster = NULL WHERE mp4 IS NOT NULL`;
    if (prev[0]?.sha && prev[0].sha !== sha) deleteVideoAssets(cfg, prev[0].sha).catch(() => {});
    videoLatestCache.invalidate(); videoBytesCache.clear();
    res.json({ ok: true, url, videoUrl: up.videoUrl, ...(up.posterUrl ? { posterUrl: up.posterUrl } : {}), storage: up.storage, sha, size: buf.length, ...videoPublishFields(inserted[0]?.at) });
  } catch (e) {
    if (e && e.status === 413) return res.status(413).json({ ok: false, error: "file too large" });
    console.error("telegram-video error", e.message || e);
    res.status(500).json({ ok: false, error: "failed" });
  }
});
// Latest-video pointer: cadence-window snapshot (invalidated on publish),
// so site polls of this endpoint do not wake the database.
const videoLatestCache = new CadenceCache({
  windowMs: DB_WINDOW_MS,
  load: async () => {
    await ensureVideoPosts();
    const rows = await dbSql`SELECT url, at, sha, video_url, poster_url, size, (mp4 IS NOT NULL) AS has_mp4, (poster IS NOT NULL) AS has_poster, octet_length(mp4) AS legacy_size FROM video_posts WHERE url IS NOT NULL ORDER BY at DESC LIMIT 1`;
    if (!rows.length) return null;
    const r = rows[0];
    // publishedAt/publishedDate: the stored row's publish instant +
    // Riyadh calendar date, so the player can label the fixed prices
    // in the episode with the date they are as of (owner 2026-12-11).
    // `at` kept for compatibility, normalized to the same ISO instant.
    const pub = videoPublishFields(r.at);
    const base = { url: r.url, at: pub.publishedAt ?? r.at, ...pub, sha: r.sha || null };
    if (r.video_url) return { ...base, videoUrl: r.video_url, mime: "video/mp4", size: Number(r.size) || null, storage: isAbsoluteHttpUrl(r.video_url) ? "cloudflare-r2" : "cloudflare-kv", ...(r.poster_url ? { posterUrl: r.poster_url } : {}) };
    // Transitional: episode published before Cloudflare storage existed.
    // Its bytes migrate on first file request once env is set (see
    // migrateLegacyVideo); until then the old endpoint serves it.
    if (r.has_mp4) return { ...base, videoUrl: `/api/video/latest.mp4?v=${r.sha || ""}`, mime: "video/mp4", size: Number(r.legacy_size) || null, storage: "legacy-db", ...(r.has_poster ? { posterUrl: `/api/video/latest.jpg?v=${r.sha || ""}` } : {}) };
    return base;
  },
});
app.get("/api/video/latest", async (req, res) => {
  if (limited(clientIp(req), "video", 3000, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  if (!dbSql) return res.status(404).json({ error: "no video" });
  try {
    const latest = await videoLatestCache.get();
    if (!latest) return res.status(404).json({ error: "no video" });
    res.json(latest);
  } catch (e) { console.error("video latest error", e.message || e); res.status(503).json({ error: "video temporarily unavailable" }); }
});
// Direct MP4/poster serving for the native site player. Bytes live on
// Cloudflare (owner order 2026-12-12), never in Neon:
//  - R2 mode: stored URL is absolute; this endpoint 302-redirects to it
//    so pages/bookmarks built on /api/video/latest.mp4 keep working and
//    viewers stream straight from Cloudflare (zero Render/Neon egress).
//  - KV mode: KV has no public URL, so read the value once per sha per
//    process into memory and serve Range/ETag/304 from there; the
//    versioned URL (?v=<sha>) + immutable caching lets the Cloudflare
//    edge absorb viewer traffic. Neon is never touched for bytes.
//  - Legacy row (bytes still in Neon): migrate to Cloudflare on first
//    request once env is set; until then serve from memory cache as
//    before (#532), with a one-time warning.
const videoBytesCache = new Map(); // kind -> { sha, data }
let legacyVideoWarned = false;
function serveVideoBuffer(req, res, kind, entry) {
  const data = entry.data;
  const etag = `"${entry.sha || data.length}-${kind}"`;
  res.setHeader("Content-Type", kind === "poster" ? "image/jpeg" : "video/mp4");
  res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, immutable");
  res.setHeader("ETag", etag);
  res.setHeader("Accept-Ranges", "bytes");
  if (req.headers["if-none-match"] === etag) return res.status(304).end();
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (m && kind !== "poster") {
    let start = m[1] === "" ? Math.max(0, data.length - Number(m[2] || 0)) : Number(m[1]);
    let end = m[1] === "" || m[2] === "" ? data.length - 1 : Math.min(Number(m[2]), data.length - 1);
    if (!(start >= 0 && start < data.length && end >= start)) { res.setHeader("Content-Range", `bytes */${data.length}`); return res.status(416).end(); }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${data.length}`);
    res.setHeader("Content-Length", end - start + 1);
    return res.end(data.subarray(start, end + 1));
  }
  res.setHeader("Content-Length", data.length);
  return res.end(data);
}
async function serveLatestVideoFile(req, res, kind) {
  if (!dbSql) return res.status(404).json({ error: "no video" });
  try {
    await ensureVideoPosts();
    let latest = await videoLatestCache.get().catch(() => null);
    if (!latest?.videoUrl) return res.status(404).json({ error: "no video" });
    // Legacy episode: self-migrate once Cloudflare env exists.
    if (latest.storage === "legacy-db" && videoStorage().mode) {
      const mig = await migrateLegacyVideo().catch((e) => { console.error("video migrate error", e.code || e.message || e); return null; });
      if (mig?.migrated) latest = await videoLatestCache.get().catch(() => latest);
    }
    const target = kind === "poster" ? latest.posterUrl : latest.videoUrl;
    if (!target) return res.status(404).json({ error: "no video" });
    if (isAbsoluteHttpUrl(target)) {
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
      return res.redirect(302, target);
    }
    const sha = latest.sha || target.split("v=")[1] || "";
    let entry = videoBytesCache.get(kind);
    if (!entry || (sha && entry.sha !== sha)) {
      let data = null;
      if (latest.storage === "cloudflare-kv") {
        data = await fetchStoredVideoAsset(videoStorage(), kind, sha);
      } else {
        // Transitional legacy serving until Cloudflare env is set.
        if (!legacyVideoWarned) { legacyVideoWarned = true; console.error("video: serving legacy DB bytes; set Cloudflare KV/R2 env to migrate (see docs/VIDEO-STORAGE-OWNER-AR.md)"); }
        const rows = kind === "poster"
          ? await dbSql`SELECT poster AS data, sha FROM video_posts WHERE poster IS NOT NULL ORDER BY at DESC LIMIT 1`
          : await dbSql`SELECT mp4 AS data, sha FROM video_posts WHERE mp4 IS NOT NULL ORDER BY at DESC LIMIT 1`;
        if (rows.length && rows[0].data) data = Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data);
      }
      if (!data || !data.length) return res.status(404).json({ error: "no video" });
      entry = { sha, data };
      videoBytesCache.set(kind, entry);
    }
    return serveVideoBuffer(req, res, kind, entry);
  } catch (e) { console.error("video file error", e.code || e.message || e); return res.status(503).json({ error: "video temporarily unavailable" }); }
}
app.get("/api/video/latest.mp4", (req, res) => serveLatestVideoFile(req, res, "mp4"));
app.get("/api/video/latest.jpg", (req, res) => serveLatestVideoFile(req, res, "poster"));
// Backfill the newest row's file WITHOUT a new Telegram post: bytes
// go to Cloudflare, the row keeps URL metadata only, legacy BYTEA nulled.
app.post("/api/admin/video-file", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbSql) return res.status(503).json({ error: "storage unavailable" });
  try {
    const body = await readRawBody(req, 52 * 1024 * 1024);
    const files = extractMultipartFiles(body, String(req.headers["content-type"] || ""));
    const part = files.find((f) => f.name === "video") || files[0];
    if (!part || !part.buf.length) return res.status(400).json({ ok: false, error: "no video file part" });
    const poster = files.find((f) => f.name === "poster");
    const posterBuf = poster && poster.buf.length && poster.buf.length <= 2 * 1024 * 1024 ? poster.buf : null;
    const cfg = videoStorage();
    if (!cfg.mode) return res.status(503).json({ ok: false, error: "video storage not configured (Cloudflare KV/R2 env missing); refusing to store video in database" });
    await ensureVideoPosts();
    const sha = crypto.createHash("sha256").update(part.buf).digest("hex").slice(0, 16);
    let up;
    try { up = await uploadVideoAssets(cfg, { buf: part.buf, posterBuf, sha }); }
    catch (e) { console.error("video storage upload error", e.code || e.message || e, e.status || ""); return res.status(502).json({ ok: false, error: "video storage upload failed" }); }
    const prev = await dbSql`SELECT sha FROM video_posts WHERE url IS NOT NULL ORDER BY at DESC LIMIT 1`;
    const rows = await dbSql`UPDATE video_posts SET sha = ${sha}, video_url = ${up.videoUrl}, poster_url = ${up.posterUrl}, size = ${part.buf.length}, mp4 = NULL, poster = NULL WHERE at = (SELECT MAX(at) FROM video_posts) RETURNING url, at`;
    if (!rows.length) return res.status(404).json({ ok: false, error: "no video row to backfill" });
    if (prev[0]?.sha && prev[0].sha !== sha) deleteVideoAssets(cfg, prev[0].sha).catch(() => {});
    videoLatestCache.invalidate(); videoBytesCache.clear();
    res.json({ ok: true, url: rows[0].url, videoUrl: up.videoUrl, ...(up.posterUrl ? { posterUrl: up.posterUrl } : {}), storage: up.storage, sha, size: part.buf.length, ...videoPublishFields(rows[0].at) });
  } catch (e) { console.error("video-file error", e.message || e); res.status(500).json({ ok: false, error: "failed" }); }
});
// One-time migration: move any legacy BYTEA episode bytes from Neon to
// Cloudflare and null them. Idempotent; also runs lazily on first file
// request after Cloudflare env is set, so this is a manual trigger only.
app.post("/api/admin/video-migrate", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbSql) return res.status(503).json({ error: "storage unavailable" });
  try {
    const out = await migrateLegacyVideo();
    if (!out.migrated && out.reason === "video_storage_not_configured")
      return res.status(503).json({ ok: false, error: "video storage not configured (Cloudflare KV/R2 env missing)" });
    res.json({ ok: true, ...out });
  } catch (e) { console.error("video-migrate error", e.code || e.message || e); res.status(502).json({ ok: false, error: "migration failed" }); }
});
app.get("/api/metals", (req, res) => {
  const list = parseSymbolList(req.query.list, "PLATINUM,PALLADIUM,COPPER,ALUMINUM,NICKEL,ZINC,LEAD,TIN,IRON,STEEL,COBALT,LITHIUM,URANIUM");
  const out = {};
  for (const m of list) {
    const v = get(m);
    out[m] = v ? { ...publicEntry(v), stale: Date.now() - v.t > staleWindowMs(v, m) } : { error: "Not found" };
  }
  res.json(out);
});
app.get("/api/metals/:metal", (req, res) => {
  const metal = String(req.params.metal || "").toUpperCase();
  const v = get(metal);
  if (!v) return res.status(404).json({ error: "Not found" });
  res.json(withStale(v, metal));
});

app.get("/api/energy", (req, res) => {
  const list = parseSymbolList(req.query.list, "WTI,BRENT,NATGAS");
  const out = {};
  for (const n of list) {
    { const v = get(n); out[n] = v ? withStale(v, n) : { error: "Not found" }; }
  }
  res.json(out);
});
app.get("/api/oilgas/wti", (req, res) => { const v = get("WTI"); if (!v) return res.status(404).json({ error: "Not found" }); res.json(withStale(v, "WTI")); });
app.get("/api/oilgas/brent", (req, res) => { const v = get("BRENT"); if (!v) return res.status(404).json({ error: "Not found" }); res.json(withStale(v, "BRENT")); });
app.get("/api/oilgas/gas", (req, res) => { const v = get("NATGAS"); if (!v) return res.status(404).json({ error: "Not found" }); res.json(withStale(v, "NATGAS")); });

// Staleness windows live in data-quality.js (staleWindowMs, imported
// above) — monthly points are stamped with their data month, so their
// window runs to month-end plus the publication grace; everything else
// keeps 3 days. No second copy here: the duplicated flat-45-day rule is
// what flagged every monthly series stale each December.

// ---------- Admin endpoints ----------
// The raw token check, shared by both gates below: header or body only — a
// ?token= in the URL lands in access logs, proxy logs and browser history,
// so query tokens are not accepted anywhere. (The admin dashboard sends the
// header; per-alert email cancel links use their own per-alert tokens, not
// the admin token.)
function adminTokenOk(req) {
  const t = req.headers["x-admin-token"] || req.body?.token;
  if (!ADMIN_TOKEN || !t) return false;
  const a = Buffer.from(String(t)), b = Buffer.from(String(ADMIN_TOKEN));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function okAdmin(req) {
  return adminTokenOk(req) || okAdminSession(req);
}
// Mutating admin routes: the same credentials as okAdmin (the token, or the
// device-session cookie the token minted) — a ?token= is not accepted for
// POSTs either way.
// ADMIN_MFA_REQUIRED=1: mutations need a passkey-minted ("mfa") session;
// the token alone (or a token-minted session) is not enough. Exempt:
// session mint/logout and passkey registration, so the owner can always
// enrol/recover — enrol a passkey BEFORE enabling this (docs/ops).
const ADMIN_MFA_REQUIRED = process.env.ADMIN_MFA_REQUIRED === "1";
const MFA_EXEMPT = /^\/api\/admin\/(session(\/|$)|webauthn\/(register|login)\/)/;
function okAdminPost(req) {
  if (ADMIN_MFA_REQUIRED && !MFA_EXEMPT.test(req.path)) return adminSessionKind(req) === "mfa";
  return adminTokenOk(req) || okAdminSession(req);
}

// TEMPORARY one-shot Neon -> Prisma Postgres copy (see db-migrate.js).
// Admin-gated, explicit confirm string, counts-only response, no secrets or
// row data ever leave the server. Delete with db-migrate.js after the switch.
app.post("/api/admin/db-migrate-prisma", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  const confirm = String(req.body?.confirm || "");
  if (confirm !== MIGRATE_CONFIRM && confirm !== REPLACE_CONFIRM)
    return res.status(400).json({ error: "confirm string required" });
  try {
    await flushDbBatches("pre-migrate").catch(() => {});
    const report = await runPrismaMigration({ replace: confirm === REPLACE_CONFIRM });
    res.status(report.ok ? 200 : 500).json(report);
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e).slice(0, 300) });
  }
});

// ---- Admin device sessions (see admin-session.js) ----
// A successful token sign-in on the dashboard mints a 30-day httpOnly
// cookie, so the owner stops retyping the token on his own device. The
// cookie is minted ONLY by presenting the token (the mint and revoke-all
// endpoints below stay token-only, so a cookie can never renew or extend
// itself), and bumping the epoch revokes every minted cookie at once. The
// epoch is in-memory: a server restart resets it to 0, which revives any
// still-unexpired pre-restart cookies — rotating ADMIN_TOKEN is the hard
// kill (it changes the HMAC key). Acceptable v1: the codebase has no
// settings table to persist the epoch in.
let adminSessionEpoch = 0;
function adminCookieValue(req) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    const name = part.slice(0, i).trim();
    if (i > 0 && (name === SESSION_COOKIE || name === `__Host-${SESSION_COOKIE}`)) return part.slice(i + 1).trim();
  }
  return "";
}
function okAdminSession(req) {
  return verifySession(ADMIN_TOKEN, adminSessionEpoch, adminCookieValue(req), Date.now());
}
function adminSessionKind(req) {
  return verifySessionKind(ADMIN_TOKEN, adminSessionEpoch, adminCookieValue(req), Date.now());
}
// Session TTL: default 7 days (was 30), env-shortenable, hard cap 30.
const ADMIN_SESSION_TTL_SEC = Math.min(
  Math.max(Math.floor(Number(process.env.ADMIN_SESSION_TTL_DAYS) || 7), 1), 30) * 24 * 3600;
function sessionCookieHeader(req, value, maxAgeSec) {
  const secure = req.secure || String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";
  // __Host- prefix (Secure + Path=/ required by spec) on https; plain name
  // only for local http dev. SameSite=Strict: admin is never cross-site.
  const name = secure ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;
  const path = secure ? "/" : "/api/admin";
  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=${path}; Max-Age=${maxAgeSec}${maxAgeSec === 0 ? "; Expires=Thu, 01 Jan 1970 00:00:00 GMT" : ""}${secure ? "; Secure" : ""}`;
}
app.post("/api/admin/session", (req, res) => {
  if (!adminTokenOk(req)) return res.status(401).json({ error: "unauthorized" });
  res.set("Set-Cookie", sessionCookieHeader(req, signSession(ADMIN_TOKEN, adminSessionEpoch, Date.now(), "token", ADMIN_SESSION_TTL_SEC), ADMIN_SESSION_TTL_SEC));
  res.json({ ok: true, mfaRequired: ADMIN_MFA_REQUIRED });
});
app.get("/api/admin/session", (req, res) => {
  if (adminTokenOk(req) || okAdminSession(req)) return res.json({ ok: true });
  return res.status(401).json({ error: "unauthorized" });
});
app.get("/api/admin/audit", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
  const persisted = await listAdminAudit(limit).catch(() => []);
  res.json({ entries: persisted.length ? persisted : adminAudit.list(limit), stats: adminAudit.stats(), mfaRequired: ADMIN_MFA_REQUIRED });
});
app.post("/api/admin/session/logout", (req, res) => {
  res.set("Set-Cookie", sessionCookieHeader(req, "", 0));
  res.json({ ok: true });
});
app.post("/api/admin/session/revoke-all", (req, res) => {
  if (!adminTokenOk(req)) return res.status(401).json({ error: "unauthorized" });
  adminSessionEpoch += 1;
  res.json({ ok: true, epoch: adminSessionEpoch });
});

// ---- Admin passkeys (WebAuthn, webauthn.js) ----
// A second sign-in path for the owner: after one token sign-in he can
// register this device's fingerprint / Face ID as a passkey, and later
// sign in with it instead of pasting the token. Registration stays gated
// on an existing sign-in (the token, or the session cookie it minted) —
// a passkey can never be enrolled by anyone who does not already hold
// the token. A successful passkey sign-in mints the SAME 30-day
// device-session cookie the token mints, so everything downstream
// (okAdmin, revoke-all, the epoch) is unchanged. Only credential PUBLIC
// keys live in the database (admin_webauthn).
// RP id / expected origin: the admin page is served by THIS backend, so
// the relying party is the backend's own public origin — API_PUBLIC_URL,
// defaulting to the Render origin, exactly as clients.js resolves it.
const ADMIN_PUBLIC_ORIGIN = (process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com").replace(/\/$/, "");
const ADMIN_RP_ID = new URL(ADMIN_PUBLIC_ORIGIN).hostname;
const waChallenges = createChallengeStore(5 * 60 * 1000);
setInterval(() => waChallenges.sweep(), 10 * 60 * 1000).unref?.();
app.post("/api/admin/webauthn/register/options", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const { txId, challenge } = waChallenges.issue("register");
  const existing = await listWebauthnCredentials().catch(() => []);
  res.json({ txId, publicKey: {
    challenge, rp: { id: ADMIN_RP_ID, name: "Radar Price Admin" },
    user: { id: waB64url(crypto.createHash("sha256").update("radar-price-admin").digest()), name: "admin", displayName: "Radar Price Admin" },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
    attestation: "none", timeout: 60000,
    authenticatorSelection: { userVerification: "preferred", residentKey: "preferred" },
    excludeCredentials: existing.map((c) => ({ type: "public-key", id: c.id })),
  } });
});
app.post("/api/admin/webauthn/register/verify", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const { txId, credential, label } = req.body || {};
  const challenge = waChallenges.take(txId, "register");
  if (!challenge) return res.status(400).json({ error: "registration challenge expired — start again" });
  try {
    const out = verifyRegistration({
      attestationObject: waFromB64url(credential?.response?.attestationObject || ""),
      clientDataJSON: waFromB64url(credential?.response?.clientDataJSON || ""),
      challenge, origin: ADMIN_PUBLIC_ORIGIN, rpId: ADMIN_RP_ID,
    });
    if (credential?.id && credential.id !== out.credId) return res.status(400).json({ error: "credential id mismatch" });
    await saveWebauthnCredential({ id: out.credId, jwk: out.jwk, counter: out.signCount, label: String(label || "").slice(0, 80) || null });
    res.json({ ok: true, id: out.credId });
  } catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});
app.post("/api/admin/webauthn/login/options", async (req, res) => {
  // Unauthenticated and answers 200/404, so the admin-fail throttle (401s
  // only) never limits it: a flood would hit the database (credential list)
  // and churn the shared challenge store on every call. 30/hour per IP is
  // far above any real sign-in cadence for one owner.
  if (limited(clientIp(req), "passkey-options", 30, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const creds = await listWebauthnCredentials().catch(() => []);
  if (!creds.length) return res.status(404).json({ error: "no passkey registered yet" });
  const { txId, challenge } = waChallenges.issue("login");
  res.json({ txId, publicKey: { challenge, rpId: ADMIN_RP_ID, timeout: 60000, userVerification: "preferred", allowCredentials: creds.map((c) => ({ type: "public-key", id: c.id })) } });
});
app.post("/api/admin/webauthn/login/verify", async (req, res) => {
  // Same bound as options: failed verifies already feed the admin-fail
  // lockout, but each attempt costs a credential lookup + signature check,
  // and a flood from rotating IPs stays under the per-IP lockout threshold.
  if (limited(clientIp(req), "passkey-verify", 30, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
  if (!dbEnabled) return res.status(400).json({ error: "database is not configured" });
  const { txId, credential } = req.body || {};
  const challenge = waChallenges.take(txId, "login");
  if (!challenge) return res.status(400).json({ error: "sign-in challenge expired — start again" });
  try {
    const cred = await getWebauthnCredential(String(credential?.id || ""));
    if (!cred) return res.status(401).json({ error: "unknown passkey" });
    const { signCount } = verifyAssertion({
      jwk: cred.pubkey_jwk,
      authenticatorData: waFromB64url(credential?.response?.authenticatorData || ""),
      clientDataJSON: waFromB64url(credential?.response?.clientDataJSON || ""),
      signature: waFromB64url(credential?.response?.signature || ""),
      challenge, origin: ADMIN_PUBLIC_ORIGIN, rpId: ADMIN_RP_ID,
    });
    // Clone guard: a genuine authenticator's counter only moves forward.
    if ((cred.counter > 0 || signCount > 0) && signCount <= cred.counter) return res.status(401).json({ error: "passkey counter did not advance" });
    await updateWebauthnCounter(cred.id, signCount);
    res.set("Set-Cookie", sessionCookieHeader(req, signSession(ADMIN_TOKEN, adminSessionEpoch, Date.now(), "mfa", ADMIN_SESSION_TTL_SEC), ADMIN_SESSION_TTL_SEC));
    res.json({ ok: true });
  } catch (e) { res.status(401).json({ error: String(e.message || e) }); }
});
app.get("/api/admin/webauthn/credentials", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  const creds = await listWebauthnCredentials().catch(() => []);
  res.json({ credentials: creds.map((c) => ({ id: c.id, label: c.label, counter: Number(c.counter), createdAt: c.created_at })) });
});
app.post("/api/admin/webauthn/credentials/delete", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  const gone = await deleteWebauthnCredential(String(req.body?.id || "")).catch(() => false);
  res.json({ ok: gone });
});
app.get("/api/cache", (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  res.json({ prices: cache.prices, lastUpdate: cache.lastUpdate, historyKeys: Object.keys(cache.history || {}) });
});
app.post("/api/admin/set", (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  const { symbol, price, unit = "usd", force = false } = req.body || {};
  const sym = String(symbol || "").toUpperCase();
  const num = Number(price);
  if (!sym || !isValidNumber(num)) return res.status(400).json({ error: "symbol and a positive price are required" });
  // Typo guard: ask for explicit confirmation (force) when the value looks wrong.
  const rule = BY_SYM[sym];
  if (!force && rule && rule.min != null && (num < rule.min || num > rule.max)) {
    return res.status(422).json({ error: `outside the expected range ${rule.min}-${rule.max}`, needsConfirm: true });
  }
  const prev = cache.prices[sym];
  if (!force && prev && Math.abs(num - prev.price) / prev.price > 0.3) {
    return res.status(409).json({ error: `differs from the current ${prev.price} by more than 30%`, needsConfirm: true });
  }
  put(sym, num, unit, "manual", true);
  res.json({ ok: true, saved: cache.prices[sym] });
});
// Per-symbol freshness so the admin sees what needs attention (stale, missing, or manual-only).
const EXPECTED = ["FX_USD_EGP", ...CATALOG.filter((c) => !c.index).map((c) => c.sym)];
function statusReport() {
  const t = Date.now();
  return EXPECTED.map((sym) => {
    const v = cache.prices[sym];
    if (!v) return { symbol: sym, state: "missing" };
    const ageMs = t - v.t;
    const ageH = ageMs / 3600000;
    // Class limits, not one flat 6 h: BTC/ETH are publicly stale after
    // 60 s (staleWindowMs) yet this report — and the freshness monitor
    // built on it — called them "ok" for 6 hours, so a majors freeze
    // never alerted; monthly series were the mirror image, "stale"
    // after 6 h against a public window of month-end + 45 days. Those
    // classes now use the same staleWindowMs the public surfaces use;
    // everything else keeps the operational 6 h (manual 48 h: entries
    // should be re-checked every 2 days).
    const classWindowMs = (sym === "BTC" || sym === "ETH" || /pinksheet|monthly/i.test(v.src || "")) ? staleWindowMs(v, sym) : null;
    const limitMs = classWindowMs ?? (v.src === "manual" ? 48 : 6) * 3600000;
    return { symbol: sym, price: v.price, unit: v.unit, src: v.src, ageHours: Number(ageH.toFixed(1)), ageSec: Math.round(ageMs / 1000), limitSec: Math.round(limitMs / 1000), state: ageMs > limitMs ? "stale" : "ok" };
  });
}
app.get("/api/admin/status", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  res.json({ db: dbEnabled, emailAlerts: !!(RESEND_API_KEY && ALERT_EMAIL), items: statusReport(), freshnessMonitor: lastMonitor, backfill: await backfillStatusView() });
});

// ---------- Phase 5 (§5.6): freshness monitoring + alerting ----------
// Every 15 minutes the monitor re-evaluates the same statusReport the
// admin reads: an expected symbol missing or stale beyond its class
// limit, the FX basket (the conversion source) stale, or a whole
// provider dark are alertable incidents. A dark provider on a weekday
// means an outage OR an unexpected market closure — the alert names
// both, because this platform cannot tell them apart and does not
// pretend to. Incidents are always written to the server log; when
// mail is configured (RESEND_API_KEY + ALERT_EMAIL) they are also
// emailed, deduped per incident for 6 hours so one outage is one
// email, not a flood. Data mismatches are handled upstream: the
// industrial cross-check rejects any value >12% from the LME
// reference before it can be stored (sources.js), and conversion
// failures surface here as the FX-basket incident.
const ALERT_DEDUPE_MS = 6 * 3600 * 1000;
const alertSentAt = new Map(); // incident key -> epoch ms of last email
let lastMonitor = { at: null, incidents: [] };
// ---------- data-integrity: flat-line (staleness) alarms ----------
// statusReport() ages a price by its last WRITE, but a frozen feed keeps
// writing the same value — cobalt's TradingEconomics scrape served an
// identical 49,585 USD/t for days while looking "fresh" (audit, 2026-12-09).
// put() records when each symbol's value last actually changed
// (cache.lastChange, persisted across restarts), and this watch list alarms
// when a single-source series has not moved beyond its expected cadence.
// The five TradingEconomics scrapes below are the ones with NO cross-check
// in sources.js (NICKEL/ZINC/LEAD/TIN are LME-cross-checked and excluded).
// COAL (Yahoo MTF=F, an illiquid ICE series) flat-lines the same way and
// gets a wider limit because futures do not trade on weekends.
const FLATLINE_WATCH = { COBALT: 48, URANIUM: 48, IRON: 48, STEEL: 48, LITHIUM: 48, COAL: 72 }; // hours without a value change
function flatlineBreaches(prices, lastChange, t) {
  const out = [];
  for (const [sym, limitHours] of Object.entries(FLATLINE_WATCH)) {
    const lc = lastChange ? lastChange[sym] : null;
    const v = prices ? prices[sym] : null;
    if (!lc || !v) continue;
    const ageH = (t - lc.since) / 3600000;
    if (ageH > limitHours) out.push({ symbol: sym, price: v.price, src: publicSrc(v.src), unchangedHours: Number(ageH.toFixed(1)), limitHours });
  }
  return out;
}
function flatlineReport() { return flatlineBreaches(cache.prices, cache.lastChange, Date.now()); }
function freshnessIncidents() {
  const t = Date.now();
  const out = [];
  const rows = statusReport();
  for (const f of flatlineReport()) out.push({ key: `flatline:${f.symbol}`, text: `[stale-series] ${f.symbol}: price unchanged at ${f.price} for ${f.unchangedHours}h (limit ${f.limitHours}h, src ${f.src}) — single-source feed may be frozen` });
  if (lastFxCheck.at && t - lastFxCheck.at < 3 * 3600 * 1000 && lastFxCheck.breaches.length) out.push({ key: "fx-tripwire", text: `[fx-tripwire] accepted FX table deviates >1% from reference — ${lastFxCheck.breaches.join("; ")}` });
  for (const row of rows) {
    if (row.state === "missing") out.push({ key: `missing:${row.symbol}`, text: `${row.symbol}: no price stored at all` });
    else if (row.state === "stale") out.push({ key: `stale:${row.symbol}`, text: row.limitSec < 3600 ? `${row.symbol}: stale ${row.ageSec}s (limit ${row.limitSec}s, src ${row.src})` : `${row.symbol}: stale ${row.ageHours}h (src ${row.src})` });
  }
  // Fetch cadence is 8 h and updated is now the source table's own
  // (daily) timestamp, so the alarm keys on receivedAt: no accepted
  // table for >12 h means fetches/gate are failing, not a daily table
  // being a day old.
  if (!RATES.receivedAt || t - RATES.receivedAt > 12 * 3600 * 1000) out.push({ key: "rates-basket", text: "FX rate basket stale (no accepted table >12h) — currency conversion at risk" });
  const byProvider = new Map();
  for (const row of rows) {
    if (!row.src) continue;
    const p = String(row.src).split(":")[0];
    if (!byProvider.has(p)) byProvider.set(p, []);
    byProvider.get(p).push(row);
  }
  for (const [p, list] of byProvider) {
    if (list.length >= 3 && list.every((r) => r.state !== "ok")) out.push({ key: `feed:${p}`, text: `provider ${p}: all ${list.length} symbols stale/missing — outage or unexpected market closure` });
  }
  return out;
}
async function checkFreshnessMonitor() {
  const incidents = freshnessIncidents();
  lastMonitor = { at: Date.now(), incidents: incidents.map((i) => i.text) };
  if (!incidents.length) return;
  for (const i of incidents) obsLog.error("freshness_alert", { incident: i.key, text: i.text });
  for (const i of incidents) opsAlerter.alert(`freshness:${i.key}`, i.text).catch(() => {});
  const due = incidents.filter((i) => Date.now() - (alertSentAt.get(i.key) || 0) > ALERT_DEDUPE_MS);
  if (due.length && RESEND_API_KEY && ALERT_EMAIL) {
    const ok = await sendMail(ALERT_EMAIL, `Radar Price data alert: ${due.length} freshness incident(s)`, due.map((i) => `- ${i.text}`).join("\n")).catch(() => false);
    if (ok) for (const i of due) alertSentAt.set(i.key, Date.now());
  }
}
setInterval(() => { checkFreshnessMonitor().catch((e) => console.error("freshness monitor", e.message || e)); }, 15 * 60 * 1000);


// ---- Admin reports: data freshness + first-party visit stats ----
// Freshness of the repo datasets the static site is built from (retail verifiedAt,
// staples item dates, city files). The Render service runs from the repo root, so
// web/src/data is readable here; if it is ever absent, available:false is reported.
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "web", "src", "data");
function datasetFreshness() {
  const out = { available: true };
  const now = Date.now();
  try {
    const rdir = path.join(DATA_DIR, "retail"); const rows = [];
    for (const f of fs.readdirSync(rdir)) {
      if (!f.endsWith(".json")) continue;
      try { const j = JSON.parse(fs.readFileSync(path.join(rdir, f), "utf-8")); if (j.verifiedAt) rows.push({ cc: f.slice(0, 2), date: j.verifiedAt, ageDays: Math.floor((now - Date.parse(j.verifiedAt)) / 864e5) }); } catch {}
    }
    rows.sort((a, b) => b.ageDays - a.ageDays);
    out.retail = { countries: rows.length, fresh30: rows.filter((r) => r.ageDays <= 30).length, oldest: rows.slice(0, 15) };
    const sdir = path.join(DATA_DIR, "staples"); const srows = [];
    for (const f of fs.readdirSync(sdir)) {
      if (!f.endsWith(".json")) continue;
      try { const j = JSON.parse(fs.readFileSync(path.join(sdir, f), "utf-8")); const ds = Object.values(j.items || {}).map((i) => i.date).filter(Boolean).sort(); if (ds.length) srows.push({ cc: f.slice(0, 2), oldestItem: ds[0], newestItem: ds[ds.length - 1] }); } catch {}
    }
    out.staples = { countries: srows.length, rows: srows };
  } catch { out.available = false; }
  try {
    out.cities = [];
    const cdir = path.join(DATA_DIR, "cities");
    for (const f of fs.readdirSync(cdir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(cdir, f), "utf-8"));
        let n = 0, d = ""; for (const c of Object.values(j.cities || {})) for (const it of Object.values(c.items || {})) { n++; if (!d && it.date) d = it.date; }
        out.cities.push({ cc: f.slice(0, 2), date: d, cities: Object.keys(j.cities || {}).length, figures: n });
      } catch {}
    }
  } catch { out.cities = []; }
  return out;
}
app.get("/api/admin/health", (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  const items = statusReport();
  res.json({
    server: { uptimeMin: Math.round(process.uptime() / 60), db: dbEnabled, time: new Date().toISOString() },
    prices: { ok: items.filter((i) => i.state === "ok").length, stale: items.filter((i) => i.state === "stale").length, missing: items.filter((i) => i.state === "missing").length, attention: items.filter((i) => i.state !== "ok") },
    datasets: datasetFreshness(),
    dbCadence: dbHealth(),
    // Internals moved off public /api/health (Phase 1 M10).
    lastUpdate: cache.lastUpdate,
    egress: egressGuard.status(),
    snapshotPush: snapshotPusher.status(),
    crossCheck: lastCrossCheck,
    alerts: { fxTripwire: lastFxCheck, staleSeries: flatlineReport() },
    observability: { errorTracking: errorTracker.config, errorStats: errorTracker.stats(), alertWebhook: opsAlerter.enabled, logFormat: process.env.LOG_FORMAT === "json" ? "json" : "text", lastMonitor },
  });
});
// Phase 7 slice D — admin data-quality dashboard data: per-symbol
// history depth/freshness/gaps/flat-candle share with graded reasons.
app.get("/api/admin/data-quality", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  try {
    let entries = [];
    if (dbSql) {
      const agg = await dbSql`SELECT symbol, count(*)::int AS n,
        to_char(min(day),'YYYY-MM-DD') AS first_day, to_char(max(day),'YYYY-MM-DD') AS last_day,
        count(*) FILTER (WHERE open = high AND high = low AND low = close)::int AS flat
        FROM price_daily GROUP BY symbol`;
      const cov = await historyCoverage().catch(() => new Map());
      const seen = new Set();
      for (const r of agg) {
        seen.add(r.symbol);
        const holes = cov.get(r.symbol)?.holes || [];
        entries.push({ symbol: r.symbol, monthly: !!BY_SYM[r.symbol]?.monthly, summary: {
          points: r.n, firstDay: r.first_day, lastDay: r.last_day,
          spanYears: Number(((Date.parse(r.last_day) - Date.parse(r.first_day)) / (365.25 * 86400000)).toFixed(2)),
          gaps: holes.slice(0, 50), gapCount: holes.length,
          largestGapDays: holes.reduce((m, h) => Math.max(m, h.span), 0),
          flatShare: r.n ? Number((r.flat / r.n).toFixed(4)) : null, invalid: 0, duplicates: 0,
          lastAgeDays: Math.max(0, Math.round((Date.now() - Date.parse(r.last_day + "T00:00:00Z")) / 86400000)),
        } });
      }
      for (const c of CATALOG) if (!seen.has(c.sym)) entries.push({ symbol: c.sym, monthly: !!c.monthly, summary: summarize([]) });
    } else {
      entries = CATALOG.map((c) => { const { rows, invalid, duplicates } = cleanRows((cache.history && cache.history[c.sym]) || []); return { symbol: c.sym, monthly: !!c.monthly, summary: summarize(rows, { invalid, duplicates }) }; });
    }
    res.json({ at: new Date().toISOString(), db: !!dbSql, ...qualityReport(entries) });
  } catch (e) { console.error("data-quality error", e.message || e); res.status(500).json({ error: "data quality failed" }); }
});
app.get("/api/admin/stats", async (req, res) => {
  if (!okAdmin(req)) return res.status(401).json({ error: "unauthorized" });
  try { res.json({ ...(await hitsStats(30)), api: await apiStats(30) }); } catch (e) { console.error("admin stats", e.message || e); res.status(500).json({ error: "stats failed" }); }
});
// Page-view beacon from the static site (sendBeacon). Stores path + referrer host +
// Cloudflare country only — no IPs, no cookies, no user agents.
app.post("/api/hit", (req, res) => {
  res.status(204).end();
  try {
    const ua = String(req.headers["user-agent"] || "");
    if (/bot|crawler|spider|preview|headless/i.test(ua)) return;
    if (limited(clientIp(req), "hit", 120, 60000)) return;
    let b = req.body || {}; if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    const pth = typeof b.p === "string" && b.p.startsWith("/") ? b.p.split("?")[0].slice(0, 200) : null;
    if (!pth) return;
    let ref = "";
    try { ref = new URL(String(b.r || "")).hostname.slice(0, 100); } catch {}
    const cc = String(req.headers["cf-ipcountry"] || "").slice(0, 2).toUpperCase();
    const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
    const seg = pth.split("/")[1] || "";
    const lang = /^[a-z]{2,3}$/.test(seg) ? seg : "";
    recordHit(pth, ref, cc, device, lang).catch(() => {});
  } catch {}
});

// Email alert (optional): set RESEND_API_KEY + ALERT_EMAIL. Sent when something is missing/stale, at most once per day per set.
const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
const ALERT_EMAIL = process.env.ALERT_EMAIL || "";
let lastAlertKey = "", lastAlertAt = 0;
async function checkAlerts() {
  const bad = statusReport().filter((x) => x.state !== "ok");
  if (!bad.length || !RESEND_API_KEY || !ALERT_EMAIL) return;
  const key = bad.map((x) => x.symbol + ":" + x.state).join(",");
  if (key === lastAlertKey && Date.now() - lastAlertAt < 24 * 3600 * 1000) return;
  const lines = bad.map((x) => `- ${x.symbol}: ${x.state}${x.ageHours ? ` (${x.ageHours}h old, source ${x.src})` : ""}`).join("\n");
  // Stamp dedupe only on success (freshness monitor already did): a
  // failed send used to suppress the same incident set for 24 h.
  const ok = await sendMail(ALERT_EMAIL, `Radar Price: ${bad.length} price(s) need attention`, `These prices are missing or stale. Open the admin page and update them:\n\n${lines}\n`).catch((e) => { console.error("alert email failed", e.message || e); return false; });
  if (ok) { lastAlertKey = key; lastAlertAt = Date.now(); }
}
setInterval(() => checkAlerts().catch(() => {}), 60 * 60 * 1000);
app.post("/api/admin/refresh", (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  const what = String(req.body?.what || "all").toLowerCase();
  if (!["all", "gold", "silver", "crypto", "fx", "metals", "energy"].includes(what))
    return res.status(400).json({ ok: false, error: "unknown refresh target" }); // was ok:true doing nothing
  const tasks = [];
  if (what === "all" || what === "gold") tasks.push(updateGold());
  if (what === "all" || what === "silver") tasks.push(updateSilver_originalRotation());
  if (what === "all" || what === "crypto") tasks.push(updateCrypto());
  if (what === "all" || what === "fx") tasks.push(updateFX("USD", "EGP"));
  if (what === "all" || what === "metals") tasks.push(updateMetals());
  if (what === "all" || what === "energy") tasks.push(updateEnergy());
  Promise.allSettled(tasks).then(() => res.json({ ok: true, lastUpdate: cache.lastUpdate }));
});
app.post("/api/admin/cache/clear", (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  cache.prices = {};
  saveCache();
  res.json({ ok: true });
});

// ---------- contact form, free API keys, public /v1 API, price alerts ----------
const bucketLimiter = new SlidingWindowLimiter(); // bounded keys, O(1) amortized
function limited(ip, name, max, windowMs) {
  return bucketLimiter.limited(`${name}:${ip}`, max, windowMs);
}
setInterval(() => bucketLimiter.prune(24 * 3600 * 1000), 3600 * 1000).unref?.();
const clientIp = resolveClientIp; // trust-proxy-resolved req.ip only; raw XFF/CF headers are client-forgeable (Phase 1 H1)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

app.post("/api/contact", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot filled: pretend success
  if (limited(clientIp(req), "contact", 5, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const email = clean(b.email, 200), message = clean(b.message, 4000), name = clean(b.name, 120);
  if (!EMAIL_RE.test(email) || message.length < 5) return res.status(400).json({ ok: false, error: "invalid input" });
  try { if (!(await saveContact(name, email, message, clientIp(req)))) return res.status(503).json({ ok: false, error: "storage unavailable" }); } catch (e) { return res.status(500).json({ ok: false, error: "failed" }); }
  if (RESEND_API_KEY && ALERT_EMAIL) sendMail(ALERT_EMAIL, `Contact form: ${name || email}`, `${name} <${email}>\n\n${message}`).catch(() => {});
  res.json({ ok: true });
});

let mailGuardLogged = false;
async function sendMail(to, subject, text, opts = {}) {
  if (!RESEND_API_KEY) return false;
  // Sandbox-sender guard (retention.js): onboarding@resend.dev only
  // delivers to the account owner; customer mail from it silently
  // vanished. Refuse loudly until MAIL_FROM is a verified domain
  // (docs/email-auth-owner.md), or MAIL_ALLOW_SANDBOX=1 for dev.
  const from = mailFrom(process.env);
  if (!from) { if (!mailGuardLogged) { mailGuardLogged = true; console.error("mail: MAIL_FROM unset/sandbox — refusing to send (set verified MAIL_FROM, see docs/email-auth-owner.md)"); } return false; }
  // Phase 10: never mail a hard-bounced/complained address again.
  if (await isSuppressed(dbSql, to)) return false;
  const headers = opts.listUnsubscribeUrl ? {
    "List-Unsubscribe": `<${opts.listUnsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  } : undefined;
  const r = await fetch("https://api.resend.com/emails", { method: "POST", signal: AbortSignal.timeout(10000), headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, text, ...(headers ? { headers } : {}) }) });
  return r.ok;
}
// ---- app push tokens: the bundled store apps register their FCM/APNs token here;
// sending is done from the admin side once the owner adds the platform keys.
// Registration carries the device's notification-settings choice (prefs);
// a register call without prefs never overwrites a stored choice, and a
// token with no stored choice receives nothing (notification-prefs.js). ----
const prefsOf = (raw, legacyWebSubscription = false) =>
  normalizePrefs(raw, { legacyWebSubscription, validSyms: new Set(Object.keys(BY_SYM)) });
// Token rotation migration (native-price-alerts.js rotationPlan):
// move the old token's alerts + stored prefs onto the new token, then
// delete the old row — otherwise alerts orphan on the dead token and
// cascade-delete when it is pruned. New token row must already exist
// (FK). Platform must match the old row; a mismatch migrates nothing.
async function migrateRotatedToken(plan) {
  if (!plan || !dbSql) return 0;
  const old = await dbSql`SELECT platform, prefs FROM push_tokens WHERE token = ${plan.from}`;
  if (!old.length || old[0].platform !== plan.platform) return 0;
  if (old[0].prefs) {
    await dbSql`UPDATE push_tokens SET prefs = COALESCE(prefs, ${JSON.stringify(old[0].prefs)}::jsonb) WHERE token = ${plan.to}`;
  }
  const moved = await dbSql`UPDATE native_alerts SET token = ${plan.to}, token_hash = ${plan.toHash} WHERE token = ${plan.from} RETURNING 1`;
  await dbSql`DELETE FROM push_tokens WHERE token = ${plan.from}`;
  return moved.length;
}
app.post("/api/push/register", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "push", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const b = req.body || {};
  const token = clean(b.token, 512), platform = clean(b.platform, 10);
  if (token.length < 20 || !["ios", "android"].includes(platform)) return res.status(400).json({ ok: false, error: "invalid token" });
  const kind = tokenKindFor(platform, clean(b.tokenKind || b.kind, 10), token);
  if (!kind) return res.status(400).json({ ok: false, error: "invalid token kind" });
  const prefs = b.prefs && typeof b.prefs === "object" ? JSON.stringify(prefsOf(b.prefs)) : null;
  const tokenKind = kind; // ONE token-kind implementation (push-token-kind.js)
  try {
    await dbSql`INSERT INTO push_tokens (token, platform, lang, cc, prefs, token_kind) VALUES (${token}, ${platform}, ${clean(b.lang, 5)}, ${clean(b.cc, 2).toUpperCase()}, ${prefs}::jsonb, ${tokenKind})
      ON CONFLICT (token) DO UPDATE SET platform = EXCLUDED.platform, lang = EXCLUDED.lang, cc = EXCLUDED.cc, prefs = COALESCE(EXCLUDED.prefs, push_tokens.prefs), token_kind = EXCLUDED.token_kind, updated_at = now()`;
    // Rotated token: carry the device's alerts/prefs over from its
    // previous token instead of orphaning them on the dead one.
    const migrated = await migrateRotatedToken(
      rotationPlan({ token, previousToken: b.previousToken, platform })).catch(() => 0);
    res.json({ ok: true, ...(migrated ? { migratedAlerts: migrated } : {}) });
  } catch { res.status(500).json({ ok: false, error: "failed" }); }
});

// ---- notification settings: the settings screen saves the device's
// choice here, addressed by native token (app) or subscription hash
// (web) — the same handles the register/alert endpoints already use.
// Saving is the only way a device becomes reachable for daily/news;
// disabling here stops every sender, including admin broadcasts. ----
app.post("/api/push/preferences", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "pushprefs", 30, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const b = req.body || {};
  if (!b.prefs || typeof b.prefs !== "object" || Array.isArray(b.prefs)) return res.status(400).json({ ok: false, error: "invalid prefs" });
  const prefs = prefsOf(b.prefs);
  try {
    const token = clean(b.token, 512), sub = clean(b.sub, 64);
    if (token.length >= 20) {
      const rows = await dbSql`UPDATE push_tokens SET prefs = ${JSON.stringify(prefs)}::jsonb, updated_at = now() WHERE token = ${token} RETURNING 1`;
      if (!rows.length) return res.status(404).json({ ok: false, error: "unknown token" });
    } else if (/^[a-f0-9]{64}$/.test(sub)) {
      if (!(await setPushPrefs(sub, prefs))) return res.status(404).json({ ok: false, error: "unknown subscription" });
    } else return res.status(400).json({ ok: false, error: "token or sub required" });
    res.json({ ok: true, prefs });
  } catch { res.status(500).json({ ok: false, error: "failed" }); }
});

// ---- native push sending (FCM HTTP v1): admin broadcast to the app
// tokens registered above. Fail-closed until the owner sets
// FCM_SERVICE_ACCOUNT_JSON (docs/app-mobile-ar.md); dead tokens FCM
// reports UNREGISTERED are deleted so the table cannot rot. Counts
// only in the response — tokens never leave the server. ----
app.post("/api/admin/push/send", async (req, res) => {
  if (!okAdminPost(req)) return res.status(401).json({ error: "unauthorized" });
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (!fcmConfigured()) return res.status(503).json({ ok: false, error: "fcm-not-configured" });
  const b = req.body || {};
  const title = clean(b.title, 120), body = clean(b.body, 500);
  const url = radarPushUrl(typeof b.url === "string" ? b.url : "");
  if (!title || !body || !url) return res.status(400).json({ ok: false, error: "title, body and a radarprice.org https url are required" });
  const platform = ["ios", "android"].includes(b.platform) ? b.platform : "";
  const lang = clean(b.lang, 5), cc = clean(b.cc, 2).toUpperCase();
  // Broadcasts are "news" unless the admin names another settings type;
  // a device receives one only if its owner enabled that type in the
  // notification settings and is outside their quiet hours. Legacy
  // tokens with no stored choice are never targeted (no auto spam).
  const type = NOTIF_TYPES.includes(b.type) ? b.type : "news";
  let rows;
  try {
    rows = await dbSql`SELECT token, platform, lang, cc, prefs, token_kind FROM push_tokens ORDER BY updated_at DESC`;
  } catch { return res.status(500).json({ ok: false, error: "failed" }); }
  const eligible = rows.filter((r) =>
    (!platform || r.platform === platform) && (!lang || r.lang === lang) && (!cc || r.cc === cc));
  const targets = eligible.filter((r) => canSend(r.prefs, type) && isFcmSendable(r)); // raw APNs rows never enter FCM
  const skippedKind = eligible.filter((r) => !isFcmSendable(r)).length;
  const skippedPrefs = Math.max(0, eligible.filter((r) => isFcmSendable(r) && !canSend(r.prefs, type)).length);
  let sent = 0, failed = 0, pruned = 0;
  for (let i = 0; i < targets.length; i += 10) {
    await Promise.all(targets.slice(i, i + 10).map(async (r) => {
      const out = await sendFcmPush({ token: r.token, title, body, url, type, badge: 1 });
      if (out.ok) sent++;
      else { failed++; if (out.invalidToken) { try { await dbSql`DELETE FROM push_tokens WHERE token = ${r.token}`; pruned++; } catch {} } }
    }));
  }
  res.json({ ok: true, type, targeted: targets.length, skippedPrefs, skippedKind, sent, failed, pruned });
});

// ---- web push alerts: browsers subscribe via PushManager (the service worker
// shows the notification); one-shot threshold alerts, the push twin of the email
// alerts below. Ships dark: without VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY the send
// path no-ops and /api/push/key answers 204 so the site hides the control. ----
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:support@radarprice.org";
let pushReady = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try { webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY); pushReady = true; console.log("push alerts: VAPID configured — web push sending enabled"); }
  catch (e) { console.error("push alerts: invalid VAPID config — sending disabled:", e.message || e); }
}
if (!pushReady) console.log("push alerts: VAPID keys not set — web push sending disabled (feature dark)");
const subHashOf = (endpoint) => crypto.createHash("sha256").update(String(endpoint)).digest("hex");
const validEndpoint = isAllowedPushEndpoint; // real push services only; any-https was a stored-SSRF primitive (Phase 1 H9)

app.get("/api/push/key", (req, res) => {
  if (!VAPID_PUBLIC_KEY) return res.status(204).end();
  res.set("Cache-Control", "no-store").json({ ok: true, key: VAPID_PUBLIC_KEY });
});
app.post("/api/push/subscribe", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "pushsub", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const b = req.body || {}, s = b.subscription || b, keys = s.keys || {};
  const endpoint = clean(s.endpoint, 1024), p256dh = clean(keys.p256dh, 256), auth = clean(keys.auth, 256);
  if (!validEndpoint(endpoint) || p256dh.length < 16 || auth.length < 8) return res.status(400).json({ ok: false, error: "invalid subscription" });
  try { await savePushSubscription({ endpoint, p256dh, auth, lang: clean(b.lang, 5), cc: clean(b.cc, 2).toUpperCase() });
    const old = clean(b.oldEndpoint, 1024);
    if (old && old !== endpoint && validEndpoint(old)) {
      await dbSql`UPDATE push_subscriptions n SET prefs = COALESCE(n.prefs, o.prefs), digest = o.digest, lang = COALESCE(NULLIF(n.lang,''), o.lang), cc = COALESCE(NULLIF(n.cc,''), o.cc) FROM push_subscriptions o WHERE n.endpoint = ${endpoint} AND o.endpoint = ${old}`.catch(() => {});
      await dbSql`UPDATE push_alerts SET endpoint = ${endpoint}, sub_hash = ${subHashOf(endpoint)} WHERE endpoint = ${old}`.catch(() => {});
      await dbSql`DELETE FROM push_subscriptions WHERE endpoint = ${old}`.catch(() => {});
    }
    res.json({ ok: true, sub: subHashOf(endpoint) }); }
  catch { res.status(500).json({ ok: false, error: "failed" }); }
});
app.post("/api/push/alerts", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "pushalerts", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const endpoint = clean(b.endpoint, 1024), sym = clean(b.sym, 20).toUpperCase(), dir = b.dir === "below" ? "below" : "above", target = Number(b.target);
  if (!validEndpoint(endpoint) || !BY_SYM[sym] || !Number.isFinite(target) || target <= 0) return res.status(400).json({ ok: false, error: "invalid input" });
  try {
    const keys = b.keys || {}; // a create may carry the subscription keys (first visit): upsert so the alert can actually fire
    if (clean(keys.p256dh, 256).length >= 16 && clean(keys.auth, 256).length >= 8) await savePushSubscription({ endpoint, p256dh: clean(keys.p256dh, 256), auth: clean(keys.auth, 256), lang: clean(b.lang, 5), cc: clean(b.cc, 2).toUpperCase() });
    if ((await countPushAlerts(endpoint)) >= 10) return res.status(400).json({ ok: false, error: "alert limit reached" });
    if (!(await addPushAlert({ endpoint, subHash: subHashOf(endpoint), sym, dir, target, label: clean(b.label, 60), currency: clean(b.currency, 8).toUpperCase(), lang: clean(b.lang, 8) }))) return res.status(503).json({ ok: false, error: "storage unavailable" });
  } catch { return res.status(500).json({ ok: false, error: "failed" }); }
  res.json({ ok: true });
});
app.get("/api/push/alerts", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  const sub = clean(req.query.sub, 64);
  if (!/^[a-f0-9]{64}$/.test(sub)) return res.status(400).json({ ok: false, error: "invalid sub" });
  try { const st = await pushPrefsState(sub); res.json({ ok: true, alerts: await listPushAlerts(sub), digest: !!st?.digest, prefs: st?.prefs ? prefsOf(st.prefs, true) : null }); } catch { res.status(500).json({ ok: false, error: "failed" }); }
});
app.post("/api/push/digest", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "pushdigest", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const sub = clean(b.sub, 64), on = b.on === true || b.on === 1 || b.on === "1";
  if (!/^[a-f0-9]{64}$/.test(sub)) return res.status(400).json({ ok: false, error: "invalid sub" });
  try {
    if (!(await setPushDigest(sub, on))) return res.status(404).json({ ok: false, error: "unknown subscription" });
    res.json({ ok: true, digest: on });
  } catch { res.status(500).json({ ok: false, error: "failed" }); }
});
app.delete("/api/push/alerts/:id", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  const sub = clean(req.query.sub, 64), id = Number(req.params.id);
  if (!/^[a-f0-9]{64}$/.test(sub) || !Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, error: "invalid input" });
  try { const n = await deletePushAlert(id, sub); res.json({ ok: true, deleted: n }); } catch { res.status(500).json({ ok: false, error: "failed" }); }
});
// ---- native price alerts: the store-app twin of /api/push/alerts above.
// The bell inside Capacitor posts the device token here instead of a
// web-push subscription; delivery is FCM (checkNativePriceAlerts below).
// The token itself never travels in a URL or a list response — list and
// delete key on its SHA-256, the same handle contract as web push.
app.post("/api/push/native-alerts", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  if (limited(clientIp(req), "pushnativealerts", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const v = validateNativeAlert(b, BY_SYM);
  if (!v.ok) return res.status(400).json({ ok: false, error: v.error });
  const a = v.value;
  try {
    // Upsert the token first (native_alerts.token is an FK to it). Prefs
    // are deliberately untouched: an explicit settings choice keeps
    // winning, and a token with no stored choice is treated at send time
    // exactly like a legacy web subscription (the alert was explicit).
    await dbSql`INSERT INTO push_tokens (token, platform, lang, cc, token_kind) VALUES (${a.token}, ${a.platform}, ${clean(a.lang, 5)}, ${a.cc}, ${classifyTokenKind({ platform: a.platform, token: a.token, declared: b.tokenKind || a.kind })})
      ON CONFLICT (token) DO UPDATE SET platform = EXCLUDED.platform, lang = EXCLUDED.lang, cc = EXCLUDED.cc, token_kind = EXCLUDED.token_kind, updated_at = now()`;
    // Same rotation migration as /api/push/register, in case the bell
    // is the first call carrying the rotated token.
    await migrateRotatedToken(
      rotationPlan({ token: a.token, previousToken: b.previousToken, platform: a.platform })).catch(() => 0);
    const n = await dbSql`SELECT count(*)::int AS n FROM native_alerts WHERE token_hash = ${a.tokenHash} AND fired_at IS NULL`;
    if ((n[0]?.n || 0) >= MAX_NATIVE_ALERTS_PER_TOKEN) return res.status(400).json({ ok: false, error: "alert limit reached" });
    await dbSql`INSERT INTO native_alerts (token, token_hash, sym, dir, target, label, currency, lang, cc)
      VALUES (${a.token}, ${a.tokenHash}, ${a.sym}, ${a.dir}, ${a.target}, ${a.label}, ${a.currency}, ${a.lang}, ${a.cc})`;
  } catch { return res.status(500).json({ ok: false, error: "failed" }); }
  res.json({ ok: true, sub: a.tokenHash });
});
app.get("/api/push/native-alerts", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  const sub = clean(req.query.sub, 64);
  if (!isTokenHash(sub)) return res.status(400).json({ ok: false, error: "invalid sub" });
  try {
    const alerts = await dbSql`SELECT id, sym, dir, target, label, currency, created_at FROM native_alerts WHERE token_hash = ${sub} AND fired_at IS NULL ORDER BY id DESC LIMIT 20`;
    res.json({ ok: true, alerts });
  } catch { res.status(500).json({ ok: false, error: "failed" }); }
});
app.delete("/api/push/native-alerts/:id", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  const sub = clean(req.query.sub, 64), id = Number(req.params.id);
  if (!isTokenHash(sub) || !Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, error: "invalid input" });
  try {
    const n = (await dbSql`DELETE FROM native_alerts WHERE id = ${id} AND token_hash = ${sub} RETURNING 1`).length;
    res.json({ ok: true, deleted: n });
  } catch { res.status(500).json({ ok: false, error: "failed" }); }
});
// Deep links mirror the site's own URL rules (paths.ts): tail assets live on
// /{lang}/p/{slug}/, gold IS the country home, other core assets live under
// the subscriber's country — the page the alert was created from.
const pushPath = (lang, cc0, sym) => {
  const meta = BY_SYM[sym], cc = String(cc0 || "").toLowerCase();
  return meta?.tail ? `/${lang}/p/${meta.slug}/` : sym === "GOLD" && cc ? `/${lang}/${cc}/` : cc && meta?.slug ? `/${lang}/${cc}/${meta.slug}/` : `/${lang}/`;
};
// A stale price never latches a crossing (post-962 audit, all alert
// twins): if a feed died after crossing, a newly created alert fired
// immediately on a days-old cached price as if it had just crossed.
// Cadence-aware window (staleWindowMs); an already-latched crossing
// stays due — it was observed while fresh.
const freshCrossed = (a, nowMs) => {
  const e = cache.prices[a.sym];
  if (!e || e.price == null) return false;
  const t = Number(e.t);
  if (!Number.isFinite(t) || t <= 0 || t > nowMs + 5 * 60 * 1000 ||
      nowMs - t > staleWindowMs(e, a.sym)) return false;
  return a.dir === "above" ? e.price >= a.target : e.price <= a.target;
};
const pushAttempts = new Map(); // push alert id -> {count, retryAt} backoff (alert-attempts.js; cap = cooldown, never death)
async function checkPushAlerts() {
  // No pushReady early-return: crossings latch even while VAPID is
  // unconfigured (send gate below), twin of checkNativePriceAlerts.
  if (!dbSql) return;
  let list; try { list = await activePushAlerts(); } catch { return; }
  const nowMs = Date.now();
  for (const a of list) {
    const crossedNow = freshCrossed(a, nowMs);
    // Crossing latch: a latched alert stays due even if the price
    // crossed back during quiet hours / backoff (deferral-loss fix,
    // twin of checkNativeAlerts). Stale latches retire unsent.
    const latchMs = a.crossed_at ? new Date(a.crossed_at).getTime() : NaN;
    if (!crossedNow && !Number.isFinite(latchMs)) continue;
    if (Number.isFinite(latchMs) && nowMs - latchMs > LATCH_MAX_AGE_MS) {
      clearAttempts(pushAttempts, a.id);
      await markPushAlertFired(a.id).catch(() => {}); // retire: too stale to deliver
      continue;
    }
    if (!Number.isFinite(latchMs)) await markPushAlertCrossed(a.id).catch(() => {});
    // Settings gate: master off / alerts type off / quiet hours defer
    // the alert (never mark it fired) — the latch above keeps it due
    // once the device allows it again, still one-shot. Legacy
    // subscriptions keep alerts on: creating the alert was explicit.
    if (!canSend(a.prefs, "alerts", { legacyWebSubscription: true })) continue;
    if (!pushReady) continue; // latched above; delivers once VAPID keys land
    if (!attemptDue(pushAttempts, a.id, nowMs)) continue;
    const site = process.env.SITE_URL || "https://radarprice.org";
    const name = BY_SYM[a.sym]?.name || a.sym;
    const lang = /^[a-z-]{2,8}$/.test(a.lang || "") ? a.lang : "en";
    const ar = lang === "ar";
    const title = ar
      ? `تنبيه سعر: ${name} ${a.dir === "above" ? "تجاوز" : "انخفض دون"} ${a.label || a.target}`
      : `Price alert: ${name} ${a.dir === "above" ? "rose above" : "fell below"} ${a.label || a.target}`;
    const body = ar
      ? `${name} تجاوز هدفك (${a.label || a.target}). لن يتكرر هذا التنبيه.`
      : `${name} has crossed your target (${a.label || a.target}). This alert will not repeat.`;
    const payload = JSON.stringify({ title, body, url: `${site}${pushPath(lang, a.cc, a.sym)}` });
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, payload, { TTL: 3600, urgency: "high", topic: `alert-${a.sym}`.slice(0,32) });
      clearAttempts(pushAttempts, a.id); await markPushAlertFired(a.id).catch(() => {});
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { clearAttempts(pushAttempts, a.id); await deletePushSubscription(a.endpoint).catch(() => {}); } // subscription is gone for good
      else {
        // 429 = push-service quota (never counts toward the cap);
        // 401/403 = VAPID config; 5xx/network = transient.
        const category = e?.statusCode === 429 ? "quota"
          : (e?.statusCode === 401 || e?.statusCode === 403) ? "config" : "transient";
        recordAttemptFailure(pushAttempts, a.id, { nowMs, category });
        console.error("push alert send error", a.id, e?.statusCode || "", e?.message || e);
      }
    }
  }
}

// Native twin of checkPushAlerts: same 5-minute interval, same one-shot
// semantics, FCM delivery. Fail-closed until FCM is configured (the admin
// broadcast gate). Prefs gate mirrors web push exactly: an explicit
// master-off or alerts-off choice blocks, a token with no stored choice
// still receives the alert its owner explicitly created, quiet hours hold.
const nativePushAttempts = new Map(); // native alert id -> {count, retryAt} backoff (alert-attempts.js)
async function checkNativePriceAlerts() {
  // No fcmConfigured() early-return: crossings must latch even while
  // FCM is unconfigured, or a recross during the config outage loses
  // the alert. Sends fail as category "config" (no cap counting).
  if (!dbSql) return;
  let rows;
  try {
    rows = await dbSql`SELECT a.id, a.token, a.sym, a.dir, a.target, a.label, a.lang, a.cc, a.crossed_at, t.prefs, t.platform, t.token_kind
      FROM native_alerts a JOIN push_tokens t ON t.token = a.token
      WHERE a.fired_at IS NULL AND a.created_at > now() - interval '90 days'`;
  } catch { return; }
  await checkNativeAlerts({
    rows, // prefs/quiet-hours/token-kind gates live in checkNativeAlerts (defer, never drop)
    prices: cache.prices,
    send: (row, p) => sendFcmPush({ token: row.token, ...p }),
    markFired: (id) => dbSql`UPDATE native_alerts SET fired_at = now() WHERE id = ${id}`,
    markCrossed: (id) => dbSql`UPDATE native_alerts SET crossed_at = COALESCE(crossed_at, now()) WHERE id = ${id} AND fired_at IS NULL`,
    retireAlert: (id) => dbSql`UPDATE native_alerts SET fired_at = now() WHERE id = ${id} AND fired_at IS NULL`,
    pruneToken: (t) => dbSql`DELETE FROM push_tokens WHERE token = ${t}`,
    pathFor: pushPath,
    site: process.env.SITE_URL,
    nameFor: (s) => BY_SYM[s]?.name,
    attempts: nativePushAttempts,
  });
}

// ---- daily digest (v2): one short morning notification for opted-in
// subscriptions — the prices of the symbols the device follows (its push
// alerts, active or fired), or the day's top movers when it follows none.
// Text comes from the site's own dictionaries (push_digest_title /
// push_digest_body in web/src/i18n/lang) so it lands in the subscription's
// language; English + a hardcoded Arabic fallback cover a missing file. ----
const digestDictCache = new Map();
function digestUi(lang) {
  if (digestDictCache.has(lang)) return digestDictCache.get(lang);
  let ui = null;
  try { ui = JSON.parse(fs.readFileSync(path.join(__dirname, "web", "src", "i18n", "lang", `${lang}.json`), "utf-8"))?.ui || null; } catch {}
  digestDictCache.set(lang, ui);
  return ui;
}
function digestText(lang, itemsText) {
  const ui = digestUi(lang) || (lang !== "en" ? digestUi("en") : null);
  const title = ui?.push_digest_title || (lang === "ar" ? "موجزك اليومي" : "Your daily digest");
  const tpl = ui?.push_digest_body || (lang === "ar" ? "الأسعار الآن: {items}" : "Prices now: {items}");
  return { title, body: tpl.replace("{items}", itemsText) };
}
const fmtDigestPrice = (v) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 6 });
const digestAttempts = new Map(); // endpoint:UTC-date -> {count, retryAt} backoff (alert-attempts.js)
async function checkPushDigests() {
  if (!pushReady || !dbSql) return; // dark until the owner sets the VAPID keys
  if (new Date().getUTCHours() < 6) return; // morning digest: the first run at/after 06:00 UTC sends it
  let subs; try { subs = await digestSubscribers(); } catch { return; }
  if (!subs.length) return;
  let overview; try { overview = await getOverviewBody(); } catch { return; }
  const items = overview?.items || {};
  const movers = Object.entries(items)
    .filter(([, v]) => v && v.price != null && v.changePct != null)
    .sort((x, y) => Math.abs(y[1].changePct) - Math.abs(x[1].changePct))
    .slice(0, 3).map(([sym]) => sym);
  const site = process.env.SITE_URL || "https://radarprice.org";
  const todayKey = new Date().toISOString().slice(0, 10);
  for (const s of subs) {
    // Settings gate: master off / daily type off / quiet hours defer the
    // digest without marking it sent, so it still lands today once the
    // device allows it. The legacy digest flag already filtered `subs`;
    // prefs add the master/quiet choice on top.
    if (s.prefs && !canSend(s.prefs, "daily")) continue;
    const akey = `${s.endpoint}:${todayKey}`;
    if (!attemptDue(digestAttempts, akey)) continue;
    // Favorite assets from the settings screen come first, then the
    // symbols this device follows via alerts, then the day's movers.
    let syms = prefsOf(s.prefs, true).favorites.filter((sym) => BY_SYM[sym]);
    if (!syms.length) { try { syms = (await pushAlertSyms(s.endpoint)).map((r) => r.sym); } catch {} }
    const use = syms.length ? syms : movers;
    const parts = use.map((sym) => {
      const it = items[sym];
      if (!it || it.price == null) return null;
      const chg = it.changePct != null ? ` (${it.changePct >= 0 ? "+" : ""}${it.changePct}%)` : "";
      return `${BY_SYM[sym]?.name || sym} ${fmtDigestPrice(it.price)}${chg}`;
    }).filter(Boolean);
    if (!parts.length) continue;
    const lang = /^[a-z-]{2,8}$/.test(s.lang || "") ? s.lang : "en";
    const { title, body } = digestText(lang, parts.join(" · "));
    const payload = JSON.stringify({ title, body, url: `${site}${pushPath(lang, s.cc, use[0])}` });
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 43200, urgency: "normal", topic: "daily-digest" });
      clearAttempts(digestAttempts, akey); await markDigestSent(s.endpoint).catch(() => {});
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) { clearAttempts(digestAttempts, akey); await deletePushSubscription(s.endpoint).catch(() => {}); } // subscription is gone for good
      else { recordAttemptFailure(digestAttempts, akey, { category: e?.statusCode === 429 ? "quota" : "transient" }); console.error("push digest send error", e?.statusCode || "", e?.message || e); }
    }
  }
}

const nativeDigestAttempts = new Map(); // token:UTC-date -> backoff (pruned to today each pass)
async function checkNativeDigests() {
  if (!fcmConfigured() || !dbSql || new Date().getUTCHours() < 6) return;
  // DB dedupe (push_tokens.last_digest_date, twin of web digest): the
  // old in-memory Set re-sent the digest after every restart, grew
  // unbounded, and a failed send retried every 5 min all day.
  let rows; try { rows = await dbSql`SELECT token, lang, cc, prefs, token_kind, platform FROM push_tokens WHERE last_digest_date IS NULL OR last_digest_date < (now() AT TIME ZONE 'UTC')::date`; } catch { return; }
  const overview = await getOverviewBody().catch(() => null); const items = overview?.items || {};
  const movers = Object.entries(items).filter(([,v]) => v?.price != null && v?.changePct != null)
    .sort((x,y) => Math.abs(y[1].changePct)-Math.abs(x[1].changePct)).slice(0,3).map(([s]) => s);
  if (!movers.length) return;
  const site = process.env.SITE_URL || "https://radarprice.org";
  const today = new Date().toISOString().slice(0,10);
  for (const k of nativeDigestAttempts.keys()) if (!k.endsWith(`:${today}`)) nativeDigestAttempts.delete(k);
  for (const r of rows) {
    if (!isFcmSendable(r) || !canSend(r.prefs, "daily")) continue;
    const key = `${r.token}:${today}`;
    if (!attemptDue(nativeDigestAttempts, key)) continue;
    const favs = prefsOf(r.prefs, true).favorites.filter((s) => BY_SYM[s] && items[s]?.price != null);
    const use = favs.length ? favs.slice(0,3) : movers;
    const parts = use.map((s) => `${BY_SYM[s]?.name || s} ${fmtDigestPrice(items[s].price)}`).join(" · ");
    const lang = /^[a-z-]{2,8}$/.test(r.lang || "") ? r.lang : "en";
    const { title, body } = digestText(lang, parts);
    const out = await sendFcmPush({ token: r.token, title, body, url: `${site}${pushPath(lang, r.cc, use[0])}`, type: "daily", badge: 1 });
    if (out.ok) {
      clearAttempts(nativeDigestAttempts, key);
      await dbSql`UPDATE push_tokens SET last_digest_date = (now() AT TIME ZONE 'UTC')::date WHERE token = ${r.token}`.catch(() => {});
    } else if (out.invalidToken) {
      clearAttempts(nativeDigestAttempts, key);
      await dbSql`DELETE FROM push_tokens WHERE token = ${r.token}`.catch(() => {});
    } else recordAttemptFailure(nativeDigestAttempts, key, { category: out.category || "transient", retryAfterMs: out.retryAfterMs });
  }
}
mountClients({ app, okAdmin, okAdminPost, limited, clientIp, EMAIL_RE, clean, getOverview: getOverviewBody, getRates: () => RATES, BY_SYM, CATALOG, sendMail });
// Phase 6: privacy rights (deletion/export requests + admin execution).
mountPrivacyRights({ app, sql: dbSql, okAdmin, okAdminPost, limited, clientIp, sendMail, clean, EMAIL_RE });
mountAdTelemetry({ app, sql: dbSql, okAdmin, limited, clientIp });
mountEmailSuppression({ app, sql: dbSql, okAdmin, okAdminPost, expressText: (req, res, next) => next() }); // raw text parsed above
// Phase 4: edge gateway internal sync endpoints (keys/snapshot/usage),
// HMAC-signed, env-gated: without GATEWAY_SECRET nothing is mounted
// (fail closed) and origin behaviour is unchanged. Rates source is
// neutralized per owner rule before it can reach the edge.
if (process.env.GATEWAY_SECRET) {
  mountGateway({ app, sql: dbSql, PLANS, getOverview: getOverviewBody,
    getRates: () => ({ ...RATES, source: "Radar Price" }), CATALOG })
    .catch((e) => console.error("gateway mount", e));
} else console.log("gateway: GATEWAY_SECRET unset, internal endpoints not mounted");
const telegram = mountTelegram({ app, limited, clientIp, getOverview: getOverviewBody, getRates: () => RATES, CATALOG, kvGet, kvSet, getWeeklyBrief: () => buildWeeklyBrief({ getOverview: getOverviewBody, dailyHistory, catalog: CATALOG, bySym: BY_SYM }), tgAlerts: { add: addTgAlert, count: countTgAlerts, active: activeTgAlerts, markFired: markTgAlertFired, markCrossed: markTgAlertCrossed, list: listTgAlerts, remove: deleteTgAlert }, tgLocalAlerts: { add: addTgLocalAlert, count: countTgLocalAlerts, active: activeTgLocalAlerts, markSent: markTgLocalAlertSent, retire: retireTgLocalAlert, list: listTgLocalAlerts, remove: deleteTgLocalAlert } });
// Brief card first: its literal /api/card/brief/today.png route must win over /api/card/:cc/:file.
mountBriefCard({ app, limited, clientIp, getOverview: getOverviewBody, getRates: () => RATES });
mountCard({ app, limited, clientIp, getOverview: getOverviewBody, getRates: () => RATES, dailyHistory, getCacheHistory: () => cache.history });
app.post("/api/alerts", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (limited(clientIp(req), "alerts", 10, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const email = clean(b.email, 200), sym = clean(b.sym, 20).toUpperCase(), dir = b.dir === "below" ? "below" : "above", target = Number(b.target);
  if (!EMAIL_RE.test(email) || !BY_SYM[sym] || !Number.isFinite(target) || target <= 0) return res.status(400).json({ ok: false, error: "invalid input" });
  const token = crypto.randomBytes(16).toString("hex");
  try { const added = await addAlert({ email, sym, dir, target, label: clean(b.label, 60), lang: clean(b.lang, 8), token });
    if (added === "cap") return res.status(400).json({ ok: false, error: "alert limit reached" });
    if (!added) return res.status(503).json({ ok: false, error: "storage unavailable" }); } catch { return res.status(500).json({ ok: false, error: "failed" }); }
  // Double opt-in: the alert cannot fire until the inbox owner clicks
  // the confirmation link (db activeAlerts filters confirmed_at).
  const confirmUrl = `${(process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com")}/api/alerts/confirm?token=${token}`;
  const m = optInEmail("alerts", confirmUrl, clean(b.lang, 8));
  if (RESEND_API_KEY) sendMail(email, m.subject, m.text).catch(() => {});
  res.json({ ok: true, delivery: RESEND_API_KEY ? "confirm-email" : "pending-config" });
});
app.get("/api/alerts/confirm", async (req, res) => { const n = await confirmAlert(clean(req.query.token, 64)).catch(() => 0); res.type("text").send(n ? "Alert confirmed. It will fire when your target is crossed." : "Alert not found or already sent."); });
// Newsletter double opt-in: subscribe -> confirm link -> confirmed;
// unsubscribe idempotent. Nothing is ever sent before confirmation.
app.post("/api/newsletter/subscribe", async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  if (limited(clientIp(req), "newsletter", 5, 3600 * 1000)) return res.status(429).json({ ok: false, error: "too many requests" });
  const email = clean(b.email, 200), lang = clean(b.lang, 8) || "en";
  if (!EMAIL_RE.test(email)) return res.status(400).json({ ok: false, error: "invalid email" });
  if (!dbSql) return res.status(503).json({ ok: false, error: "storage unavailable" });
  const token = newOptInToken();
  let active = false;
  try {
    // A confirmed, not-unsubscribed address keeps its token and gets NO
    // new confirm mail: unauthenticated re-subscribe used to rotate the
    // token (breaking the unsubscribe link in every earlier email) and
    // mail-bomb the inbox at the per-IP limit. Pending/unsubscribed
    // rows still rotate + re-confirm (lost-mail / resubscribe flows).
    const rows = await dbSql`INSERT INTO email_subscriptions (email, kind, lang, token) VALUES (${email}, 'newsletter', ${lang}, ${token})
      ON CONFLICT (email, kind) DO UPDATE SET
        token = CASE WHEN email_subscriptions.confirmed_at IS NOT NULL AND email_subscriptions.unsubscribed_at IS NULL
                     THEN email_subscriptions.token ELSE EXCLUDED.token END,
        lang = EXCLUDED.lang
      RETURNING (confirmed_at IS NOT NULL AND unsubscribed_at IS NULL) AS active`;
    active = !!rows[0]?.active;
  } catch { return res.status(500).json({ ok: false, error: "failed" }); }
  if (active) return res.json({ ok: true, delivery: "already-subscribed" });
  const confirmUrl = `${(process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com")}/api/newsletter/confirm?token=${token}`;
  const m = optInEmail("newsletter", confirmUrl, lang);
  const unsubUrl = `${(process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com")}/api/newsletter/unsubscribe?token=${token}`;
  if (RESEND_API_KEY) sendMail(email, m.subject, m.text + `\nUnsubscribe: ${unsubUrl}\n`, { listUnsubscribeUrl: unsubUrl }).catch(() => {});
  res.json({ ok: true, delivery: RESEND_API_KEY ? "confirm-email" : "pending-config" });
});
app.get("/api/newsletter/confirm", async (req, res) => {
  if (!dbSql) return res.status(503).type("text").send("Unavailable.");
  const n = (await dbSql`UPDATE email_subscriptions SET confirmed_at = COALESCE(confirmed_at, now()), unsubscribed_at = NULL WHERE token = ${clean(req.query.token, 64)} RETURNING 1`.catch(() => [])).length;
  res.type("text").send(n ? "Subscription confirmed. Welcome to Radar Price." : "Link not found.");
});
app.get("/api/newsletter/unsubscribe", async (req, res) => {
  if (!dbSql) return res.status(503).type("text").send("Unavailable.");
  const n = (await dbSql`UPDATE email_subscriptions SET unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE token = ${clean(req.query.token, 64)} RETURNING 1`.catch(() => [])).length;
  res.type("text").send(n ? "Unsubscribed. You will not receive the newsletter." : "Link not found.");
});
app.get("/api/alerts/cancel", async (req, res) => { const n = await cancelAlert(clean(req.query.token, 64)).catch(() => 0); res.type("text").send(n ? "Alert cancelled." : "Alert not found or already sent."); });
// RFC 8058 one-click unsubscribe (mail clients POST List-Unsubscribe-Post).
app.post("/api/newsletter/unsubscribe", async (req, res) => {
  if (!dbSql) return res.status(503).json({ ok: false });
  const tok = clean(req.query.token || req.body?.token, 64);
  await dbSql`UPDATE email_subscriptions SET unsubscribed_at = COALESCE(unsubscribed_at, now()) WHERE token = ${tok}`.catch(() => {});
  res.json({ ok: true });
});
app.post("/api/alerts/cancel", async (req, res) => { await cancelAlert(clean(req.query.token || req.body?.token, 64)).catch(() => 0); res.json({ ok: true }); });
const alertAttempts = new Map(); // alert id -> {count, retryAt} backoff (alert-attempts.js; cap = cooldown, never death)
async function checkPriceAlerts() {
  // No RESEND early-return: crossings latch even while mail is
  // unconfigured (twin of checkPushAlerts/checkNativePriceAlerts).
  let list; try { list = await activeAlerts(); } catch { return; }
  const nowMs = Date.now();
  for (const a of list) {
    const crossedNow = freshCrossed(a, nowMs);
    const latchMs = a.crossed_at ? new Date(a.crossed_at).getTime() : NaN;
    if (!crossedNow && !Number.isFinite(latchMs)) continue;
    if (Number.isFinite(latchMs) && nowMs - latchMs > LATCH_MAX_AGE_MS) {
      clearAttempts(alertAttempts, a.id);
      await markAlertFired(a.id).catch(() => {}); // retire: too stale to deliver
      continue;
    }
    if (!Number.isFinite(latchMs)) await markAlertCrossed(a.id).catch(() => {});
    if (!RESEND_API_KEY) continue; // latched above; delivers once mail lands
    if (!attemptDue(alertAttempts, a.id, nowMs)) continue;
    const site = process.env.SITE_URL || "https://radarprice.org";
    const name = BY_SYM[a.sym]?.name || a.sym;
    const cancel = `${(process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com")}/api/alerts/cancel?token=${a.token}`;
    const ar = a.lang === "ar";
    const subject = ar
      ? `تنبيه سعر: ${name} ${a.dir === "above" ? "تجاوز" : "انخفض دون"} ${a.label || a.target}`
      : `Price alert: ${name} ${a.dir === "above" ? "rose above" : "fell below"} ${a.label || a.target}`;
    const body = ar
      ? `${name} تجاوز هدفك (${a.label || a.target}).\n\nلن يتكرر هذا التنبيه. للإلغاء: ${cancel}\n${site}`
      : `${name} has crossed your target (${a.label || a.target}).\n\nThis alert will not repeat. Cancel/ignore: ${cancel}\n${site}`;
    const ok = await sendMail(a.email, subject, body, { listUnsubscribeUrl: cancel }).catch((e) => { console.error("alert mail error", a.id, e?.message || e); return false; });
    if (ok) { clearAttempts(alertAttempts, a.id); await markAlertFired(a.id).catch(() => {}); }
    else recordAttemptFailure(alertAttempts, a.id, { nowMs, category: "transient" });
  }
}let alertPassRunning = false;
setInterval(() => { if (alertPassRunning) return; alertPassRunning = true;
  Promise.allSettled([checkPriceAlerts(), checkPushAlerts(), checkNativePriceAlerts(), checkPushDigests(), checkNativeDigests(),
    telegram.checkBrief().then(() => telegram.checkWeekly()), telegram.checkTgAlerts(), telegram.checkLocalAlerts()])
    .finally(() => { alertPassRunning = false; }); }, 5 * 60 * 1000);

// ---------- start ----------
initDb().then((on) => {
  console.log(on ? "DB ready" : "DB disabled (no DATABASE_URL)");
  // Local-price history capture: ingest the static local rows (fuel +
  // gold boards) into Postgres beside the global series. First run is the
  // backfill; every later boot appends only changed rows (idempotent).
  // Fail-safe by design — ingestLocalHistory never throws into serving.
  if (on) captureLocalHistory();
}).catch((e) => console.error("DB init failed", e.message || e));
// Local-gap series capture rides the same ingest: the global leg is the
// live GOLD cache entry + the in-memory FX basket, freshness-guarded by
// localGapGlobalInput. At boot the feeds may not have landed yet, so a
// not-ready leg retries every 10 minutes (bounded) instead of losing
// the UTC day; the daily interval re-arms it. Idempotent per day in
// the table itself, so boot + retry + daily overlaps are no-ops.
let localGapRetryTimer = null;
function captureLocalHistory(attempt = 0) {
  if (!dbSql) return;
  const localGap = localGapGlobalInput({ gold: get("GOLD"), rates: RATES });
  ingestLocalHistory(dbSql, { localGap }).catch(() => {});
  if (localGapRetryTimer) { clearTimeout(localGapRetryTimer); localGapRetryTimer = null; }
  if (!localGap && attempt < 36) {
    console.log("local-gap capture waiting for fresh GOLD/FX legs, retry in 10m");
    localGapRetryTimer = setTimeout(() => captureLocalHistory(attempt + 1), 10 * 60 * 1000);
    localGapRetryTimer.unref?.();
  }
}
setInterval(() => { captureLocalHistory(); }, 24 * 60 * 60 * 1000);
setInterval(() => pruneTicks().catch(() => {}), 6 * 60 * 60 * 1000);
// Flush batched database writes on shutdown so a deploy/restart does not
// lose the current cadence window of ticks/hits (bounded wait, then exit).
let shuttingDown = false;
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.once(sig, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await Promise.race([flushDbBatches("shutdown"), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    process.exit(0);
  });
}
// Final error handler: API clients always get JSON, never the Express HTML page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  obsLog.error("unhandled_error", { message: err?.message || String(err), path: req.path }); errorTracker.capture(err, { path: req.path, method: req.method }).catch(() => {});
  if (res.headersSent) return;
  res.status(500).json({ error: "internal error" });
});

// ---------- embeddable price widget ----------
// Local-price badge variants (embed-badge.js) mount first so the
// literal /embed/badge.svg route wins over /embed/:symbol below.
// Ships OFF (see loadBadgeConfig): while off, nothing here changes
// the legacy card's behaviour.
const embedBadges = mountEmbedBadges({ app, limited, clientIp, getOverview: getOverviewBody, getRates: () => RATES, bySym: BY_SYM, loadConfig: loadBadgeConfig, site: process.env.SITE_URL || "https://radarprice.org" });
// A third-party site adds:
//   <div data-gp-widget="GOLD"></div><script async src="https://<this-backend>/widget.js"></script>
// and gets a live, self-contained price card (iframe) with a link back to the site.
// The card is responsive: it never exceeds its container's width
// (max-width:100%) and keeps the 300x118 aspect ratio while shrinking.
// Elements added after load (SPA / infinite scroll) are picked up by a
// MutationObserver, and hosts may also call window.RadarPriceWidget.init()
// (optionally with a root element) at any time. Initialisation is
// idempotent: an element that already holds its widget iframe is never
// given a second one, and re-including this script only re-runs init().
// Existing embed attributes are unchanged: data-gp-widget (symbol,
// default GOLD) plus optional data-variant / data-cc / data-lang /
// data-karat, forwarded to /embed/:symbol exactly as before.
app.get("/widget.js", (req, res) => {
  res.type("application/javascript").set("Cache-Control", "public, max-age=3600").send(
    `(function(){
  if(window.RadarPriceWidget&&window.RadarPriceWidget.__radarPriceWidget){window.RadarPriceWidget.init();return;}
  var me=document.currentScript;var base=location.origin;
  try{if(me&&me.src)base=new URL(me.src).origin;}catch(e){}
  function initOne(el){
    if(!el||el.nodeType!==1||!el.hasAttribute||!el.hasAttribute("data-gp-widget"))return;
    if(el.getAttribute("data-gp-widget-init")==="1"&&el.querySelector("iframe[data-gp-widget-frame]"))return;
    var sym=(el.getAttribute("data-gp-widget")||"GOLD").toUpperCase();
    var q=new URLSearchParams();
    ["variant","cc","lang","karat","theme","size","chart"].forEach(function(k){var v=el.getAttribute("data-"+k);if(v)q.set(k,v);});
    var qs=q.toString();
    var f=document.createElement("iframe");
    f.src=base+"/embed/"+encodeURIComponent(sym)+(qs?"?"+qs:"");
    var compact=el.getAttribute("data-size")==="compact";var chart=el.getAttribute("data-chart")==="1";f.width=compact?"240":"300";f.height=chart?(compact?"140":"180"):(compact?"84":"118");
    f.setAttribute("data-gp-widget-frame","1");
    f.style.border="0";f.style.borderRadius="12px";
    f.style.display="block";f.style.maxWidth="100%";f.style.height="auto";f.style.aspectRatio=chart?(compact?"240 / 140":"300 / 180"):(compact?"240 / 84":"300 / 118");
    f.loading="lazy";f.title=sym+" price";
    el.setAttribute("data-gp-widget-init","1");
    el.appendChild(f);
  }
  function init(root){
    var scope=(root&&root.querySelectorAll)?root:document;
    if(scope.nodeType===1&&scope.hasAttribute&&scope.hasAttribute("data-gp-widget"))initOne(scope);
    scope.querySelectorAll("[data-gp-widget]").forEach(initOne);
  }
  window.RadarPriceWidget={__radarPriceWidget:true,init:init};
  init();
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){init();});
  if(typeof MutationObserver!=="undefined"&&document.documentElement){
    new MutationObserver(function(mutations){
      mutations.forEach(function(m){
        if(m.type==="attributes"){initOne(m.target);return;}
        m.addedNodes.forEach(function(node){
          if(!node||node.nodeType!==1)return;
          if(node.hasAttribute&&node.hasAttribute("data-gp-widget"))initOne(node);
          if(node.querySelectorAll)node.querySelectorAll("[data-gp-widget]").forEach(initOne);
        });
      });
    }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["data-gp-widget"]});
  }
})();`);
});
// Response contract for /embed/:symbol:
//   known symbol, live price cached   -> 200, live render
//   known symbol, live entry missing  -> 200, last-known render (overview history tier)
//   known symbol, no price anywhere   -> 503 "Price temporarily unavailable."
//   symbol not in the catalog         -> 404 "Unknown symbol." (the ONLY 404 case)
app.get("/embed/:symbol", async (req, res) => {
  const sym = String(req.params.symbol || "").toUpperCase();
  // Local-price badge variant (?variant=gold-gram|fuel|spot&cc=&lang=):
  // handled only while the owner flag is on; flag off (or no variant)
  // falls through to the legacy USD card below, unchanged.
  if (req.query.variant && await embedBadges.handleBadge(req, res, sym)) return;
  const meta = BY_SYM[sym];
  // The 404 is reserved for symbols genuinely absent from the catalog (e.g. XAU).
  if (!meta) return res.status(404).type("html").send("<!doctype html><title>Not found</title><p>Unknown symbol.</p>");
  let v = get(sym);
  let chg = null;
  let asOf = v ? asOfOf(v.t) : null;
  if (v) {
    const hist = (cache.history && cache.history[sym]) || [];
    const prev = hist.length > 1 ? hist[hist.length - 2].value : null;
    chg = prev ? ((v.price - prev) / prev) * 100 : null;
  } else {
    // Known symbol whose live cache entry is missing (feed hiccup, admin
    // cache clear, fresh restart): serve the overview's last-known price —
    // the same history fallback the site and the share cards use — instead
    // of killing the widget with a misleading "Unknown symbol." 404. The
    // overview's changePct already applies the spot-vs-futures guard for
    // gold/silver, so reuse it rather than recomputing from cache history.
    const body = await getOverviewBody().catch(() => null);
    const item = body && body.items ? body.items[sym] : null;
    if (item && item.price != null) {
      v = { price: item.price };
      chg = item.changePct != null ? item.changePct : null;
      asOf = asOfOf(item.t);
    }
  }
  if (!v) return res.status(503).type("html").send("<!doctype html><title>Price unavailable</title><p>Price temporarily unavailable.</p>");
  const perGram = meta.kind === "precious" ? `<div class="sub">$${(v.price / 31.1035).toFixed(2)} / gram</div>` : "";
  // Magnitude-aware price format (gap scans 2026-12-24): a flat 2dp
  // rendered micro-priced assets (PEPE/SHIB ~4e-6) as "$0.00" and FX
  // pairs near 1 (EUR/USD 1.0678) as "$1.07" (~0.5% grain). Keep 2dp
  // for ordinary prices, 4dp in [1,100), 6dp in [0.01,1), and 6
  // significant figures below 0.01 so no live price prints as zero.
  const fmtPrice = (p) => {
    const n = Number(p), a = Math.abs(n);
    if (!Number.isFinite(n)) return "—";
    if (a !== 0 && a < 0.01) return n.toLocaleString("en-US", { maximumSignificantDigits: 6 });
    return n.toLocaleString("en-US", { maximumFractionDigits: a >= 100 ? 2 : a >= 1 ? 4 : 6 });
  };
  if (!Number.isFinite(chg)) chg = null;
  const asOfLine = asOf ? `<div class="sub"><time datetime="${asOf.iso}">as of ${asOf.text} UTC</time></div>` : "";
  // ?chart=1 adds a sparkline of the cached daily history (<=30 points,
  // embed-chart.js). Fewer than two points -> "" and the card is byte-
  // identical to the legacy card; no interpolated or invented trend.
  const chartSvg = req.query.chart === "1" ? sparklineSvg((cache.history && cache.history[sym]) || [], { width: req.query.size === "compact" ? 212 : 268 }) : "";
  const site = process.env.SITE_URL || "https://radarprice.org";
  const light = req.query.theme === "light";
  const compact = req.query.size === "compact";
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  res.type("html").set("Cache-Control", "public, max-age=300").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(meta.name)} price</title><style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${light ? "#ffffff" : "#0f1420"};color:${light ? "#14202e" : "#eef2f7"}} .w{padding:12px 14px} .k{font-size:12px;opacity:.75;letter-spacing:.04em;text-transform:uppercase} .p{font-size:${compact ? "20px" : "28px"};font-weight:700;margin:2px 0} .p small{font-size:13px;font-weight:500;opacity:.7} .up{color:#3fb97f}.dn{color:#e5604f} .sub{font-size:12px;opacity:.8} a{color:#8ab4ff;text-decoration:none;font-size:11px}</style></head><body><div class="w"><div class="k">${esc(meta.name)} \u00b7 USD</div><div class="p">$${fmtPrice(v.price)}${chg != null ? ` <small class="${chg >= 0 ? "up" : "dn"}">${chg >= 0 ? "\u25b2" : "\u25bc"} ${Math.abs(chg).toFixed(2)}%</small>` : ""}</div>${perGram}${chartSvg}${asOfLine}<a href="${esc(site)}" target="_blank" rel="noopener">Powered by Radar Price</a></div></body></html>`);
});

// oEmbed provider (oembed.js): consumers (WordPress, Notion, chat
// unfurlers) turn a Radar Price asset-page URL into the same 300x118
// iframe card the widget page hands out. Public like /embed (CORS
// open above, proxied at radarprice.org/oembed by
// web/functions/oembed.js); discovery <link rel="alternate"
// type="application/json+oembed"> is a stacked Base.astro follow-up.
app.get("/oembed", (req, res) => {
  if (limited(clientIp(req), "oembed", 2000, 3600 * 1000))
    return res.status(429).set("Cache-Control", "no-store").json({ error: "too many requests" });
  const out = buildOEmbed({
    url: typeof req.query.url === "string" ? req.query.url : null,
    format: typeof req.query.format === "string" ? req.query.format : null,
    maxwidth: req.query.maxwidth, maxheight: req.query.maxheight,
    site: process.env.SITE_URL || "https://radarprice.org",
    catalog: CATALOG, bySym: BY_SYM,
  });
  if (out.error)
    return res.status(out.status).set("Cache-Control", "no-store").json({ error: out.error });
  return res.set("Cache-Control", "public, max-age=300").json(out.body);
});

// Final 404: unknown paths are JSON with no-store, never the Express
// HTML default — and never the public cache header the cache middleware
// set before routing knew the path does not exist. Registered after the
// embed routes so it only sees genuinely unmatched paths.
// eslint-disable-next-line no-unused-vars
app.use((req, res, next) => {
  res.status(404).set("Cache-Control", "no-store").json({ error: "not found" });
});
// Final error handler for the embed routes above (the earlier one sits
// before them): API clients always get JSON, never the Express HTML page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  obsLog.error("unhandled_error", { message: err?.message || String(err), path: req.path }); errorTracker.capture(err, { path: req.path, method: req.method }).catch(() => {});
  if (res.headersSent) return;
  res.status(500).json({ error: "internal error" });
});

applyHttpTimeouts(app.listen(PORT, () => console.log(`Backend running on :${PORT}`)));
