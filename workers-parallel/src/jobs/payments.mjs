// Parallel slice 5: payments stay REFUSED. No real money, no grant, no
// state change: billing routes answer 501 exactly like the read layer, and
// webhook simulation only verifies shape+HMAC and reports what WOULD happen.
export const BILLING_PATHS = [/^\/api\/billing(?:\/|$)/, /^\/api\/checkout(?:\/|$)/, /^\/api\/payments?(?:\/|$)/, /^\/v1\/(?:checkout|billing|payments?)(?:\/|$)/];
export function isBillingPath(pathname) { return BILLING_PATHS.some(re => re.test(pathname)); }
export function billingRefusal() {
  return new Response(JSON.stringify({ error: "payments not served by parallel layer" }),
    { status: 501, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const eq = (a, b) => a.length === b.length && [...a].reduce((acc, c, i) => acc | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
export async function simulateWebhook({ provider, body, signature, secret, seen = new Set() }) {
  if (!["paypal", "nowpayments"].includes(provider)) return { ok: false, reason: "unknown-provider" };
  if (!secret) return { ok: false, reason: "config-missing" };
  if (typeof body !== "string" || body.length > 65536) return { ok: false, reason: "body-cap" };
  if (!eq(await hmacHex(secret, body), String(signature || "").toLowerCase())) return { ok: false, reason: "bad-signature" };
  let ev; try { ev = JSON.parse(body); } catch { return { ok: false, reason: "bad-json" }; }
  const id = String(ev.id || ev.payment_id || "");
  const amount = Number(ev.amount ?? ev.price_amount);
  if (!id || !Number.isFinite(amount) || amount <= 0) return { ok: false, reason: "bad-event" };
  if (seen.has(id)) return { ok: true, duplicate: true, wouldGrant: false };
  seen.add(id);
  return { ok: true, duplicate: false, wouldGrant: false, simulated: true, provider, id, amount };
}
