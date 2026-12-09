// Build-time data for the first paint (SEO). The browser refreshes everything live after load.
export const API = (import.meta.env.PUBLIC_API_URL as string) || "https://goldenprice-backend.onrender.com";
export interface Perf { d7: number | null; d30: number | null; d90: number | null; ytd: number | null; y1: number | null; y5: number | null }
export interface OverviewItem { price: number | null; changePct: number | null; spark: number[]; stale?: boolean; t?: number | null; src?: string | null; perf?: Perf | null; hi52?: number | null; lo52?: number | null; ath?: number | null; athDay?: string | null; atl?: number | null; atlDay?: string | null; since?: string | null; status?: string; delayStatus?: string; exchangeStatus?: string; updateIntervalSec?: number | null; provider?: string | null; validated?: number | null }
export interface Data { items: Record<string, OverviewItem>; rates: Record<string, number>; live: boolean; updated?: number }
// FALLBACK is a dated snapshot of the live tables (backend /api/rates, sourced
// from open.er-api.com, and /api/overview), kept only as a typed sample of
// last resort. getData() never serves it: when the backend is unreachable the
// build throws instead of baking sample numbers into the site as if they
// were live. The snapshot is guarded by scripts/check-fallback.mjs (wired
// into the build chain): it fails the build when this stamp is more than 45
// days old or when any rate below has drifted beyond its band of the live
// table — re-snapshot the values from the live tables and bump the stamp.
export const FALLBACK_AS_OF = "2026-12-09";
const FALLBACK: Data = {
  live: false,
  rates: { USD: 1, EUR: 0.9207, GBP: 0.7689, SAR: 3.75, AED: 3.6725, EGP: 53.98, TRY: 51.08, INR: 92.67, CNY: 6.685, JPY: 160.66, RUB: 83.54, BRL: 5.729, KWD: 0.3087, QAR: 3.64, BHD: 0.376, OMR: 0.3845, JOD: 0.709, IQD: 1516.6, MAD: 10.16, DZD: 138.62, TND: 3.076, CAD: 1.4251, AUD: 1.5211, UAH: 45.03, PKR: 276.56, IDR: 18370, MYR: 4.143, MXN: 19.88, ARS: 1619.1, NGN: 1364.3, ZAR: 17.43 },
  items: Object.fromEntries(
    Object.entries({ GOLD: 3788.2, SILVER: 46.1, PLATINUM: 1361.3, PALLADIUM: 937.5, COPPER: 12502, ALUMINUM: 2814, WTI: 82.27, BRENT: 88.2, NATGAS: 3.6, BTC: 50518, ETH: 1526.8 }).map(([k, v]) => [k, { price: v, changePct: null, spark: [] }]),
  ),
};
async function j(path: string) {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(API + path, { signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r.json();
    } catch {}
  }
  return null;
}
let cached: Promise<Data> | null = null;
export function getData(): Promise<Data> {
  return (cached ??= (async () => {
    const [o, r] = await Promise.all([j("/api/overview"), j("/api/rates")]);
    if (!o?.items || !r?.rates) { throw new Error("[web] backend unreachable at build — refusing to publish fallback sample prices as if they were live data"); }
    return { items: o.items, rates: r.rates, live: true, updated: o.updated || undefined };
  })());
}
