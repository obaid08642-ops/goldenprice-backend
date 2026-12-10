// API plans. Prices are the proposal shown on the site; the real price is whatever you set in the payment provider (variant/product).
// freshnessSec is ONLY the Cache-Control max-age sent with /v1 responses
// (clients.js) — it is not a data-age promise and must never be marketed
// as one: gold is fetched about every 210s and most classes every
// 3-5 minutes, so a 15/30/60s maximum-age claim would be unkeepable.
// The developers page no longer shows a freshness column.
// Ladder set 2026-11-30 (owner's strategy, against the verified market — goldprice.dev $16-19/100k, MetalpriceAPI $32/100k, Metals.dev $9.99/10k, GoldAPI $99 unlimited): Free is deliberately tiny (150 requests/month) but covers EVERY asset, including long-tail commodities no rival API carries at any price, so anyone can evaluate the whole catalogue. Starter is the cheapest paid plan in the market for the popular kinds; the kinds rivals do not sell (industrial, agri, stocks, indices) start at Pro. Per-country local retail data is deliberately NOT sold in these plans yet — it becomes its own plan when the /v1/local endpoints exist (no placeholders).
export const PLANS = {
  free: { name: "Free", price: 0, daily: 10, perMin: 5, monthly: 150, freshnessSec: 300, approval: "manual" },
  starter: { name: "Starter", price: 7, daily: 500, perMin: 30, monthly: 15000, kinds: ["precious", "crypto", "energy", "forex"], freshnessSec: 60, approval: "payment" },
  pro: { name: "Pro", price: 19, daily: 5000, perMin: 120, monthly: 150000, freshnessSec: 30, approval: "payment" },
  business: { name: "Business", price: 49, daily: 50000, perMin: 600, monthly: 1500000, freshnessSec: 15, approval: "payment" },
  local: { name: "Local", price: 49, daily: 5000, perMin: 120, monthly: 150000, freshnessSec: 300, approval: "payment" },
};
export const KINDS = ["precious", "industrial", "energy", "agri", "crypto", "stock", "index", "forex"];
/** scopes: ["all"] | ["kind:crypto", ...] | ["sym:GOLD", ...]; returns null when valid or an error string */
export function validateScopes(plan, scopes, bySym, localCountries = []) {
  const p = PLANS[plan];
  if (!p || !Array.isArray(scopes) || !scopes.length || scopes.length > 60) return "choose what you need";
  let syms = 0;
  for (const s of scopes) {
    if (s === "all") { if (p.kinds) return "all assets needs the Pro or Business plan"; continue; }
    if (s.startsWith("cc:")) { const cc = s.slice(3).toUpperCase(); if (plan !== "local") return "country scopes need the Local plan"; if (!localCountries.includes(cc)) return `no local dataset for ${cc}`; continue; }
    if (s.startsWith("kind:")) { const k = s.slice(5); if (!KINDS.includes(k)) return `unknown category ${s}`; if (p.kinds && !p.kinds.includes(k)) return `the ${p.name} plan does not include the ${k} category`; continue; }
    if (s.startsWith("sym:")) { const c = bySym[s.slice(4)]; if (!c) return `unknown asset ${s}`; if (p.kinds && !p.kinds.includes(c.kind)) return `the ${p.name} plan does not include ${s.slice(4)}`; syms++; continue; }
    return `bad scope ${s}`;
  }
  if (plan === "starter" && syms > 25) return "Starter: up to 25 assets";
  return null;
}
export const inScope = (scopes, c) => scopes.includes("all") || scopes.includes(`kind:${c.kind}`) || scopes.includes(`sym:${c.sym}`);
