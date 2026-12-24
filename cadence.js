// cadence.js — market-hours calendar + fetch scheduler + bandwidth guardrail
// (cadence plan variant B, owner-approved 2026-12-10; see
// gp-growth/CADENCE-PLAN-2026-12-10.md v3 and CADENCE-323-MAPPING.md).
//
// Why: Render Hobby meters 5 GB outbound bandwidth per calendar month.
// Fetching closed markets burns that allowance for prices that cannot move;
// polling slow sources fast burns it for theatre. Variant B spends ~4.0
// GB/month: fast only where the source genuinely refreshes fast, heartbeat
// only while a market is closed, and an egress guardrail that slows
// non-critical classes automatically if the projected month-end total
// threatens the cap — the cap can never be blown silently mid-month.
//
// All session windows are exchange-local wall times converted through the
// IANA timezone database (Intl), never fixed UTC offsets, so US/EU/Egypt
// DST transitions — which do not align for ~6-8 weeks a year — stay right.

const MIN = 60_000;
const HOUR = 60 * MIN;

// ---------- session windows (exchange-local) ----------
// window: { days: [0=Sun..6=Sat], start: "HH:MM", end: "HH:MM" } local.
// A window may end at "24:00". Overnight sessions are split at midnight.
const W = (days, start, end) => ({ days, start, end });
const MON_FRI = [1, 2, 3, 4, 5];
const SUN_THU = [0, 1, 2, 3, 4];

export const MARKETS = {
  // CME Globex metals/energy: Sun 17:00 CT open, daily halt 16:00-17:00 CT
  // Mon-Thu, Fri 16:00 CT close (Sat 00:00 Cairo, Mon 01:00 Cairo open).
  cme: {
    tz: "America/Chicago",
    windows: [
      W([0], "17:00", "24:00"),
      W([1, 2, 3, 4], "00:00", "16:00"),
      W([1, 2, 3, 4], "17:00", "24:00"),
      W([5], "00:00", "16:00"),
    ],
  },
  // Spot FX convention: Sun 17:00 ET -> Fri 17:00 ET, no daily halt.
  // Opens an hour before CME on Sunday evening (Mon 00:00 Cairo).
  fx: {
    tz: "America/New_York",
    windows: [W([0], "17:00", "24:00"), W([1, 2, 3, 4], "00:00", "24:00"), W([5], "00:00", "17:00")],
  },
  crypto: { tz: "UTC", windows: [W([0, 1, 2, 3, 4, 5, 6], "00:00", "24:00")] },
  // CBOT grains/softs approximation for fetch gating: overnight + day
  // session Mon-Fri CT; livestock day-only is covered by the day window.
  // The overnight leg runs Sun-Thu evenings into Mon-FRI mornings: the
  // morning window must include Friday, or the Thursday-evening session
  // is cut at midnight and Friday 00:00-07:45 CT reads as closed (the
  // scheduler then sleeps to the 08:30 day session). CME/FX above
  // already carry their Friday mornings.
  agri: {
    tz: "America/Chicago",
    windows: [
      W([0], "19:00", "24:00"),
      W(MON_FRI, "00:00", "07:45"),
      W(MON_FRI, "08:30", "13:20"),
      W([1, 2, 3, 4], "19:00", "24:00"),
    ],
  },
  nyse: { tz: "America/New_York", windows: [W(MON_FRI, "09:30", "16:00")] },
  toronto: { tz: "America/Toronto", windows: [W(MON_FRI, "09:30", "16:00")] },
  europe: { tz: "Europe/London", windows: [W(MON_FRI, "08:00", "16:30")] },
  zurich: { tz: "Europe/Zurich", windows: [W(MON_FRI, "09:00", "17:30")] },
  istanbul: { tz: "Europe/Istanbul", windows: [W(MON_FRI, "10:00", "18:00")] },
  tokyo: { tz: "Asia/Tokyo", windows: [W(MON_FRI, "09:00", "11:30"), W(MON_FRI, "12:30", "15:30")] },
  hongkong: { tz: "Asia/Hong_Kong", windows: [W(MON_FRI, "09:30", "12:00"), W(MON_FRI, "13:00", "16:00")] },
  shanghai: { tz: "Asia/Shanghai", windows: [W(MON_FRI, "09:30", "11:30"), W(MON_FRI, "13:00", "15:00")] },
  india: { tz: "Asia/Kolkata", windows: [W(MON_FRI, "09:15", "15:30")] },
  korea: { tz: "Asia/Seoul", windows: [W(MON_FRI, "09:00", "15:30")] },
  australia: { tz: "Australia/Sydney", windows: [W(MON_FRI, "10:00", "16:00")] },
  brazil: { tz: "America/Sao_Paulo", windows: [W(MON_FRI, "10:00", "17:00")] },
  // Gulf/Egypt trade Sun-Thu and rest Fri-Sat — the mirror of the West.
  tadawul: { tz: "Asia/Riyadh", windows: [W(SUN_THU, "10:00", "15:00")] },
  egx: { tz: "Africa/Cairo", windows: [W(SUN_THU, "10:00", "14:30")] },
};

// 107: market/exchange lookups by caller-supplied name must be
// own-property only. MARKETS["constructor"] (likewise "toString",
// "__proto__", "hasOwnProperty") inherits Object.prototype members —
// truthy, so the unknown-market fail-open never fired, and isOpen then
// read .windows off a function and threw TypeError; classFor likewise
// returned market=[Function: Object] for a stock slugged "constructor",
// which scheduleCadence would feed straight into isOpen. A prototype
// name is simply an unknown market: fail open, exactly like a typo.
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);

const fmtCache = new Map();
function localParts(tz, date) {
  let fmt = fmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    fmtCache.set(tz, fmt);
  }
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** Is `market` in session at `date` (default now)? Unknown market = open
 *  (fail towards freshness; a typo must not freeze a feed). */
export function isOpen(market, date = new Date()) {
  const m = own(MARKETS, market);
  if (!m) return true;
  const { day, minutes } = localParts(m.tz, date);
  return m.windows.some((w) => w.days.includes(day) && minutes >= toMin(w.start) && minutes < toMin(w.end));
}

/** Milliseconds until `market` next opens (0 if open now or unknown).
 *  Sessions start on a minute boundary, so the answer is a minute
 *  boundary up to 8 days out (covers the 49 h CME weekend + a holiday
 *  Monday). The scheduler caps its closed-market heartbeat at this
 *  value: a plain 6 h heartbeat phase can sleep hours past the
 *  reopening (e.g. a tick in the CME daily halt would otherwise wake
 *  6 h later, long after the 17:00 CT reopen; a Friday-evening Europe
 *  tick could miss most of Monday's session).
 *  Coarse-to-fine scan: probing every closed minute cost one
 *  Intl.formatToParts per minute (3,811 calls / ~18 ms synchronous for
 *  a NYSE weekend, ~250 ms across all markets at a weekend boot when
 *  every heartbeat recomputes it). Probing every 30 min first is exact
 *  while no open interval can hide between two probes — the shortest
 *  session window is 120 min, and even a 1 h spring-forward inside it
 *  leaves >= 60 min of open UTC time (guarded by
 *  tests/cadence-ms-until-open-scale.test.mjs) — then only the final
 *  30-min step is minute-scanned for the exact opening minute. */
export function msUntilOpen(market, from = new Date()) {
  if (!own(MARKETS, market) || isOpen(market, from)) return 0;
  const t0 = from.getTime();
  const first = Math.floor(t0 / MIN) * MIN + MIN;
  const limit = t0 + 8 * 24 * HOUR;
  const STEP = 30 * MIN;
  let prev = null; // last coarse probe, known closed
  for (let cand = first; cand <= limit; cand += STEP) {
    if (isOpen(market, new Date(cand))) {
      for (let t = Math.max(first, cand - STEP + MIN); t < cand; t += MIN) {
        if (isOpen(market, new Date(t))) return t - t0;
      }
      return cand - t0;
    }
    prev = cand;
  }
  // No coarse probe landed open: minute-scan the tail past the last
  // probe so the 8-day limit keeps its original inclusive meaning.
  for (let t = (prev ?? first - MIN) + MIN; t <= limit; t += MIN) {
    if (isOpen(market, new Date(t))) return t - t0;
  }
  return 8 * 24 * HOUR;
}

// ---------- class mapping for the 323 records ----------
const STOCK_EXCHANGE = {
  "saudi-aramco": "tadawul", "al-rajhi-bank": "tadawul", "cib-egypt": "egx",
  "garanti-bbva": "istanbul", asml: "europe", sap: "europe", toyota: "tokyo", "samsung-electronics": "korea",
  tencent: "hongkong", "reliance-industries": "india", nestle: "zurich",
  lvmh: "europe", petrobras: "brazil", vale: "nyse",
};
const INDEX_EXCHANGE = {
  sp500: "nyse", nasdaq: "nyse", "dow-jones": "nyse", "ftse-100": "europe",
  dax: "europe", "cac-40": "europe", "euro-stoxx-50": "europe",
  "nikkei-225": "tokyo", "hang-seng": "hongkong", shanghai: "shanghai",
  "nifty-50": "india", sensex: "india", egx30: "egx", tasi: "tadawul",
  "bist-100": "istanbul", bovespa: "brazil", "asx-200": "australia",
  tsx: "toronto", kospi: "korea",
};
const INDUSTRIAL_YAHOO = new Set(["copper", "aluminum", "steel-hrc", "lumber"]);
const PINK_SHEET = new Set(["banana", "beef", "chicken", "coconut-oil", "dap", "fish-meal", "orange", "palm-oil", "phosphate-rock", "plywood", "potash", "rapeseed-oil", "rubber", "sawnwood", "sunflower-oil", "tea", "urea"]);

/** Cadence class + market for a catalog entry ({slug, kind}). */
export function classFor(c) {
  const slug = c?.slug || "";
  if (slug === "gold") return { cls: "gold", market: "cme", critical: true };
  if (slug === "silver") return { cls: "silver", market: "cme", critical: true };
  if (slug === "platinum" || slug === "palladium") return { cls: "pgm", market: "cme" };
  if (slug === "bitcoin" || slug === "ethereum") return { cls: "crypto-major", market: "crypto", critical: true };
  if (c?.kind === "crypto") return { cls: "crypto-alt", market: "crypto" };
  if (PINK_SHEET.has(slug)) return { cls: "pinksheet", market: "cme" };
  if (slug === "coal") return { cls: "coal", market: "cme" };
  if (c?.kind === "energy") return { cls: "energy", market: "cme" };
  if (INDUSTRIAL_YAHOO.has(slug)) return { cls: "industrial-yahoo", market: "cme" };
  if (c?.kind === "industrial") return { cls: "industrial-scrape", market: "cme" };
  if (c?.kind === "agri") return { cls: "agri", market: "agri" };
  if (c?.kind === "stock") return { cls: "stock", market: own(STOCK_EXCHANGE, slug) || "nyse" };
  if (c?.kind === "index") return { cls: "index", market: own(INDEX_EXCHANGE, slug) || "nyse" };
  if (c?.kind === "forex") return { cls: "fx-pair", market: "fx" };
  return { cls: "other", market: "cme" };
}

// Variant B intervals (plan v3): fetch in-session / heartbeat closed /
// frontend poll. Gold fetch stays 210 s (upstream quota/licence R-0) and
// silver 3 min (source-abuse ceiling) — faster polling there is theatre.
export const CADENCE_B = {
  gold: { fetchMs: 210_000, closedMs: 6 * HOUR, pollMs: 20_000 },
  silver: { fetchMs: 3 * MIN, closedMs: 6 * HOUR, pollMs: 20_000 },
  pgm: { fetchMs: 3 * MIN, closedMs: 6 * HOUR, pollMs: 20_000 },
  "crypto-major": { fetchMs: 15_000, closedMs: 15_000, pollMs: 15_000 },
  "crypto-alt": { fetchMs: 3 * MIN, closedMs: 3 * MIN, pollMs: 20_000 },
  "industrial-yahoo": { fetchMs: 3 * MIN, closedMs: 6 * HOUR, pollMs: 30_000 },
  "industrial-scrape": { fetchMs: 6 * HOUR, closedMs: 24 * HOUR, pollMs: 15 * MIN },
  energy: { fetchMs: 3 * MIN, closedMs: 6 * HOUR, pollMs: 20_000 },
  coal: { fetchMs: 10 * MIN, closedMs: 6 * HOUR, pollMs: 5 * MIN },
  agri: { fetchMs: 6 * HOUR, closedMs: 12 * HOUR, pollMs: 15 * MIN }, // + ET snapshot times in server
  stock: { fetchMs: 5 * MIN, closedMs: 6 * HOUR, pollMs: 30_000 },
  index: { fetchMs: 3 * MIN, closedMs: 6 * HOUR, pollMs: 30_000 },
  "fx-pair": { fetchMs: 5 * MIN, closedMs: 6 * HOUR, pollMs: 2 * MIN },
  pinksheet: { fetchMs: 6 * 24 * HOUR, closedMs: 6 * 24 * HOUR, pollMs: 60 * MIN },
  "fx-table": { fetchMs: 8 * HOUR, closedMs: 8 * HOUR, pollMs: 60 * MIN }, // 3x/day, source is daily
  other: { fetchMs: 15 * MIN, closedMs: 6 * HOUR, pollMs: 60_000 },
};

// ---------- egress guardrail ----------
// The counter only sees bytes from the moment it first ran. When it was
// deployed mid-December 2026 it started near zero while Render had
// already metered 1.89 GB that month, so its projection could never
// alarm. A seed fixes that: a configurable baseline of already-metered
// usage for one named month, kept separate from counted bytes so
// re-applying it on restart (or correcting it via env) never
// double-counts. The seed expires with its month; January starts clean.
export const DEFAULT_EGRESS_SEED = {
  month: "2026-12",
  asOf: "2026-12-10T00:00:00Z",
  bytes: 1.908e9, // ~1.89 GB metered; split below sums to this
  byKind: { upstream: 1.06e9, http: 0.848e9 },
};

/** Seed from env, defaulting to the December 2026 actuals above.
 *  EGRESS_SEED=off disables; EGRESS_SEED_MONTH / _AS_OF /
 *  _UPSTREAM_BYTES / _HTTP_BYTES / _BYTES override individual fields. */
export function egressSeedFromEnv(env = {}) {
  if (String(env.EGRESS_SEED || "").toLowerCase() === "off") return null;
  const num = (v, d) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : d; };
  const upstream = num(env.EGRESS_SEED_UPSTREAM_BYTES, DEFAULT_EGRESS_SEED.byKind.upstream);
  const http = num(env.EGRESS_SEED_HTTP_BYTES, DEFAULT_EGRESS_SEED.byKind.http);
  const bytes = num(env.EGRESS_SEED_BYTES, upstream + http);
  const month = /^\d{4}-\d{2}$/.test(env.EGRESS_SEED_MONTH || "") ? env.EGRESS_SEED_MONTH : DEFAULT_EGRESS_SEED.month;
  const asOf = env.EGRESS_SEED_AS_OF && !Number.isNaN(Date.parse(env.EGRESS_SEED_AS_OF))
    ? new Date(env.EGRESS_SEED_AS_OF).toISOString() : DEFAULT_EGRESS_SEED.asOf;
  if (!bytes) return null;
  return { month, asOf, bytes, byKind: { upstream, http } };
}

export class EgressGuard {
  /** capBytes: Render allowance; alarmBytes: projected month-end that
   *  triggers auto-slow (plan: 4.5 GB of the 5 GB cap). seed: baseline
   *  already-metered usage for seed.month (see above). */
  constructor({ capBytes = 5e9, alarmBytes = 4.5e9, state = null, seed = null, now = new Date() } = {}) {
    this.capBytes = capBytes;
    this.alarmBytes = alarmBytes;
    this.month = state?.month || null; // "YYYY-MM" UTC
    // Counted bytes exclude the seed. Old state stored them as `bytes`.
    this.countedBytes = state?.countedBytes ?? state?.bytes ?? 0;
    this.countedByKind = state?.countedByKind || state?.byKind || {};
    this.countedByPlan = state?.countedByPlan || {}; // HTTP bytes per API plan (shared-snapshot accounting)
    this.countingStart = state?.countingStart || null; // ISO; when counting began
    this.seed = state?.seed || null;
    this.alarmed = false;
    // A configured seed replaces any stored one for its month (env is the
    // correction route); it is never added on top of itself.
    if (seed?.bytes > 0 && seed.month) {
      if (!this.month) this.month = seed.month;
      if (seed.month === this.month) {
        this.seed = seed;
        // Bytes counted before seeding accrued after the seed's asOf
        // (the guard deployed later that day), so the counting window
        // for rate projection starts at asOf, not month start.
        if (!this.countingStart) this.countingStart = seed.asOf;
      }
    }
    if (this.seed && this.seed.month !== this.month) this.seed = null;
    if (!this.countingStart && this.month) {
      // Fresh guard with no seed: counting starts now. Projection falls
      // back to month-elapsed linear until the window is meaningful.
      this.countingStart = now.toISOString();
    }
  }
  get bytes() { return this.countedBytes + (this.seed?.bytes || 0); }
  get byKind() {
    const out = { ...(this.seed?.byKind || {}) };
    for (const [k, v] of Object.entries(this.countedByKind)) out[k] = (out[k] || 0) + v;
    return out;
  }
  record(bytes, kind = "other", date = new Date(), plan = null) {
    if (!bytes || bytes < 0) return;
    const month = date.toISOString().slice(0, 7);
    if (month !== this.month) {
      const rolledOver = this.month !== null;
      this.month = month;
      this.countedBytes = 0;
      this.countedByKind = {};
      this.countedByPlan = {};
      this.seed = null; // seed belongs to its month only; new month is clean
      this.alarmed = false;
      // A live guard rolling over counted from month start; a fresh one
      // only counts from its first record.
      this.countingStart = rolledOver
        ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString()
        : date.toISOString();
    }
    this.countedBytes += bytes;
    this.countedByKind[kind] = (this.countedByKind[kind] || 0) + bytes;
    if (plan) this.countedByPlan[plan] = (this.countedByPlan[plan] || 0) + bytes;
  }
  /** Month-end projection aware of when counting started: seed + counted
   *  so far, plus the counted rate over the counting window applied to
   *  the rest of the month. Before the window reaches 6 hours the rate
   *  is noise, so fall back to linear over elapsed month (seed pace). */
  projected(date = new Date()) {
    const y = date.getUTCFullYear(), m = date.getUTCMonth();
    const start = Date.UTC(y, m, 1), end = Date.UTC(y, m + 1, 1);
    const elapsed = date.getTime() - start;
    if (elapsed < 6 * HOUR) return this.bytes;
    const windowStart = this.countingStart ? Date.parse(this.countingStart) : start;
    const window = date.getTime() - Math.max(windowStart, start);
    if (window >= 6 * HOUR && windowStart > start) {
      const rate = this.countedBytes / window;
      return Math.round(this.bytes + rate * (end - date.getTime()));
    }
    return Math.round(this.bytes * ((end - start) / elapsed));
  }
  /** 1 = normal, 2 = slow non-critical, 4 = severe (projected over cap). */
  slowFactor(date = new Date()) {
    const p = this.projected(date);
    if (p > this.capBytes) return 4;
    if (p > this.alarmBytes) return 2;
    return 1;
  }
  status(date = new Date()) {
    return {
      month: this.month, bytes: this.bytes, byKind: this.byKind, byPlan: { ...this.countedByPlan },
      countedBytes: this.countedBytes, seed: this.seed,
      countingStart: this.countingStart,
      projectedBytes: this.projected(date), capBytes: this.capBytes,
      alarmBytes: this.alarmBytes, slowFactor: this.slowFactor(date),
    };
  }
  serialize() {
    return {
      month: this.month, countedBytes: this.countedBytes,
      countedByKind: this.countedByKind, countedByPlan: this.countedByPlan, seed: this.seed,
      countingStart: this.countingStart,
      // Back-compat: old code read `bytes` as the counted total.
      bytes: this.countedBytes, byKind: this.countedByKind,
    };
  }
}

// ---------- scheduler ----------
/** Run fn now, then on a timeout chain: openMs while the market is in
 *  session, closedMs heartbeat while closed. Non-critical classes are
 *  multiplied by guard.slowFactor() so a bandwidth emergency slows the
 *  expendable first. Returns a stop function. */
export function scheduleCadence({ name, market, openMs, closedMs, critical = false, guard = null, fn, log = console }) {
  let stopped = false, timer = null, running = false;
  const tick = async () => {
    if (stopped) return;
    if (!running) {
      running = true;
      try { await fn(); } catch (e) { log.warn?.(`[cadence:${name}] ${e?.message || e}`); }
      running = false;
    }
    if (stopped) return;
    const open = isOpen(market);
    // Closed: heartbeat, but never sleep past the next open (+1 s so the
    // tick lands inside the session, not on its boundary).
    let delay = open ? openMs : Math.min(closedMs ?? openMs, msUntilOpen(market) + 1000);
    if (open && !critical && guard) {
      const f = guard.slowFactor();
      if (f > 1) {
        delay *= f;
        if (!guard.alarmed) {
          guard.alarmed = true;
          log.error?.(`[egress-guard] projected month-end ${(guard.projected() / 1e9).toFixed(2)} GB > alarm ${(guard.alarmBytes / 1e9).toFixed(1)} GB — slowing non-critical classes x${f}`);
        }
      }
    }
    timer = setTimeout(tick, delay);
    if (timer.unref) timer.unref();
  };
  tick();
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}
