// Pure native-feel routing/decision logic (Phase 10 app-feel).
// No DOM, no Capacitor: unit-tested directly, consumed by
// web/src/scripts/app-feel.ts inside the store shell only.
export const APP_HOSTS = ["radarprice.org", "world.radarprice.org"];

/** https Radar URL or radarprice:// shortcut -> in-app https URL, else null. */
export function routeDeepLink(raw, lang = "en", country = "us") {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let u;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol === "https:") {
    return APP_HOSTS.includes(u.hostname) ? u.href : null;
  }
  if (u.protocol !== "radarprice:") return null;
  // radarprice://gold | radarprice://gold/eg | radarprice://rates | radarprice://calc
  // Malformed percent-encoding (radarprice://gold/%E0%A4%A) made
  // decodeURIComponent throw URIError out of the deep-link / push-tap
  // handler: the tap did nothing and the error was uncaught. A link we
  // cannot decode is simply not a route.
  let parts;
  try {
    parts = [u.hostname, ...u.pathname.split("/")].filter(Boolean)
      .map((p) => decodeURIComponent(p).toLowerCase());
  } catch { return null; }
  if (!parts.length || parts.some((p) => !/^[a-z0-9][a-z0-9-]*$/.test(p))) return null;
  const l = /^[a-z]{2,3}$/.test(lang) ? lang : "en";
  const c = /^[a-z]{2}$/.test(country) ? country : "us";
  const [head, arg] = parts;
  if (head === "home") return `https://radarprice.org/${l}/${c}/`;
  if (["rates", "calculators", "compare", "crypto", "currencies", "my-gold", "news"].includes(head))
    return `https://radarprice.org/${l}/${head === "my-gold" || head === "crypto" || head === "currencies" || head === "news" ? head + "/" : `${c}/${head}/`}`;
  // asset slug, optional country override: radarprice://gold/eg
  const cc = arg && /^[a-z]{2}$/.test(arg) ? arg : c;
  return `https://radarprice.org/${l}/${cc}/${head}/`;
}

/** Push payload (any type) -> target URL. Explicit url wins (allow-listed);
 *  otherwise type/sym/lang/cc construct the asset page. Never foreign. */
export function pushRoute(data, fallbackLang = "en", fallbackCountry = "us") {
  if (!data || typeof data !== "object") return null;
  const direct = routeDeepLink(data.url, fallbackLang, fallbackCountry);
  if (direct) return direct;
  const sym = typeof data.sym === "string" ? data.sym.toLowerCase() : "";
  const lang = typeof data.lang === "string" && /^[a-z]{2,3}$/.test(data.lang) ? data.lang : fallbackLang;
  const cc = typeof data.cc === "string" && /^[a-z]{2}$/.test(data.cc) ? data.cc : fallbackCountry;
  if (/^[a-z0-9][a-z0-9-]*$/.test(sym)) return `https://radarprice.org/${lang}/${cc}/${sym}/`;
  if (data.type === "daily" || data.type === "brief") return `https://radarprice.org/${lang}/${cc}/`;
  if (data.type === "news") return `https://radarprice.org/${lang}/news/`;
  return null;
}

/** Hardware-back decision: close UI first, then history, then
 *  double-press-to-exit at root (native Android convention). */
export function backAction({ overlayOpen = false, canGoBack = false, lastRootBackAt = 0, now = 0 } = {}) {
  if (overlayOpen) return "close-overlay";
  if (canGoBack) return "history";
  return now - lastRootBackAt < 2000 ? "exit" : "confirm-exit";
}

export function compareVersions(a, b) {
  const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  }
  return 0;
}

/** Update prompt decision from /app-version.json vs installed version. */
export function updateDecision(installed, remote) {
  if (!remote || typeof remote !== "object") return "none";
  if (remote.minVersion && compareVersions(installed, remote.minVersion) < 0) return "required";
  if (remote.latestVersion && compareVersions(installed, remote.latestVersion) < 0) return "optional";
  return "none";
}

/** Real store URL for the update prompt, or null = show no prompt.
 *  Android package is published, so its Play URL is real. iOS has no
 *  published listing yet: the old code linked a placeholder
 *  id0000000000 App Store page (dead end). Until the owner puts the
 *  real listing URL in /app-version.json iosStoreUrl, iOS gets no
 *  update bar at all rather than a broken one. */
export function storeUpdateUrl(platform, remote) {
  if (platform === "android") return "https://play.google.com/store/apps/details?id=com.radarprice.app";
  if (platform !== "ios") return null;
  const url = typeof remote?.iosStoreUrl === "string" ? remote.iosStoreUrl.trim() : "";
  const m = url.match(/^https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/[^/]+\/id(\d{6,})$/);
  if (!m || /^0+$/.test(m[1])) return null; // placeholder / malformed: no prompt
  return url;
}

/** In-app review: engaged users only, at most once per 90 days. */
export function reviewDue({ visits = 0, firstSeenAt = 0, lastPromptAt = 0, now = 0 } = {}) {
  const DAY = 86400000;
  return visits >= 5 && now - firstSeenAt >= 3 * DAY && (!lastPromptAt || now - lastPromptAt >= 90 * DAY);
}

/** Tab-bar active tab from pathname — V3 five (home/markets/watch/alerts/more). */
export function activeTab(pathname) {
  const p = String(pathname || "");
  if (/\/my-gold\//.test(p)) return "watch";
  // Country home is exactly /{lang}/{cc}/ (or /{lang}/); every deeper
  // page (asset, rates, calculators, news…) is Markets — the old
  // default highlighted Home on every asset page.
  if (/^\/[a-z]{2,3}(-[a-z]{2})?(\/[a-z]{2})?\/?$/.test(p)) return "home";
  return "markets";
}

/** Resume refresh: soft-refresh prices after 60s backgrounded;
 *  full reload only after 30min (stale shell/document). */
export function resumeAction(hiddenMs) {
  if (hiddenMs >= 30 * 60000) return "reload";
  if (hiddenMs >= 60000) return "soft-refresh";
  return "none";
}
