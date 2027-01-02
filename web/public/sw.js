// Minimal service worker: makes the site installable and keeps the app shell available offline. Live prices come from the network; a cached navigation served offline is banner-marked stale (see stale() below).
// 2026-12-22 (contain v6 follow-up): bumped pr-v6 -> pr-v7 so activate
// deletes every older cache, including the NAV copies of pages visited
// while contain v3-v5 could pin first-party sections (Egypt gold kept
// showing the frozen markets/TradingView layer intermittently on the
// owner's device after the v6 publish, while fresh pages were clean).
// The ad loader is inline in the HTML, so a cached navigation IS a
// cached old loader. Any future loader-behaviour change must bump V/NAV
// in the same PR. 2027-01-02: pr-v10 -> pr-v12 for the no-creative/
// empty-rail loader fix (verdict budgets, pending rail, Jubna rescan).
// 2027-01-02 post-941 audit: pr-v12 -> pr-v13 (rerun repeat caps,
// resize-breakpoint slot retry).
// 2027-01-02 post-948 audit: pr-v13 -> pr-v14 (pushsubscriptionchange
// fetched relative /api/push/* on the SITE origin, where no such route
// exists — only /api/card is proxied — so a rotated web-push
// subscription was never re-registered and alerts silently died.
// The API lives on api.radarprice.org, as every page script uses.)
// 2026-12-23: bumped pr-v7 -> pr-v8 and the offline shell entry is now
// "/offline", not "/offline.html": the edge 308-redirects the .html
// path to the extensionless one on both hosts, so cache.addAll stored
// a REDIRECTED response under /offline.html, and Chrome refuses a
// redirected cached response for a navigation request (redirect mode
// is not "follow") — the offline fallback failed exactly when needed.
// "/offline" answers 200 directly; the bump purges the redirected
// entry and stale NAV copies.
// 2027-01-02 post-956 audit: pr-v16 -> pr-v17 (cached NAV referenced
// the pre-validation app-feel chunk; purge so pending-deeplink replay
// validates its target).
// 2027-01-02 post-958 ads/UI-UX audit: pr-v17 -> pr-v18 (queued-slot
// un-collapse + fresh reserve per attempt, AdSense IO gate, sweep
// self-stop — all inline-loader/Base behaviour in cached NAV copies).
const V = "pr-v18", NAV = "pr-nav-v18", NAV_MAX = 20, SHELL = ["/favicon.svg", "/logo.svg", "/manifest.webmanifest", "/offline"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil((async () => {
  // 0315: navigation preload — without it every SW-controlled navigation
  // waited for this worker to boot before the HTML request even started
  // (repeat-visit TTFB). The fetch handler below consumes preloadResponse;
  // browsers without it keep the plain fetch path unchanged.
  try { await self.registration.navigationPreload?.enable(); } catch { /* unsupported: plain fetch */ }
  const ks = await caches.keys();
  await Promise.all(ks.filter((k) => k !== V && k !== NAV).map((k) => caches.delete(k)));
  await self.clients.claim();
})()); });
// Web push price alerts: the backend sends {title, body, url}; show it and
// focus/open the asset page on click. No payload is ever cached.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* malformed payload: show a generic alert */ }
  const title = typeof d.title === "string" && d.title ? d.title : "Radar Price";
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === "string" ? d.body : "", tag: typeof d.tag === "string" ? d.tag : "radar-price", renotify: true,
    icon: "/icon-512.png",
    badge: "/favicon-192.png",
    // 0705: both canonical hosts are legitimate push targets — this same
    // worker serves world.radarprice.org, whose languages' asset pages live
    // there, but the apex-only guard rewrote their URLs to "/" and the
    // click lost the asset page. Exact-host prefixes only, as before.
    data: { url: typeof d.url === "string" && (d.url.startsWith("https://radarprice.org/") || d.url.startsWith("https://world.radarprice.org/")) ? d.url : "/" },
  }));
});
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    try {
      const keyRes = await fetch("https://api.radarprice.org/api/push/key"); if (!keyRes.ok) return;
      const { key } = await keyRes.json(); if (!key) return;
      const pad = "=".repeat((4 - key.length % 4) % 4);
      const raw = atob((key + pad).replace(/-/g, "+").replace(/_/g, "/"));
      const appKey = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
      await fetch("https://api.radarprice.org/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), oldEndpoint: e.oldSubscription?.endpoint || "" }) });
    } catch { /* next settings visit re-subscribes */ }
  })());
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = (e.notification.data && e.notification.data.url) || "/";
  // 0705: WindowClient.navigate() rejects cross-origin, and the catch
  // swallowed it — an apex URL clicked from a world client (or the
  // reverse) focused the tab and went nowhere. Cross-host targets open
  // a new window; same-host behaviour is unchanged.
  let target; try { target = new URL(u, location.origin); } catch { target = new URL("/", location.origin); }
  if (target.origin !== location.origin) { e.waitUntil(clients.openWindow(target.href)); return; }
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if (new URL(c.url).origin === location.origin && "focus" in c) { c.focus(); if ("navigate" in c) return c.navigate(target.href).catch(() => {}); return undefined; } }
    return clients.openWindow(target.href);
  }));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  // 0134: range requests must bypass the cache (a 206 response cannot be
  // cache.put and would reject), and the runtime cache is pruned like NAV
  // so unbounded icon/image caching cannot evict the app shell on quota.
  if (r.headers.has("range")) return;
  // 0305: cache writes ride e.waitUntil — floating puts raced service
  // worker termination once the response settled, so the runtime/nav
  // copies (the offline shell's whole point) could silently never
  // land. The response itself is not delayed by the write.
  if (u.pathname.startsWith("/_astro/") || /\.(png|svg|ico|webp|woff2?)$/.test(u.pathname)) {
    // 0320: hashed /_astro/ assets are immutable (cache-first is exact),
    // but unhashed images (logo/og/icons3d) carry 1-7 day HTTP lifetimes
    // in _headers while cache-first here pinned the first copy until a
    // manual SW version bump — a replaced logo/icon never arrived.
    // Unhashed statics are stale-while-revalidate: the cached copy
    // answers instantly, the background fetch (itself HTTP-cache-aware,
    // so inside the _headers lifetime it costs no network) refreshes
    // the entry for the next visit. Prune/shell discipline unchanged.
    const hashed = u.pathname.startsWith("/_astro/");
    e.respondWith(caches.match(r).then((m) => {
      if (m && hashed) return m; // immutable: no revalidation fetch at all
      const net = fetch(r).then((x) => { if (x.ok) { const c = x.clone(); e.waitUntil(caches.open(V).then(async (ch) => { await ch.put(r, c); const ks = (await ch.keys()).filter((k) => !SHELL.includes(new URL(k.url).pathname)); for (let i = 0; i < ks.length - 80; i++) await ch.delete(ks[i]); /* 0150: prune oldest-first would evict the SHELL inserted first */ })); } return x; });
      if (m) { e.waitUntil(net.catch(() => {})); return m; }
      return net;
    }));
    return;
  }
  // Offline honesty: a cached navigation carries baked-in prices from
  // when it was stored. Serving it bare offline presented those stale
  // figures as current (the header comment's "prices are never cached"
  // was false for NAV). Inject a visible stale banner into the saved
  // copy; if it cannot be marked, fall through to the offline shell
  // rather than show unmarked stale prices.
  const stale = async (m) => {
      if (!m) return caches.match("/offline");
      try {
        const html = await m.text();
        const banner = '<div role="alert" style="position:sticky;top:0;z-index:2147483647;background:#7a1f1f;color:#fff;padding:12px 16px;font:600 15px/1.5 system-ui,sans-serif;text-align:center">Offline — saved copy, prices may be outdated. · غير متصل — نسخة محفوظة، قد تكون الأسعار قديمة.</div>';
        const marked = html.replace(/<body[^>]*>/i, (t) => t + banner);
        if (marked === html) return caches.match("/offline");
        return new Response(marked, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      } catch { return caches.match("/offline"); }
  };
  if (r.mode === "navigate") e.respondWith((async () => {
    // 0315: consume the navigation-preload response when the browser
    // started one (it races worker boot); a rejected/absent preload
    // falls back to the same network fetch as before, and a network
    // failure still lands on the cached page / offline shell.
    let x = null;
    try { x = await e.preloadResponse; } catch { x = null; }
    // no-cache: revalidate before use. HTML ships max-age=0, but the old
    // stale-while-revalidate=86400 let the browser serve a previously
    // visited page's stale HTML (old inline loader) instantly and only
    // refresh in the background — the intermittent, page-specific freeze.
    if (!x) x = await fetch(r, { cache: "no-cache" });
    if (!x.ok) return x;
    const c = x.clone();
    e.waitUntil(caches.open(NAV).then(async (ch) => { await ch.put(r, c); const ks = await ch.keys(); for (let i = 0; i < ks.length - NAV_MAX; i++) await ch.delete(ks[i]); }));
    return x;
  })().catch(() => caches.match(r).then(stale)));
});
