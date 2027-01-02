// Instant free API keys (Phase 7 slice A): automatic self-serve issuance
// after email verification, with abuse guards and a Cloudflare budget cap.
// Manual issuance by the owner remains available in the admin dashboard.
import crypto from "node:crypto";

export const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com","guerrillamail.com","10minutemail.com","tempmail.com","temp-mail.org",
  "throwawaymail.com","yopmail.com","getnada.com","sharklasers.com","maildrop.cc",
  "dispostable.com","fakeinbox.com","trashmail.com","mintemail.com","mohmal.com",
  "emailondeck.com","tempinbox.com","burnermail.io","inboxbear.com","anonaddy.me",
]);

export function emailDomain(email) {
  // Trailing root dot (user@gmail.com.) is the same domain for delivery;
  // leaving it on bypassed the disposable list, the per-domain cap and
  // canonical-email dedupe, so one inbox could farm extra free keys.
  return (String(email || "").toLowerCase().trim().split("@")[1] || "").replace(/\.+$/, "");
}
export function isDisposableEmail(email) {
  const d = emailDomain(email);
  // Subdomains of a disposable domain are the same throwaway service
  // (user@x.mailinator.com), not a permanent inbox.
  return DISPOSABLE_DOMAINS.has(d) || [...DISPOSABLE_DOMAINS].some((x) => d.endsWith("." + x));
}
// Canonical identity for dedupe: gmail/googlemail dots+plus-tags collapse,
// other providers plus-tags collapse. Prevents one inbox farming many keys.
export function canonicalEmail(email) {
  const [localRaw, domainRaw] = String(email || "").toLowerCase().trim().split("@");
  if (!localRaw || !domainRaw) return "";
  let local = localRaw.split("+")[0];
  let domain = domainRaw.replace(/\.+$/, "");
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${domain}`;
}
export const newVerifyCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");
export const hashCode = (code, id) =>
  crypto.createHash("sha256").update(`rp-verify:${id}:${String(code || "")}`).digest("hex");
export function codeMatches(code, id, expectedHash) {
  if (!expectedHash) return false;
  const a = Buffer.from(hashCode(code, id)), b = Buffer.from(String(expectedHash));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const ipHash = (ip) => crypto.createHash("sha256").update(`rp-ip:${ip || ""}`).digest("hex").slice(0, 32);

// Cloudflare free budget guard. Workers/Functions share 100k req/day
// account-wide; operating budget 80k. Site+app edge functions (edge-fresh,
// md twins) reserve CF_SITE_APP_RESERVE_DAY (default 20k) — public snapshot
// CDN reads are unmetered and do NOT consume this. Remaining = API gateway
// budget. A free key can spend at most monthly credits 10,500 at min cost
// 1 credit/req = 350 req/day sustained worst case, so the safe active
// free-key ceiling is floor(apiBudget / 350). Owner may override with
// FREE_KEY_MAX_ACTIVE consciously (typical keys use far less than worst case).
export function gatewayBudget(env = process.env) {
  const capDay = 100000, operatingDay = 80000;
  const reserveDay = Math.max(0, Number(env.CF_SITE_APP_RESERVE_DAY) || 20000);
  const apiBudgetDay = Math.max(0, operatingDay - reserveDay);
  const freeWorstReqDay = 350; // 10,500 credits/mo / 30, min 1 credit/req
  const computedFreeCap = Math.floor(apiBudgetDay / freeWorstReqDay);
  const freeKeyMaxActive = Math.max(0, Number(env.FREE_KEY_MAX_ACTIVE) || computedFreeCap);
  const freeKeyMaxPerDay = Math.max(1, Number(env.FREE_KEY_MAX_PER_DAY) || 50);
  return { capDay, operatingDay, reserveDay, apiBudgetDay, freeWorstReqDay, computedFreeCap, freeKeyMaxActive, freeKeyMaxPerDay,
    typicalSubscribers: { overview5min: Math.floor(apiBudgetDay / 288), overview15min: Math.floor(apiBudgetDay / 96), hourly: Math.floor(apiBudgetDay / 24) } };
}
export function issuanceDecision({ activeFree, issuedToday, budget }) {
  if (activeFree >= budget.freeKeyMaxActive) return { ok: false, reason: "global-cap", message: "Free keys are temporarily full — join the waitlist or contact us; paid plans remain open." };
  if (issuedToday >= budget.freeKeyMaxPerDay) return { ok: false, reason: "daily-cap", message: "Daily free-key limit reached — try again tomorrow." };
  return { ok: true };
}
