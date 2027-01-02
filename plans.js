// API plans — credit ladder approved by the owner 2026-12-10 (plan §2).
// Prices are the proposal shown on the site; the real price is whatever you
// set in the payment provider (variant/product). Paid prices are UNCHANGED
// from the previous ladder ($7/$19/$49/$49), so checkout/webhook amounts and
// existing subscriptions need no migration.
//
// Limits are CREDITS, not raw requests: a single-price call costs 1 credit,
// rates 2, chart/history 10, the full overview 25 (CREDIT_COSTS below).
// `daily` is a BURST cap (free: 1,050/day burst against a 10,500/month cap,
// i.e. ~350/day sustained); `monthly` is the binding sustained cap.
// `bandwidthMB` is a fair-use cap on response bytes actually sent (after
// gzip) per calendar month; over it the API answers 429 until the month
// resets — never a surprise bill.
// freshnessSec is ONLY the Cache-Control max-age sent with /v1 responses
// (clients.js) — it is not a data-age promise and must never be marketed
// as one: gold is fetched about every 210s and most classes every
// 3-5 minutes, so a 15/30/60s maximum-age claim would be unkeepable.
// The developers page shows no freshness column.
//
// No plan promises commercial-use or redistribution rights: upstream
// licensing (R-0) is not cleared in writing for every source feeding /v1,
// so plan copy must not claim such rights until it is.
export const PLANS = {
  free: { name: "Free", price: 0, daily: 1050, perMin: 110, monthly: 10500, bandwidthMB: 100, freshnessSec: 300, approval: "instant-email-verified" },
  starter: { name: "Starter", price: 7, daily: 3500, perMin: 150, monthly: 63000, bandwidthMB: 500, kinds: ["precious", "crypto", "energy", "forex"], freshnessSec: 60, approval: "payment" },
  pro: { name: "Pro", price: 19, daily: 10500, perMin: 300, monthly: 210000, bandwidthMB: 2048, freshnessSec: 30, approval: "payment" },
  business: { name: "Business", price: 49, daily: 105000, perMin: 1000, monthly: 2100000, bandwidthMB: 20480, freshnessSec: 15, approval: "payment" },
  local: { name: "Local", price: 49, daily: 10500, perMin: 300, monthly: 210000, bandwidthMB: 2048, freshnessSec: 300, approval: "payment" },
};
// Previous ladder (live on main until this change): raw-request counting,
// no bandwidth cap. Kept ONLY for grandfathering — see effectiveLimits().
export const LEGACY_PLANS = {
  free: { daily: 10, perMin: 5, monthly: 150 },
  starter: { daily: 500, perMin: 30, monthly: 15000 },
  pro: { daily: 5000, perMin: 120, monthly: 150000 },
  business: { daily: 50000, perMin: 600, monthly: 1500000 },
  local: { daily: 5000, perMin: 120, monthly: 150000 },
};
// Paid keys approved before this instant keep legacy counting (1 per
// request, max of old/new caps, no bandwidth cap) until their first
// renewal after it — activate() stamps approved_at on every payment, so
// grandfathering ends by itself at renewal. Nobody is downgraded: an
// overview-heavy legacy Pro key could make 5,000 overview calls/day,
// which the new 25-credit weighting would cut to 420. If this ships
// materially after 2026-12-11, move the date to the ship date (or set
// PLAN_CREDIT_EFFECTIVE_AT in the environment) so anyone who paid under
// the old ladder is covered.
export const PLAN_CREDIT_EFFECTIVE_AT = "2026-12-11T00:00:00Z";
// Own-property plan lookup: PLANS["constructor"] / LEGACY_PLANS["toString"]
// resolve through Object.prototype, so a prototype-colliding plan name used
// to yield a function instead of a plan — effectiveLimits then returned no
// limits at all (every cap comparison against undefined passes, i.e.
// unlimited) and validateScopes accepted it. Only own keys are plans.
const ownPlan = (table, plan) =>
  typeof plan === "string" && Object.hasOwn(table, plan) ? table[plan] : undefined;
/** Own-property PLANS lookup for callers: planOf("constructor") and
 *  planOf("toString") are undefined, never Object.prototype members.
 *  Direct PLANS[plan] indexing at trust boundaries (admin approve,
 *  checkout, payment webhooks, gateway key sync) accepted those names
 *  as real plans. */
export const planOf = (plan) => ownPlan(PLANS, plan);

// Only a real instant counts: a truthy poison value from a damaged row
// (true, [], {}) used to parse as 1970-01-01 and grandfather the key into
// legacy counting forever. Strings, finite epoch-ms numbers and Dates
// are the shapes approved_at actually takes; 0 means unset, not 1970.
const instantMs = (v) =>
  typeof v === "string" || (typeof v === "number" && v > 0) || v instanceof Date
    ? new Date(v).getTime()
    : NaN;
export function isGrandfathered(plan, approvedAt, effectiveAt = PLAN_CREDIT_EFFECTIVE_AT) {
  if (!plan || plan === "free" || !ownPlan(LEGACY_PLANS, plan) || !approvedAt) return false;
  const t = instantMs(approvedAt), e = instantMs(effectiveAt);
  return Number.isFinite(t) && Number.isFinite(e) && t < e;
}
/** Limits that actually apply to a key: new ladder, or grandfathered max. */
export function effectiveLimits(plan, approvedAt, effectiveAt) {
  const p = ownPlan(PLANS, plan) || PLANS.free;
  // Copy kinds too: the shallow spread shared PLANS.starter.kinds, so a
  // caller mutating its limits rewrote the ladder for every later key.
  const base = p.kinds ? { ...p, kinds: [...p.kinds] } : { ...p };
  if (!isGrandfathered(plan, approvedAt, effectiveAt)) return { ...base, grandfathered: false };
  const l = ownPlan(LEGACY_PLANS, plan);
  return { ...base, daily: Math.max(p.daily, l.daily), perMin: Math.max(p.perMin, l.perMin),
    monthly: Math.max(p.monthly, l.monthly), bandwidthMB: null, grandfathered: true };
}
// Credit cost per call. REST by path, MCP by tool name.
export const CREDIT_COSTS = { single: 1, rates: 2, symbols: 5, chart: 10, local: 10, overview: 25 };
export function creditCostFor(pathname, body) {
  // Price the route Express serves, not the spelling the caller sent: the
  // app sets neither "case sensitive routing" nor "strict routing", so
  // /V1/OVERVIEW and /v1/overview/ reach the overview handler. Matching
  // the path literally charged those spellings the 1-credit single price
  // for a 25-credit overview (likewise rates/symbols/local/MCP). Lowercase
  // and strip trailing slashes before matching; the symbol/country tail
  // is only prefix-matched, so its case never mattered.
  const p = String(pathname || "").toLowerCase().replace(/\/+$/, "") || "/";
  if (p === "/mcp") {
    const name = body?.method === "tools/call" ? body?.params?.name : null;
    if (name === "get_prices") return CREDIT_COSTS.overview;
    if (name === "get_history") return CREDIT_COSTS.chart;
    if (name === "get_rates" || name === "convert_currency") return CREDIT_COSTS.rates;
    if (name === "list_symbols") return CREDIT_COSTS.symbols;
    if (name === "compare_assets") {
      // Charge the work the handler does: it String(s).toUpperCase()s and
      // dedupes before comparing, so 10,000 copies of GOLD are one row —
      // raw length billed 10,000 credits for it.
      const syms = body?.params?.arguments?.symbols;
      return Array.isArray(syms) ? Math.max(1, new Set(syms.map((s) => String(s).toUpperCase())).size) : 1;
    }
    return CREDIT_COSTS.single; // get_price, search, convert, source, freshness, initialize/ping/tools/list
  }
  if (p === "/v1/overview") return CREDIT_COSTS.overview;
  if (p.startsWith("/v1/chart/")) return CREDIT_COSTS.chart;
  if (p === "/v1/rates" || p === "/v1/currencies") return CREDIT_COSTS.rates;
  if (p === "/v1/symbols") return CREDIT_COSTS.symbols;
  if (/^\/v1\/local\/[^/]+/.test(p)) return CREDIT_COSTS.local;
  if (p === "/v1/local") return CREDIT_COSTS.rates;
  return CREDIT_COSTS.single; // /v1/price/:sym, /v1/usage, anything else key-gated
}
/** Canonical stored scope form. validateScopes upper-cases cc: for its
 *  dataset check, so "cc:eg" validated — then was stored verbatim while
 *  every later check (origin local routes, gateway) looks for "cc:EG",
 *  leaving a paid Local key whose country scope could never match.
 *  Ingestion (clients.js) and key sync normalise through here:
 *  cc:/sym: values upper-case, kind: lower-case, "ALL" -> "all". */
export function normalizeScopes(scopes) {
  if (!Array.isArray(scopes)) return [];
  const out = [];
  for (const raw of scopes) {
    if (typeof raw !== "string") continue;
    const s = raw.trim();
    if (!s) continue;
    const lower = s.toLowerCase();
    if (lower === "all") out.push("all");
    else if (lower.startsWith("cc:")) out.push("cc:" + s.slice(3).trim().toUpperCase());
    else if (lower.startsWith("sym:")) out.push("sym:" + s.slice(4).trim().toUpperCase());
    else if (lower.startsWith("kind:")) out.push("kind:" + s.slice(5).trim().toLowerCase());
    else out.push(s);
  }
  return out;
}
export const KINDS = ["precious", "industrial", "energy", "agri", "crypto", "stock", "index", "forex"];
/** scopes: ["all"] | ["kind:crypto", ...] | ["sym:GOLD", ...]; returns null when valid or an error string */
export function validateScopes(plan, scopes, bySym, localCountries = []) {
  const p = ownPlan(PLANS, plan);
  if (!p || !Array.isArray(scopes) || !scopes.length || scopes.length > 60) return "choose what you need";
  // A non-array localCountries used to throw (.includes on a number) or
  // substring-match ("XEGX" contains EG); only a real list covers a cc.
  const local = Array.isArray(localCountries) ? localCountries : [];
  const symSet = new Set();
  for (const s of scopes) {
    // Scopes arrive as caller JSON: a non-string entry used to throw
    // TypeError (500) instead of returning the validation error.
    if (typeof s !== "string") return `bad scope ${String(s)}`;
    if (s === "all") { if (p.kinds) return "all assets needs the Pro or Business plan"; continue; }
    if (s.startsWith("cc:")) { const cc = s.slice(3).toUpperCase(); if (plan !== "local") return "country scopes need the Local plan"; if (!local.includes(cc)) return `no local dataset for ${cc}`; continue; }
    if (s.startsWith("kind:")) { const k = s.slice(5); if (!KINDS.includes(k)) return `unknown category ${s}`; if (p.kinds && !p.kinds.includes(k)) return `the ${p.name} plan does not include the ${k} category`; continue; }
    if (s.startsWith("sym:")) { const c = bySym && Object.hasOwn(bySym, s.slice(4)) ? bySym[s.slice(4)] : undefined; if (!c) return `unknown asset ${s}`; if (p.kinds && !p.kinds.includes(c.kind)) return `the ${p.name} plan does not include ${s.slice(4)}`; symSet.add(s.slice(4)); continue; }
    return `bad scope ${s}`;
  }
  // Duplicate sym scopes are one asset, not 26: count unique symbols.
  if (plan === "starter" && symSet.size > 25) return "Starter: up to 25 assets";
  return null;
}
// A missing catalog item is out of scope, never a TypeError (500): the
// gateway mirror already guards this, plans.js did not.
export const inScope = (scopes, c) =>
  Array.isArray(scopes) &&
  (scopes.includes("all") || (!!c && (scopes.includes(`kind:${c.kind}`) || scopes.includes(`sym:${c.sym}`))));
