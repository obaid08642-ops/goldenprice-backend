// Native-feel layer for the Capacitor shell (Phase 10): status/nav bar
// theming follows the page theme, lifecycle resume refresh, tab-bar
// active state, native share sheet, optional biometric lock, update
// prompt, in-app review, offline banner + deep-link replay. Every
// plugin is reached via registerPlugin and guarded: an older store
// build without a plugin degrades to today's behaviour, never breaks.
import { activeTab, resumeAction, reviewDue, routeDeepLink, storeUpdateUrl, updateDecision } from "../lib/app-feel-core.js";

type Plugin = Record<string, ((...a: never[]) => unknown) | undefined>;
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export function initAppFeel(cap: { registerPlugin?: (n: string) => Plugin; getPlatform?: () => string }): void {
  // Cache lookups: paintBars re-registered StatusBar twice per theme
  // change (and broke the app-shell guard on main, 31/32).
  const pluginCache = new Map<string, Plugin | null>();
  const plugin = (name: string): Plugin | null => {
    if (!pluginCache.has(name)) {
      try { pluginCache.set(name, cap.registerPlugin?.(name) ?? null); } catch { pluginCache.set(name, null); }
    }
    return pluginCache.get(name) ?? null;
  };
  const platform = cap.getPlatform?.() || "";

  // --- Status bar + Android navigation bar follow light/dark theme ---
  const paintBars = () => {
    const bg = "#141d33"; // header navy (--hd) in both themes; was #12131c in dark, a visible seam against the header
    try { plugin("StatusBar")?.setStyle?.({ style: "DARK" } as never); } catch { /* optional */ }
    try { plugin("StatusBar")?.setBackgroundColor?.({ color: bg } as never); } catch { /* iOS: no-op */ }
    try { plugin("NavigationBar")?.setNavigationBarColor?.({ color: bg, darkButtons: false } as never); } catch { /* Android-only plugin */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
  };
  paintBars();
  new MutationObserver(paintBars).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", paintBars);

  // --- Tab bar active state (markup in Base.astro .bnav) ---
  const tab = activeTab(window.location.pathname);
  document.querySelectorAll(".bnav a").forEach((a) => {
    const on = (a as HTMLElement).dataset.tab === tab;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });

  // --- Lifecycle: resume refresh (soft via event, reload when stale) ---
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const action = resumeAction(hiddenAt ? Date.now() - hiddenAt : 0);
    hiddenAt = 0;
    if (action === "reload") window.location.reload();
    else if (action === "soft-refresh") document.dispatchEvent(new CustomEvent("rp:pull-refresh", { cancelable: true }));
    void maybeBiometricLock();
  });

  // --- Offline banner + deep-link replay on reconnect ---
  const banner = () => {
    let el = document.getElementById("rp-offline");
    if (navigator.onLine) { el?.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "rp-offline"; el.setAttribute("role", "status");
      el.textContent = document.documentElement.lang === "ar" ? "لا يوجد اتصال — الأسعار المعروضة قديمة" : "Offline — prices shown may be stale";
      document.body.appendChild(el);
    }
  };
  window.addEventListener("offline", banner);
  window.addEventListener("online", () => {
    banner();
    const pending = store.get("rp_pending_deeplink");
    // Validate like app-shell's replay: writers allow-list the target,
    // but this reader navigated to whatever string storage held
    // (foreign https trapped in the shell, javascript: in the WebView).
    const target = pending ? routeDeepLink(pending, document.documentElement?.lang || "en") : null;
    if (pending) { try { localStorage.removeItem("rp_pending_deeplink"); } catch { store.set("rp_pending_deeplink", ""); } }
    if (target && window.location.href !== target) window.location.href = target;
    else document.dispatchEvent(new CustomEvent("rp:pull-refresh", { cancelable: true }));
  });
  banner();

  // --- Native share sheet (Share plugin -> Web Share -> clipboard) ---
  (window as unknown as { __rpShare?: unknown }).__rpShare = async (title: string, url: string) => {
    try { await plugin("Share")?.share?.({ title, url, dialogTitle: title } as never); return true; } catch { /* fall through */ }
    try { await navigator.share({ title, url }); return true; } catch { /* fall through */ }
    try { await navigator.clipboard.writeText(url); return true; } catch { return false; }
  };

  // --- Optional biometric lock (opt-in flag; plugin-gated, fail-open
  // when the shell lacks the plugin so nobody is locked out) ---
  let lastUnlockAt = 0;
  async function maybeBiometricLock(): Promise<void> {
    if (store.get("rp_biometric_lock") !== "1") return;
    if (Date.now() - lastUnlockAt < 5 * 60000) return; // brief app-switch grace
    const bio = plugin("BiometricAuth");
    if (!bio?.authenticate) return; // older shell without plugin: fail open, never lock out
    if (document.getElementById("rp-lock")) return;
    const veil = document.createElement("div");
    veil.id = "rp-lock"; veil.setAttribute("role", "dialog");
    veil.innerHTML = "<div>Radar Price</div>";
    document.body.appendChild(veil);
    const attempt = async () => {
      try {
        await bio.authenticate({ reason: "Unlock Radar Price", allowDeviceCredential: true } as never);
        lastUnlockAt = Date.now();
        veil.remove();
      } catch { /* stays veiled; tap retries, device passcode is the fallback */ }
    };
    veil.addEventListener("click", () => { void attempt(); });
    await attempt();
  }
  void maybeBiometricLock();

  // --- Update prompt + in-app review (both plugin/config gated) ---
  void (async () => {
    try {
      const App = plugin("App");
      const info = await (App?.getInfo?.() as Promise<{ version?: string }> | undefined);
      // Bounded: an unbounded fetch on a hung connection never settled,
      // so the visit counter / in-app-review block below (same async)
      // never ran either. AbortController for older WebViews.
      const ctl = new AbortController();
      const tm = setTimeout(() => ctl.abort(), 5000);
      let res: Response;
      try { res = await fetch("/app-version.json", { cache: "no-store", signal: ctl.signal }); }
      finally { clearTimeout(tm); }
      if (info?.version && res.ok) {
        const remote = await res.json();
        const decision = updateDecision(info.version, remote);
        const snoozed = Number(store.get("rp_update_snooze") || 0);
        // No real store URL (iOS pre-listing) = no prompt at all,
        // never a placeholder App Store link.
        const storeUrl = storeUpdateUrl(platform, remote);
        if (storeUrl && decision !== "none" && (decision === "required" || Date.now() - snoozed > 7 * 86400000)) {
          const bar = document.createElement("div");
          bar.id = "rp-update"; bar.setAttribute("role", "alertdialog");
          // DOM build, not innerHTML interpolation of the remote-config
          // store URL (allow-listed in storeUpdateUrl, defence in depth).
          const ar = document.documentElement.lang === "ar";
          const msg = document.createElement("span");
          msg.textContent = ar ? "يتوفر تحديث للتطبيق" : "An app update is available";
          const link = document.createElement("a");
          link.href = storeUrl; link.target = "_blank"; link.rel = "noopener";
          link.textContent = ar ? "تحديث" : "Update";
          bar.append(msg, document.createTextNode(" "), link);
          if (decision === "optional") {
            const x = document.createElement("button"); x.type = "button";
            x.textContent = "×"; x.setAttribute("aria-label", "Dismiss");
            x.onclick = () => { store.set("rp_update_snooze", String(Date.now())); bar.remove(); };
            bar.appendChild(x);
          }
          document.body.appendChild(bar);
        }
      }
    } catch { /* update check is best-effort */ }
    try {
      const now = Date.now();
      const prevVisits = Number(store.get("rp_visits") || 0);
      const visits = (Number.isFinite(prevVisits) && prevVisits > 0 ? Math.floor(prevVisits) : 0) + 1; // corrupt value stored NaN forever, review never due
      store.set("rp_visits", String(visits));
      if (!store.get("rp_first_seen")) store.set("rp_first_seen", String(now));
      if (reviewDue({ visits, firstSeenAt: Number(store.get("rp_first_seen")), lastPromptAt: Number(store.get("rp_review_at") || 0), now })) {
        const review = plugin("InAppReview");
        if (review?.requestReview) { store.set("rp_review_at", String(now)); await review.requestReview(); }
      }
    } catch { /* review is best-effort */ }
  })();
}
