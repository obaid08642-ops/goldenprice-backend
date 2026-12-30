// GA4 behaviour events (Phase 13, §13.5): the ONLY place gtag('event', …)
// is called. Base.astro installs gtag + Consent Mode v2 and the config
// call; this helper only forwards events. Consent Mode governs what
// Google may store — events fired before a consent decision are handled
// by gtag itself (cookieless pings / modelling), so call sites never
// check consent. Inside the Capacitor shell no config is sent, so
// events are inert there by design (the app is a remote shell; its
// behaviour analytics are Play Console's — Phase 12).
//
// Rules for call sites (docs/seo/phase-13/BEHAVIOUR-SUITE.md):
//  - event names are snake_case GA4 custom events; parameters carry
//    only product dimensions (asset slug, unit, currency, tool name) —
//    never an email, a price target, a holding, or any other value the
//    visitor typed. The single exception is GA4's standard `search`
//    event, whose search_term is the site's own asset/country search.
//  - input-driven tools (converter, calculators) fire ONCE per page
//    view via trackOnce(), so a usage event never becomes a keystroke
//    log.
type Params = Record<string, string | number | boolean>;

// Hardening (133): the rules above were convention only — this helper
// forwarded whatever it was handed. An invalid event name, a NaN
// range_days (dataset.days is only truthiness-checked at the call site),
// a nested/null param or an unbounded search_term reached gtag raw, and
// trackOnce's key set grew without bound. GA4's own limits are now
// enforced here: event/param names are a letter then [A-Za-z0-9_], at
// most 40 chars; at most 25 params; string values capped at 100 chars;
// only finite numbers and booleans pass. Anything else is dropped, never
// forwarded. Every current call site already conforms, so normal events
// pass through unchanged.
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_PARAMS = 25;
const MAX_VALUE_CHARS = 100;
const MAX_ONCE_KEYS = 256;

function cleanParams(params: Params): Params {
  const out: Params = {};
  if (!params || typeof params !== "object" || Array.isArray(params)) return out;
  let kept = 0;
  for (const [k, v] of Object.entries(params)) {
    if (kept >= MAX_PARAMS) break;
    if (!NAME_RE.test(k)) continue;
    if (typeof v === "string") { out[k] = v.slice(0, MAX_VALUE_CHARS); kept++; }
    else if (typeof v === "number" && Number.isFinite(v)) { out[k] = v; kept++; }
    else if (typeof v === "boolean") { out[k] = v; kept++; }
  }
  return out;
}

function fire(event: string, params: Params): boolean {
  if (typeof event !== "string" || !NAME_RE.test(event)) return false;
  try {
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    if (typeof w.gtag === "function") w.gtag("event", event, cleanParams(params));
  } catch { /* analytics must never break the page */ }
  return true;
}

export function track(event: string, params: Params = {}): void {
  fire(event, params);
}

const firedOnce = new Set<string>();
export function trackOnce(key: string, event: string, params: Params = {}): void {
  if (typeof key !== "string" || key.length === 0 || key.length > 128) return;
  if (firedOnce.has(key)) return;
  // An invalid event must not consume the key: only a fired event counts.
  if (!fire(event, params)) return;
  firedOnce.add(key);
  // Bounded FIFO: evict the oldest key past the cap so a dynamic key
  // space can never grow this set without limit.
  if (firedOnce.size > MAX_ONCE_KEYS) {
    const oldest = firedOnce.values().next().value;
    if (oldest !== undefined) firedOnce.delete(oldest);
  }
}

// Phase 6 conversions: canonical names (observability.js CONVERSION_EVENTS).
// Product dimensions only — never email, key material or price targets.
export function trackKeySignup(plan: string): void { track("key_signup", { plan: String(plan || "free").slice(0, 32), method: "developers_page" }); }
export function trackPurchase(plan: string, provider: string): void { track("purchase", { plan: String(plan || "").slice(0, 32), provider: String(provider || "").slice(0, 32), currency: "USD" }); }
export function trackAlertCreate(method: string, asset: string): void { track("alert_create", { method: String(method || "").slice(0, 32), asset: String(asset || "").slice(0, 32) }); }
