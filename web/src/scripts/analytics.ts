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

export function track(event: string, params: Params = {}): void {
  try {
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    if (typeof w.gtag === "function") w.gtag("event", event, params);
  } catch { /* analytics must never break the page */ }
}

const firedOnce = new Set<string>();
export function trackOnce(key: string, event: string, params: Params = {}): void {
  if (firedOnce.has(key)) return;
  firedOnce.add(key);
  track(event, params);
}
