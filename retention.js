// Phase 6 slice C: retention + billing lifecycle.
//
// Before this slice every paid plan was a one-off 30-day purchase: no
// auto-renew, no annual option, no renewal reminder, no dunning — a
// payer silently churned at expiry and nobody emailed them. This module
// owns the pure decisions (which lifecycle email is due for a client
// row, what a churn-save offer does, whether the mail sender is a real
// verified domain or the Resend sandbox) so clients.js/server.js stay
// thin wiring and everything is unit-testable with mocks.
import crypto from "node:crypto";
import { PLANS, planOf } from "./plans.js";

// ---- billing periods -------------------------------------------------
// Annual = 10 x monthly (two months free), 365 days. Config, not magic
// numbers scattered through checkout: change ANNUAL_MONTHS_CHARGED here
// and checkout, webhook amount checks and reminder copy all follow.
export const BILLING_PERIODS = {
  monthly: { days: 30, monthsCharged: 1, label: "30 days" },
  annual: { days: 365, monthsCharged: 10, label: "1 year (2 months free)" },
};
export const periodOf = (p) => (typeof p === "string" && Object.hasOwn(BILLING_PERIODS, p) ? p : "monthly");
export function periodPrice(plan, period = "monthly", discountPct = 0) {
  const p = planOf(plan);
  if (!p || plan === "free") return 0;
  const base = p.price * BILLING_PERIODS[periodOf(period)].monthsCharged;
  const pct = Math.min(90, Math.max(0, Number(discountPct) || 0));
  return Math.round(base * (100 - pct)) / 100;
}
export const periodDays = (period) => BILLING_PERIODS[periodOf(period)].days;
// PayPal Subscriptions needs a pre-created billing plan per plan+period
// in the PayPal dashboard; the owner plants its id in env. Absent id =
// auto-renew unavailable for that combination (checkout falls back to a
// one-off order and says so), never a broken checkout.
export const paypalPlanEnvName = (plan, period) =>
  `PAYPAL_PLAN_${String(plan).toUpperCase()}_${periodOf(period).toUpperCase()}`;

// ---- mail sender guard (Resend sandbox removal) ----------------------
// onboarding@resend.dev only delivers to the Resend account owner's own
// address; every customer email (keys, alerts, dunning) silently failed
// or landed in spam while looking "sent" in code. Guard: a sandbox or
// unset MAIL_FROM refuses to send unless MAIL_ALLOW_SANDBOX=1 is set
// explicitly (local dev). Production must set MAIL_FROM on a verified
// domain (docs/email-auth-owner.md: SPF/DKIM/DMARC).
export const SANDBOX_SENDER = "Radar Price <onboarding@resend.dev>";
export function mailFrom(env = process.env) {
  const from = String(env.MAIL_FROM || "").trim();
  const sandbox = !from || /@resend\.dev>?$/i.test(from);
  if (sandbox && env.MAIL_ALLOW_SANDBOX !== "1") return null;
  return from || SANDBOX_SENDER;
}

// ---- lifecycle email decisions (pure) --------------------------------
// One decision per client per sweep; the caller dedupes with a
// retention_events ledger keyed (client, kind, cycle) so a 6-hourly
// sweep can never email the same reminder twice.
const DAY = 864e5;
export function lifecycleAction(row, now = Date.now()) {
  if (!row || row.plan === "free" || !row.expires_at) return null;
  const exp = new Date(row.expires_at).getTime();
  if (!Number.isFinite(exp)) return null;
  const daysLeft = Math.ceil((exp - now) / DAY);
  const cycle = new Date(exp).toISOString().slice(0, 10);
  // Dunning: an auto-renew charge failed (webhook stamped dunning_since)
  // or an auto-renew plan lapsed. Escalate day 0 / 3 / 7, then stop —
  // the key is already expired by then; more mail is spam, not dunning.
  if (row.dunning_since || (row.auto_renew && daysLeft <= 0 && row.status === "approved")) {
    const since = row.dunning_since ? new Date(row.dunning_since).getTime() : exp;
    const age = Math.floor((now - since) / DAY);
    const stage = age >= 7 ? 3 : age >= 3 ? 2 : age >= 0 ? 1 : 0;
    if (stage) return { kind: `dunning-${stage}`, cycle, daysLeft };
    return null;
  }
  if (row.status !== "approved") return null;
  // Renewal reminders only make sense when the customer must act:
  // auto-renew customers get a heads-up at 7 days (charge coming),
  // manual customers at 7/3/1 days (key dies otherwise).
  if (row.auto_renew) return daysLeft === 7 ? { kind: "renewal-charge-soon", cycle, daysLeft } : null;
  if ([7, 3, 1].includes(daysLeft)) return { kind: `renewal-reminder-${daysLeft}`, cycle, daysLeft };
  // Churn-save window: expired within the last 14 days, one offer.
  if (daysLeft <= 0 && daysLeft >= -14) return { kind: "churn-save", cycle, daysLeft };
  return null;
}

export function lifecycleEmail(row, action, { site = "https://radarprice.org" } = {}) {
  const plan = PLANS[row.plan]?.name || row.plan;
  const exp = new Date(row.expires_at).toISOString().slice(0, 10);
  const annual = periodPrice(row.plan, "annual");
  const renew = `${site}/en/developers/`;
  switch (action.kind) {
    case "renewal-charge-soon":
      return { subject: `Your Radar Price ${plan} plan renews on ${exp}`,
        text: `Your ${plan} plan auto-renews on ${exp}. No action needed if your payment method is current.\nManage or cancel anytime: ${renew}\n` };
    case "dunning-1": case "dunning-2": case "dunning-3": {
      const final = action.kind === "dunning-3";
      return { subject: final ? `Final notice: your Radar Price ${plan} plan has lapsed` : `Payment failed for your Radar Price ${plan} plan`,
        text: `We could not charge your payment method for the ${plan} plan (expired ${exp}).\n${final ? "Your API key is now on the free limits. Renew to restore it instantly — same key, no re-integration." : "Please update your payment method or renew manually; your key keeps working until expiry."}\nRenew: ${renew}\n` };
    }
    case "churn-save":
      return { subject: `Come back to Radar Price ${plan} — 30% off your next period`,
        text: `Your ${plan} plan expired on ${exp}. Renew within 14 days and take 30% off the next period (applied automatically at checkout when you use your account email), or switch to annual at $${annual} — two months free.\nYour API key is unchanged; access restores the moment you renew.\nRenew: ${renew}\n` };
    default: // renewal-reminder-N
      return { subject: `Your Radar Price ${plan} plan expires in ${action.daysLeft} day${action.daysLeft === 1 ? "" : "s"}`,
        text: `Your ${plan} plan expires on ${exp}. Renew now and the new period stacks on your remaining days — nothing is lost.\nTip: annual is $${annual} (two months free) and auto-renew means never thinking about this again.\nRenew: ${renew}\n` };
  }
}

// ---- churn-save actions (pure validation) ----------------------------
// pause: one free 30-day extension per 12 months (keeps integration
// alive while they decide). discount: 30% off next checkout.
// annual: switch offer recorded; next checkout defaults annual+discount
// none. downgrade: free plan, same key. cancel-auto-renew: stop future
// charges, keep paid time.
export const CHURN_SAVE_ACTIONS = ["pause", "discount", "annual", "downgrade", "cancel-auto-renew"];
export function churnSaveEffect(row, action, now = Date.now()) {
  if (!CHURN_SAVE_ACTIONS.includes(action)) return { ok: false, error: "unknown action" };
  if (!row || row.plan === "free") return { ok: false, error: "no paid plan" };
  // Only a live/expired paid row may claim a save offer. A disabled
  // (refunded/chargeback), rejected or awaiting-payment row could
  // otherwise "pause" itself back to status=approved +30 days free.
  if (row.status && row.status !== "approved" && row.status !== "expired")
    return { ok: false, error: "plan is not active" };
  if (action === "pause") {
    const last = row.save_paused_at ? new Date(row.save_paused_at).getTime() : 0;
    if (now - last < 365 * DAY) return { ok: false, error: "pause already used this year" };
    const base = Math.max(now, new Date(row.expires_at || now).getTime());
    return { ok: true, action, expiresAt: new Date(base + 30 * DAY), note: "churn-save pause +30d" };
  }
  if (action === "discount") {
    // One claim per year, like pause: the discount is cleared when a
    // payment consumes it, so without a claim stamp the customer could
    // re-arm 30% after every renewal forever (perpetual discount via
    // the public churn-save endpoint). An already-armed discount is
    // likewise not re-claimable (it would only refresh the stamp).
    if ((row.save_discount_pct || 0) > 0) return { ok: false, error: "discount already active" };
    const claimed = row.save_discount_claimed_at ? new Date(row.save_discount_claimed_at).getTime() : 0;
    if (Number.isFinite(claimed) && claimed > 0 && now - claimed < 365 * DAY)
      return { ok: false, error: "discount already used this year" };
    return { ok: true, action, saveDiscountPct: 30, note: "churn-save 30% next period" };
  }
  if (action === "annual") return { ok: true, action, billingPeriod: "annual", note: "churn-save switch to annual" };
  if (action === "downgrade") return { ok: true, action, plan: "free", autoRenew: false, note: "churn-save downgrade to free" };
  return { ok: true, action, autoRenew: false, note: "auto-renew cancelled by customer" };
}

// ---- double opt-in ---------------------------------------------------
// Newsletter + email price alerts: nothing is sent to an address until
// its owner clicks the confirmation link (proves ownership, kills
// sign-up-bombing someone else's inbox, and is the GDPR/PECR baseline).
// Tokens are random 32-hex, single-purpose, and confirm/unsubscribe are
// idempotent GETs (mail scanners prefetching must not break state:
// confirm twice = still confirmed; unsubscribe twice = still out).
export const newOptInToken = () => crypto.randomBytes(16).toString("hex");
export function optInEmail(kind, confirmUrl, lang = "en") {
  const ar = lang === "ar";
  if (kind === "alerts") return ar
    ? { subject: "أكّد تنبيه السعر من رادار الأسعار", text: `طلبت تنبيه سعر بالبريد. أكّد من الرابط التالي حتى يبدأ التنبيه:\n${confirmUrl}\nإن لم تطلب ذلك تجاهل الرسالة.\n` }
    : { subject: "Confirm your Radar Price price alert", text: `You asked for a price alert by email. Confirm here so it can fire:\n${confirmUrl}\nIf this was not you, ignore this message.\n` };
  return ar
    ? { subject: "أكّد اشتراكك في نشرة رادار الأسعار", text: `أكّد اشتراكك من الرابط التالي:\n${confirmUrl}\nإن لم تطلب ذلك تجاهل الرسالة، ولن يصلك شيء.\n` }
    : { subject: "Confirm your Radar Price newsletter subscription", text: `Confirm your subscription here:\n${confirmUrl}\nIf this was not you, ignore this message and nothing will be sent.\n` };
}
