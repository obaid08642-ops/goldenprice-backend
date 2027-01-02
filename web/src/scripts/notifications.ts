// Notification settings screen (my-gold page, #notifications): system
// permission, master on/off, types (favorite price alerts / daily digest
// / news), favorite assets (the watchlist, localStorage rp_watch) and
// quiet hours. The choice is stored on-device (rp_notif_prefs) and
// synced to the server (native token register payload, or
// POST /api/push/preferences for a web subscription) so every sender
// honors it. Nothing here prompts or subscribes on page load: the
// system permission is requested only when the user turns the master
// switch on. Labels come from the existing dictionaries (push_*,
// alerts_*, wl_*, nw_*) rendered by my-gold.astro; the few labels with
// no dictionary key (quiet hours, on/off status) are en/ar documented
// strings from the template, English fallback elsewhere — no invented
// translations in the other 95 dictionaries.
import { readNotifPrefs, saveNotifPrefs, pushPermissionState, enablePush, syncPushPrefs, type NotifPrefs } from "./push";
import { cleanWatchlist } from "../lib/watchlist-sync";

const sec = document.getElementById("notifications") as HTMLElement | null;
if (sec) {
  const api = sec.dataset.api || "";
  const lang = sec.dataset.lang || "en";
  const cc = sec.dataset.cc || "";
  const txt = (name: string, fb: string) => (sec.dataset as Record<string, string>)[name] || fb;
  const $ = (id: string) => document.getElementById(id) as HTMLInputElement | null;
  const master = $("nt-master"), tAlerts = $("nt-alerts"), tDaily = $("nt-daily"), tNews = $("nt-news");
  const qOn = $("nt-quiet-on"), qStart = $("nt-quiet-start"), qEnd = $("nt-quiet-end");
  const status = document.getElementById("nt-status");
  const favList = document.getElementById("nt-favs");
  const isNative = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();

  const watchlist = (): string[] => {
    try { return cleanWatchlist(JSON.parse(localStorage.getItem("rp_watch") || "[]")); } catch { return []; } // dedupe/cap/shape, as live.ts
  };
  const defaultPrefs = (): NotifPrefs => ({
    enabled: false,
    types: { alerts: true, daily: false, news: false },
    quiet: { enabled: false, start: "22:00", end: "07:00" },
    tzOffsetMinutes: -new Date().getTimezoneOffset(),
    favorites: watchlist(),
  });
  let prefs: NotifPrefs = readNotifPrefs() || defaultPrefs();
  prefs.favorites = watchlist(); // watchlist is the favorite-assets source of truth
  prefs.tzOffsetMinutes = -new Date().getTimezoneOffset();

  const setStatus = (msg: string, ok = true) => {
    if (!status) return;
    status.textContent = msg;
    status.className = ok ? "k" : "k dn";
  };

  const render = () => {
    if (master) master.checked = prefs.enabled;
    if (tAlerts) tAlerts.checked = prefs.types.alerts;
    if (tDaily) tDaily.checked = prefs.types.daily;
    if (tNews) tNews.checked = prefs.types.news;
    if (qOn) qOn.checked = prefs.quiet.enabled;
    if (qStart) qStart.value = prefs.quiet.start;
    if (qEnd) qEnd.value = prefs.quiet.end;
    const typeBoxes = [tAlerts, tDaily, tNews, qOn, qStart, qEnd];
    for (const b of typeBoxes) if (b) b.disabled = !prefs.enabled;
    if (favList) {
      const favs = watchlist();
      // Proper escaping (the old strip left ' and backtick, and the
      // dictionary labels went into innerHTML / aria-label raw: a
      // translation containing a quote broke the attribute).
      const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
      favList.innerHTML = favs.length
        ? favs.map((s) => `<li><span>${esc(s)}</span> <button type="button" class="btn ghost" data-nt-fav="${esc(s)}" aria-label="${esc(txt("wlRemove", "Remove"))}: ${esc(s)}">×</button></li>`).join("")
        : `<li>${esc(txt("wlEmpty", ""))}</li>`;
    }
  };

  const sha256Hex = async (text: string) => {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
  };
  const vapidBytes = (s: string) => {
    const pad = "=".repeat((4 - (s.length % 4)) % 4);
    const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };

  // Bounded fetch: the API host sleeps on the free tier, so an unbounded
  // fetch left the master toggle spinning forever with no error and no
  // rollback (push.ts already bounds its register POST at 15s; these
  // four calls did not). AbortController, not AbortSignal.timeout, for
  // older WebViews.
  const fetchT = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 15000);
    try { return await fetch(url, { ...init, signal: ctl.signal }); }
    finally { clearTimeout(tm); }
  };

  // Web subscription handle (hash only leaves the device, as elsewhere).
  let subHash = "";
  const webSub = async (create: boolean): Promise<string> => {
    if (subHash) return subHash;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "";
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && create) {
      const r = await fetchT(`${api}/api/push/key`);
      if (r.status !== 200) return ""; // VAPID not configured: feature dark
      const j = await r.json();
      if (!j.key) return "";
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes(j.key) });
    }
    if (sub && create) {
      // A failed subscribe POST must not look like success: the browser
      // subscription existed but the server never stored it, so prefs
      // then 404ed as "unknown subscription" while the toggle showed ON.
      // Posted on every explicit enable (server upserts), so a retry
      // after a failed first POST heals instead of reusing the orphan
      // browser subscription forever.
      const sr = await fetchT(`${api}/api/push/subscribe`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), lang, cc }),
      }).catch(() => null);
      if (!sr?.ok) return "";
    }
    if (sub) subHash = await sha256Hex(sub.endpoint);
    return subHash;
  };

  const postWebPrefs = async (): Promise<boolean> => {
    const sub = await webSub(false);
    if (!sub) return true; // no subscription yet: local prefs ARE the confirmed state
    try {
      const r = await fetchT(`${api}/api/push/preferences`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sub, prefs }),
      });
      return r.ok;
    } catch { return false; }
  };

  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  // Optimistic with rollback: toggles render instantly; if the server
  // sync fails, prefs revert to the last confirmed state and the UI
  // re-renders it instead of claiming a setting that never saved.
  let confirmedPrefs = prefs;
  const sync = (immediate = false) => {
    saveNotifPrefs(prefs);
    render();
    const snapshot = prefs, before = confirmedPrefs;
    const run = async () => {
      let ok = false;
      try { ok = isNative ? await syncPushPrefs(api, lang, cc, snapshot) !== false : await postWebPrefs(); }
      catch { ok = false; }
      if (ok) { confirmedPrefs = snapshot; return; }
      if (prefs === snapshot) { prefs = before; saveNotifPrefs(prefs); render(); setStatus(txt("pushErr", ""), false); }
    };
    if (immediate) { void run(); return; }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void run(), 600);
  };

  const refreshPermission = async () => {
    const state = await pushPermissionState();
    if (state === "granted") setStatus(txt("statusOn", ""));
    else if (state === "denied") setStatus(txt("pushDenied", ""), false);
    else if (state === "unsupported") setStatus(txt("pushUnsupported", ""), false);
    else setStatus(txt("pushNote", ""));
    return state;
  };

  master?.addEventListener("change", async () => {
    if (master.checked) {
      prefs = { ...prefs, enabled: true, favorites: watchlist(), tzOffsetMinutes: -new Date().getTimezoneOffset() };
      saveNotifPrefs(prefs);
      if (isNative) {
        const state = await enablePush(api, lang, cc, prefs);
        if (state !== "granted") {
          prefs = { ...prefs, enabled: false };
          saveNotifPrefs(prefs);
          render();
          await refreshPermission();
          return;
        }
      } else {
        // Web: explicit click is the only prompt moment.
        if (!("Notification" in window)) { prefs = { ...prefs, enabled: false }; render(); await refreshPermission(); return; }
        const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
        if (perm !== "granted" || !(await webSub(true))) {
          prefs = { ...prefs, enabled: false };
          saveNotifPrefs(prefs);
          render();
          await refreshPermission();
          return;
        }
        if (!(await postWebPrefs())) {
          // Roll back like every other master-on failure: leaving
          // enabled:true saved locally showed ON for a choice the
          // server never stored (and senders never honored).
          prefs = { ...prefs, enabled: false };
          saveNotifPrefs(prefs);
          render(); setStatus(txt("pushErr", ""), false); return;
        }
      }
      render();
      await refreshPermission();
    } else {
      prefs = { ...prefs, enabled: false };
      sync(true); // server-side off + native unregister
      setStatus(txt("statusOff", ""));
    }
  });

  const bindType = (box: HTMLInputElement | null, key: "alerts" | "daily" | "news") =>
    box?.addEventListener("change", () => { prefs = { ...prefs, types: { ...prefs.types, [key]: box.checked } }; sync(); });
  bindType(tAlerts, "alerts");
  bindType(tDaily, "daily");
  bindType(tNews, "news");
  qOn?.addEventListener("change", () => { prefs = { ...prefs, quiet: { ...prefs.quiet, enabled: qOn.checked } }; sync(); });
  qStart?.addEventListener("change", () => { if (qStart.value) { prefs = { ...prefs, quiet: { ...prefs.quiet, start: qStart.value } }; sync(); } });
  qEnd?.addEventListener("change", () => { if (qEnd.value) { prefs = { ...prefs, quiet: { ...prefs.quiet, end: qEnd.value } }; sync(); } });

  // Biometric app lock (native shell only, @aparajita/capacitor-
  // biometric-auth): the toggle is the only writer of rp_biometric_lock,
  // which app-feel.ts reads on resume. Enabling requires a successful
  // authentication first, so nobody can lock themselves out with a
  // device that has no biometry/passcode enrolled. Hidden on web and
  // on older shells without the plugin.
  const bioRow = document.getElementById("nt-biometric-row");
  const bioBox = $("nt-biometric");
  const bioPlugin = () => {
    try {
      const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, { authenticate?: unknown }> } }).Capacitor;
      const bio = cap?.Plugins?.BiometricAuth;
      return bio && typeof bio.authenticate === "function"
        ? bio as { authenticate: (o: object) => Promise<unknown> } : null;
    } catch { return null; }
  };
  if (isNative && bioRow && bioBox && bioPlugin()) {
    bioRow.hidden = false;
    try { bioBox.checked = localStorage.getItem("rp_biometric_lock") === "1"; } catch {}
    bioBox.addEventListener("change", async () => {
      if (!bioBox.checked) {
        try { localStorage.removeItem("rp_biometric_lock"); } catch {}
        return;
      }
      try {
        await bioPlugin()?.authenticate({ reason: "Enable biometric lock for Radar Price", allowDeviceCredential: true });
        localStorage.setItem("rp_biometric_lock", "1");
      } catch {
        bioBox.checked = false; // not enrolled / cancelled: stay off
      }
    });
  }

  favList?.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-nt-fav]") as HTMLElement | null;
    if (!b) return;
    const sym = b.dataset.ntFav || "";
    const before = watchlist();
    const next = before.filter((s) => s !== sym);
    let wrote = false;
    try { localStorage.setItem("rp_watch", JSON.stringify(next)); wrote = watchlist().join() === next.join(); } catch { /* private mode */ }
    if (!wrote) { render(); return; } // rollback: favourite stays
    prefs = { ...prefs, favorites: next };
    sync();
  });

  render();
  void (async () => {
    // Adopt the server-stored choice when this device has a web
    // subscription but no local prefs (e.g. storage was cleared).
    if (!isNative && !readNotifPrefs()) {
      const sub = await webSub(false).catch(() => "");
      if (sub) {
        try {
          const r = await fetchT(`${api}/api/push/alerts?sub=${sub}`);
          const j = await r.json();
          if (j?.prefs) {
            // Normalize through readNotifPrefs: a partial server shape
            // spread as-is crashed render() on prefs.types/quiet.
            saveNotifPrefs(j.prefs);
            prefs = { ...(readNotifPrefs() || prefs), favorites: watchlist() };
            saveNotifPrefs(prefs); render();
          }
          else if (j?.digest) { prefs = { ...prefs, enabled: true, types: { ...prefs.types, daily: true } }; render(); }
        } catch { /* local defaults stand */ }
      }
    }
    await refreshPermission();
  })();
}
