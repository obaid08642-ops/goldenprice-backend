// Build-time data for the first paint (SEO). The browser refreshes everything live after load.
import { CATALOG } from "../../../catalog.js"; // 106: catalog symbols are the only legitimate items keys (sanitizeItemKeys below); plain JS, so the sanitizers stay headless-importable, and the live bundle already carries the catalog via data/assets
export const API = (import.meta.env?.PUBLIC_API_URL as string) || "https://api.radarprice.org"; // ?. so the sanitizers below stay headless-importable in node tests (Astro always defines env)
export interface Perf { d7: number | null; d30: number | null; d90: number | null; ytd: number | null; y1: number | null; y5: number | null }
export interface OverviewItem { price: number | null; changePct: number | null; spark: number[]; stale?: boolean; t?: number | null; src?: string | null; perf?: Perf | null; hi52?: number | null; lo52?: number | null; ath?: number | null; athDay?: string | null; atl?: number | null; atlDay?: string | null; since?: string | null; status?: string; delayStatus?: string; exchangeStatus?: string; updateIntervalSec?: number | null; provider?: string | null; validated?: number | null; unit?: string | null }
export interface Data { items: Record<string, OverviewItem>; rates: Record<string, number>; live: boolean; updated?: number }
// FALLBACK is a dated snapshot of the live tables (backend /api/rates
// and /api/overview), kept only as a typed sample of
// last resort. getData() never serves it: when the backend is unreachable the
// build throws instead of baking sample numbers into the site as if they
// were live. The snapshot is guarded by scripts/check-fallback.mjs (wired
// into the build chain): it fails the build when this stamp is more than 45
// days old or when any rate below has drifted beyond its band of the live
// table — re-snapshot the values from the live tables and bump the stamp.
export const FALLBACK_AS_OF = "2026-12-18";
const FALLBACK: Data = {
  live: false,
  rates: { USD: 1, EUR: 0.9334, GBP: 0.7825, SAR: 3.75, AED: 3.6725, EGP: 54.16, TRY: 51.39, INR: 92.39, CNY: 6.713, JPY: 161.56, RUB: 83.32, BRL: 5.727, KWD: 0.3118, QAR: 3.64, BHD: 0.376, OMR: 0.3845, JOD: 0.709, IQD: 1513.9, MAD: 10.32, DZD: 139.87, TND: 3.120, CAD: 1.4437, AUD: 1.5535, UAH: 45.30, PKR: 276.51, IDR: 18456, MYR: 4.182, MXN: 19.91, ARS: 1617.7, NGN: 1386.3, ZAR: 17.68 },
  items: Object.fromEntries(
    Object.entries({ GOLD: 3788.2, SILVER: 46.1, PLATINUM: 1361.3, PALLADIUM: 937.5, COPPER: 12502, ALUMINUM: 2814, WTI: 82.27, BRENT: 88.2, NATGAS: 3.6, BTC: 50518, ETH: 1526.8 }).map(([k, v]) => [k, { price: v, changePct: null, spark: [] }]),
  ),
};
async function j(path: string) {
  // 2026-12-19 publish: the backend was hibernating and its wake-up
  // answered 503 for ~a minute; two immediate attempts both failed in
  // seconds and the whole world build died on "backend unreachable"
  // even though the backend came up moments later. Retry with backoff
  // spanning a cold wake (~2min worst case, build-time only) before
  // giving up — the refuse-fallback throw in getData() is unchanged.
  const delays = [0, 5000, 15000, 30000, 60000];
  for (const d of delays) {
    if (d) await new Promise((res) => setTimeout(res, d));
    try {
      const r = await fetch(API + path, { signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r.json();
    } catch {}
  }
  return null;
}
// 0355: rate KEYS were the one unvalidated backend field. Values are
// guarded at every consumer, but a key flows raw into built HTML
// (renderRates interpolates it into set:html markup, and currencyName
// falls back to the raw code for a malformed one), into the currencies
// page's JSON-in-<script> block (a "</script>..." key breaks out of
// it) and into JSON-LD names — one malformed/compromised rates payload
// would bake script into every page at build. Only ISO-shaped codes
// with a finite positive value survive; junk keys also no longer
// inflate the >=20 plausibility floor below.
// 109: the rates key COUNT was the remaining unbounded dimension
// (0355 bounded the shape): /^[A-Z]{3}$/ admits 17,576 codes, and a
// malformed/compromised payload shipping all of them kept every one —
// iterated by renderRates/currencyName and the currencies page on
// every built page and every live poll, for currencies no page
// displays. The real table is ~166 codes; 512 is 3x headroom for new
// ISO codes and never binds a legitimate table. USD is always kept
// (every conversion divides through it and getData gates on it);
// beyond that, payload order decides, deterministically.
export const RATES_KEYS_MAX = 512;
export function sanitizeRates(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const valid = Object.entries(raw as Record<string, unknown>).filter(
    ([code, v]) => /^[A-Z]{3}$/.test(code) && typeof v === "number" && Number.isFinite(v) && v > 0,
  ) as [string, number][];
  if (valid.length <= RATES_KEYS_MAX) return Object.fromEntries(valid);
  const usd = valid.find(([code]) => code === "USD");
  const rest = valid.filter(([code]) => code !== "USD").slice(0, RATES_KEYS_MAX - (usd ? 1 : 0));
  return Object.fromEntries(usd ? [usd, ...rest] : rest);
}
// 106: the item KEY COUNT was the remaining unbounded dimension.
// Values were sanitized field by field (0400/0505/0515/0525/0720,
// spark length 0930), but every sanitizer iterated however many keys
// a malformed/compromised overview payload shipped — and the live
// poll's delta merge ({...data.items, ...delta}) only ever adds keys,
// so junk accumulated for the whole session and every 15-20 s poll
// re-ran all five sanitizers plus the changed-check over the growing
// table (measured pre-fix: 100,159 keys survived sanitizing, ~2 s of
// sanitizer time; 20 junky delta polls grew 157 -> 100,157 keys).
// The backend contract is exactly the catalog symbols (the overview
// is built from CATALOG) and every consumer looks items up by a
// catalog symbol only, so a non-catalog key can never be displayed:
// it is pure growth/contamination ("__proto__"/"constructor"/script-
// shaped keys included). Drop every non-catalog key; the bound is
// the catalog size itself and grows only when the catalog does. A
// deploy-skewed backend shipping a newer symbol loses nothing
// visible (this build has no page/row for it), and a missing symbol
// stays the existing no-price case. Each item sanitizer below
// applies this first, so both callers (getData at build, the live
// poll) are bounded with no new call sites; the first sanitizer pays
// the one O(junk) scan, the rest iterate at most the catalog.
const ITEM_SYMS = new Set((CATALOG as { sym: string }[]).map((c) => c.sym));
export const ITEM_KEYS_MAX = ITEM_SYMS.size;
// 110: the unknown item FIELDS were the remaining unbounded dimension.
// 106 bounded how many items survive and 109 bounded the known string
// fields, but each surviving item kept every other field the payload
// shipped — a malformed/compromised overview carrying a megabyte junk
// field (or a nested object) per catalog item was retained whole by
// the live poll's delta merge ({...data.items, ...delta}) for the
// session, and perf kept arbitrary extra keys the same way. The
// backend contract is the OverviewItem shape above plus `unit`
// (oz/usd/points/rate/<currency>, shipped on every live item); no
// consumer reads anything else, so an unknown field can never be
// displayed — it is pure growth/contamination, exactly like a
// non-catalog key in 106. Drop every field outside the contract, and
// every perf key outside the six period changes; a deploy-skewed
// backend shipping a newer field loses nothing visible (this build
// has no reader for it).
const ITEM_FIELDS = new Set(["price", "changePct", "spark", "stale", "t", "src", "perf", "hi52", "lo52", "ath", "athDay", "atl", "atlDay", "since", "status", "delayStatus", "exchangeStatus", "updateIntervalSec", "provider", "validated", "unit"]);
const PERF_FIELDS = new Set(["d7", "d30", "d90", "ytd", "y1", "y5"]);
export function sanitizeItemFields<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    for (const k of Object.keys(rec)) if (!ITEM_FIELDS.has(k)) delete rec[k];
    const perf = rec.perf;
    if (perf && typeof perf === "object" && !Array.isArray(perf)) {
      const pr = perf as Record<string, unknown>;
      for (const k of Object.keys(pr)) if (!PERF_FIELDS.has(k)) delete pr[k];
    }
  }
  return items;
}
export function sanitizeItemKeys<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  const rec = items as Record<string, unknown>;
  for (const k of Object.keys(rec)) if (!ITEM_SYMS.has(k)) delete rec[k];
  sanitizeItemFields(items); // 110: unknown fields dropped at the same gate
  sanitizeItemStrings(items); // 109: string fields bounded at the same gate
  return items;
}
// 109: the item STRING fields were the remaining unbounded dimension
// (106 bounded the key count, 0400 the date strings). src/status/
// delayStatus/exchangeStatus/provider flowed raw from the payload and
// were retained for the whole session by the live poll's delta merge:
// a malformed/compromised overview shipping megabyte strings (or
// objects) per item kept them all, re-scanned by isDelayedItem's
// String()/startsWith()/regex tests on every paint. The backend
// contract is closed sets (data-quality.js publicSrc/classifyStatus/
// delayStatus/exchangeStatus, openapi-spec PriceItem): src is one of
// six neutral classes, status/delayStatus/exchangeStatus are the
// taxonomy enums, provider is exactly "Radar Price" or null. Anything
// else is contamination. Fail-closed where honesty is at stake: a
// present-but-unknown status becomes "unavailable" (delayed chip),
// never null — null would let isDelayedItem derive "fresh" from src
// and flip the chip to LIVE, the verdict 0620 forbids earning by
// accident. Absent fields stay absent (older backend snapshots).
// stale/updateIntervalSec ride along: stale is boolean-or-absent,
// updateIntervalSec is 60..30d seconds or null (data-quality.js).
const ITEM_SRC = new Set(["radarprice", "manual", "history", "monthly", "rates-cross", "estimate"]);
const ITEM_STATUS = new Set(["real-time", "near-real-time", "delayed", "periodic", "indicative", "derived", "estimated", "unavailable"]);
const ITEM_DELAY = new Set(["none", "delayed", "periodic", "not-applicable"]);
const ITEM_EXCHANGE = new Set(["always-open", "closed-weekend", "not-applicable", "unknown"]);
export function sanitizeItemStrings<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    if (rec.src != null && !ITEM_SRC.has(rec.src as string)) rec.src = null;
    if (rec.status != null && rec.status !== "" && !ITEM_STATUS.has(rec.status as string)) rec.status = "unavailable";
    if (rec.delayStatus != null && !ITEM_DELAY.has(rec.delayStatus as string)) rec.delayStatus = "not-applicable";
    if (rec.exchangeStatus != null && !ITEM_EXCHANGE.has(rec.exchangeStatus as string)) rec.exchangeStatus = "unknown";
    if (rec.provider != null && rec.provider !== "Radar Price") rec.provider = null;
    if (rec.unit != null && !(typeof rec.unit === "string" && /^[a-z]{1,8}$/.test(rec.unit))) rec.unit = null; // 110: unit is kept (contract field) but bounded like the other strings
    if (rec.stale != null && typeof rec.stale !== "boolean") rec.stale = true; // fail closed: junk stale reads delayed, never fresh
    const u = rec.updateIntervalSec;
    if (u != null && (typeof u !== "number" || !Number.isFinite(u) || u <= 0 || u > 30 * 86400)) rec.updateIntervalSec = null;
  }
  return items;
}
// 0400: the overview item DATE strings were the next unvalidated
// backend fields. athDay/atlDay/since flow raw into renderStats'
// HTML string (set:html at build, innerHTML on every live poll) and
// `since` into the Dataset JSON-LD temporalCoverage inside a
// <script type="application/ld+json"> block — a "</script>..." value
// breaks out of it, exactly like the 0355 rate keys. Only date-shaped
// values survive (YYYY, YYYY-MM or YYYY-MM-DD, the shapes
// temporalCoverage already assumes); anything else becomes null and
// every consumer already treats null as "no date to show".
// 0615: the shape alone still admitted a literally impossible day
// ("2026-02-31", "2026-04-31", a non-leap "2023-02-29"): no consumer
// parses these strings, they print them as-is (renderStats, the
// forecast ATH row, AssetPage prose) and `since` lands verbatim in
// temporalCoverage, so the site stated a date that never existed.
// A full YYYY-MM-DD must now also be calendar-valid (days in month,
// leap years by 4/100/400, checked on the components); the partial
// YYYY and YYYY-MM shapes stay valid as before.
const DAY_SHAPE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
function validDay(v: string): boolean {
  if (!DAY_SHAPE.test(v)) return false;
  if (v.length < 10) return true;
  const y = +v.slice(0, 4), m = +v.slice(5, 7), d = +v.slice(8, 10);
  const dim = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d <= dim;
}
export function sanitizeItemDates<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  sanitizeItemKeys(items); // 106: bound the key count to the catalog before iterating values
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    for (const k of ["athDay", "atlDay", "since"]) {
      const v = rec[k];
      if (v != null && (typeof v !== "string" || !validDay(v))) rec[k] = null;
    }
  }
  return items;
}
// 0720: the epoch-ms STAMPS were the next unvalidated backend fields.
// `updated` (payload assembly) and each item's `t`/`validated` were
// guarded finite-only (0530), so a seconds-unit value (~1.8e9) passed
// as January 1970, a negative as 1914 and a far-future/max-Date value
// as year 9999 / "+275760-09" — baked into sitemap <lastmod> (the
// slice(0,10) of an expanded-year ISO string is not a valid date),
// AssetPage/news/crypto/currencies JSON-LD dateModified and
// temporalCoverage, the truthiness "Updated" label, and live.ts's
// delta `since=` query (a future stamp asks for changes after a date
// that has not happened). A stamp on a price this catalog currently
// quotes cannot predate 2000 (monthly/manual series are still dated
// in this century; the floor is what separates an ms stamp from a
// seconds-unit one), and cannot be more than the 2-day future
// tolerance check-retail/check-datasets already allow for clock skew.
// Anything else is "no stamp": updated -> undefined (label/date
// omitted, next poll resyncs instead of delta-ing from junk), item
// t/validated -> null (every consumer already falls back: sitemap to
// the payload day, AssetPage to the payload date, live stamp chip to
// the payload stamp).
const STAMP_FLOOR_MS = Date.UTC(2000, 0, 1);
export function plausibleStamp(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= STAMP_FLOOR_MS && v <= Date.now() + 2 * 86_400_000
    ? v
    : undefined;
}
export function sanitizeItemStamps<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  sanitizeItemKeys(items); // 106: bound the key count to the catalog before iterating values
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    for (const k of ["t", "validated"]) {
      if (rec[k] != null && plausibleStamp(rec[k]) === undefined) rec[k] = null;
    }
  }
  return items;
}
// 0505: item PRICES were the next unvalidated backend field. getData
// gated GOLD finite-positive and sanitizeRates guarded the FX table,
// but every other item's price baked raw into the build: a zero,
// negative, NaN/Infinity or string price rendered as-is (crypto rows /
// usdValues, home tiles, movers) because consumers only test
// `price != null`. Every catalog kind is a positive quote (precious /
// industrial / energy / agri / crypto / stock prices, index points,
// forex rates — no yields, spreads or electricity; catalog floors are
// all > 0, WTI included), so anything not a finite positive number
// becomes null, the existing "no price to show" value. (The daily
// change percentage is sign-legitimate; it gets its own finite-only
// rule in 0525, not this positive one.)
export function sanitizeItemPrices<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  sanitizeItemKeys(items); // 106: bound the key count to the catalog before iterating values
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    const v = rec.price;
    if (v != null && (typeof v !== "number" || !Number.isFinite(v) || v <= 0)) rec.price = null;
  }
  return items;
}
// 0515: the item STATS were the next unvalidated backend fields.
// hi52/lo52/ath/atl are extremes of the same positive quotes 0505
// guards, but baked raw: fmt() only hides non-finite/string values,
// so a zero/negative extreme rendered as-is (renderStats range/ext
// rows, forecast/news hi/lo/ath rows) and skewed the range-position
// and from-high calculations (AssetPage pos/fromHigh, forecast and
// news rangePos) behind mere `!= null` / `hi > lo` tests. They get
// the same finite-positive-or-null rule as prices. perf.* are period
// change percentages: sign AND zero are legitimate there, so only
// finiteness is required — a NaN/Infinity/string perf value passed
// the `v != null` row filter (a "—" row with a down class), made
// Math.abs(perf.d7) pass the >=5 volatility sentence with a "—%"
// figure, and fed Math.sign trend prose. A non-object perf becomes
// null; every consumer already treats null as "no stats to show".
export function sanitizeItemStats<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  sanitizeItemKeys(items); // 106: bound the key count to the catalog before iterating values
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    for (const k of ["hi52", "lo52", "ath", "atl"]) {
      const v = rec[k];
      if (v != null && (typeof v !== "number" || !Number.isFinite(v) || v <= 0)) rec[k] = null;
    }
    const perf = rec.perf;
    if (perf != null && typeof perf !== "object") rec.perf = null;
    else if (perf && typeof perf === "object") {
      const pr = perf as Record<string, unknown>;
      for (const k of ["d7", "d30", "d90", "ytd", "y1", "y5"]) {
        const v = pr[k];
        if (v != null && (typeof v !== "number" || !Number.isFinite(v))) pr[k] = null;
      }
    }
  }
  return items;
}
// 0525: the daily change and the sparkline were the next unvalidated
// backend fields. changePct is a period change percentage like perf
// (0515): sign AND zero are legitimate, so only finiteness is
// required — but a NaN/Infinity/string value passed every consumer's
// `changePct != null` test: it entered the movers sort in render.ts
// and news.astro (Infinity sorts as the biggest mover, a NaN
// comparator scrambles the order, and the news brief then names it
// the biggest move at "—%"), inflated the priced denominator of the
// news/crypto breadth counts while counting as neither up nor down,
// and rendered a "—" chip/row with a down (NaN/string) or up
// (Infinity) class and arrow, because pct() hides non-finite values
// but cls()/arrow() only test `>= 0`. Non-finite/non-number becomes
// null, the existing "no change to show" value. spark is the 7-day
// price series of the same positive quotes 0505 guards, but baked
// raw into render.ts spark(): a non-array value throws there
// (vals.map / spread of a non-iterable) and fails the build, and a
// NaN/Infinity/string/null/zero/negative point poisons Math.min/max
// into NaN/Infinity SVG coordinates or a false zero point. Only
// finite positive points survive, in order; anything else (or a
// non-array spark) becomes [], the existing "no sparkline" value
// (FALLBACK ships [], spark() renders "" below two points).
// 0930: the series LENGTH was the remaining unbounded field. The
// backend contract is closes.slice(-8) (server.js), but 0525 only
// filtered values: a malformed/compromised payload shipping 200,000
// finite positive points per item kept them all, and render.ts
// spark() spread them into Math.min(...vals) — RangeError (maximum
// call stack) at that size, failing the build / crashing the live
// paint; below the crash size every point still became ~12 chars of
// SVG path in every markets table on every built page. Keep only the
// last 64 valid points (the sparkline is 92px wide; more points are
// not distinguishable), collecting from the end so junk in the tail
// does not eat the budget and the scan stops once the cap is filled.
const SPARK_MAX = 64;
export function sanitizeItemChangeSpark<T extends Record<string, unknown>>(items: T): T {
  if (!items || typeof items !== "object") return items;
  sanitizeItemKeys(items); // 106: bound the key count to the catalog before iterating values
  for (const it of Object.values(items)) {
    if (!it || typeof it !== "object") continue;
    const rec = it as Record<string, unknown>;
    const c = rec.changePct;
    if (c != null && (typeof c !== "number" || !Number.isFinite(c))) rec.changePct = null;
    const s = rec.spark;
    if (!Array.isArray(s)) { rec.spark = []; continue; }
    const kept: number[] = [];
    for (let i = s.length - 1; i >= 0 && kept.length < SPARK_MAX; i--) {
      const v = s[i];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) kept.push(v);
    }
    rec.spark = kept.reverse();
  }
  return items;
}
let cached: Promise<Data> | null = null;
export function getData(): Promise<Data> {
  return (cached ??= (async () => {
    const [o, r] = await Promise.all([j("/api/overview"), j("/api/rates")]);
    if (!o?.items || !r?.rates) { throw new Error("[web] backend unreachable at build — refusing to publish fallback sample prices as if they were live data"); }
    // A reachable-but-degraded backend answering 200 with empty tables
    // ({items:{}} / {rates:{}} are truthy) used to pass the check above
    // and bake a priceless site. Same philosophy: refuse to publish.
    // GOLD is the core asset every page family prices from; the rate
    // floor mirrors check-fallback's truncation guard (>=20).
    const gold = o.items.GOLD?.price;
    const rates = sanitizeRates(r.rates); // 0355: count/serve only validated codes
    const rateCount = Object.keys(rates).length;
    if (typeof gold !== "number" || !Number.isFinite(gold) || gold <= 0 || rateCount < 20 || !(rates.USD > 0)) {
      throw new Error(`[web] backend tables implausible at build (GOLD=${gold}, rates=${rateCount}) — refusing to publish a priceless build`);
    }
    sanitizeItemPrices(o.items); // 106: keys bounded to the catalog (every item sanitizer); 0505: finite-positive prices only, else null (no-price)
    sanitizeItemStats(o.items); // 0515: finite-positive extremes, finite perf, else null (no-stats)
    sanitizeItemChangeSpark(o.items); // 0525: finite changePct else null; spark finite-positive points else []
    sanitizeItemStamps(o.items); // 0720: plausible epoch-ms t/validated only, else null (no stamp)
    return { items: sanitizeItemDates(o.items), rates, live: true, updated: plausibleStamp(o.updated) }; // 0400: date strings validated before HTML/JSON-LD; 0720: assembly stamp plausible or omitted
  })());
}
