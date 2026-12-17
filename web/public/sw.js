// Minimal service worker: makes the site installable and keeps the app shell available offline. Prices are never cached here (they always come from the network).
const V = "pr-v6", NAV = "pr-nav-v6", NAV_MAX = 20, SHELL = ["/favicon.svg", "/logo.svg", "/manifest.webmanifest", "/offline.html"];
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
    body: typeof d.body === "string" ? d.body : "",
    icon: "/icon-512.png",
    badge: "/favicon-192.png",
    // 0705: both canonical hosts are legitimate push targets — this same
    // worker serves world.radarprice.org, whose languages' asset pages live
    // there, but the apex-only guard rewrote their URLs to "/" and the
    // click lost the asset page. Exact-host prefixes only, as before.
    data: { url: typeof d.url === "string" && (d.url.startsWith("https://radarprice.org/") || d.url.startsWith("https://world.radarprice.org/")) ? d.url : "/" },
  }));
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
  // 1310: the proxied Function surfaces are dynamic price/API answers,
  // never app-shell statics — but the extension branch below captured
  // the card image (/api/card/<cc>/<slug>.png) and the embed badge
  // (/embed/badge.svg) by their .png/.svg suffix, so this worker
  // cached a price image and served the stale copy first on the next
  // visit (and indefinitely offline: Cache Storage has no expiry),
  // against this file's own "prices are never cached here" rule; and
  // a navigation to /embed/<symbol>, /widget.js, /openapi.json,
  // /v1/* or /mcp landed in the NAV cache the same way, evicting real
  // pages and answering offline with a stale dynamic document. Bypass
  // every Function mount entirely (no respondWith: the browser's own
  // HTTP cache and the proxies' cache-control govern them, exactly as
  // for a client with no worker). Entries a pre-fix worker already
  // stored under these paths become unreachable; cache names are
  // unchanged, so no shell/nav eviction is forced.
  if (u.pathname === "/api/card" || u.pathname.startsWith("/api/card/") ||
      u.pathname.startsWith("/embed/") || u.pathname === "/widget.js" ||
      u.pathname === "/openapi.json" || u.pathname === "/v1" ||
      u.pathname.startsWith("/v1/") || u.pathname === "/mcp") return;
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
  if (r.mode === "navigate") e.respondWith((async () => {
    // 0315: consume the navigation-preload response when the browser
    // started one (it races worker boot); a rejected/absent preload
    // falls back to the same network fetch as before, and a network
    // failure still lands on the cached page / offline shell.
    let x = null;
    try { x = await e.preloadResponse; } catch { x = null; }
    if (!x) x = await fetch(r);
    if (!x.ok) return x;
    const c = x.clone();
    e.waitUntil(caches.open(NAV).then(async (ch) => { await ch.put(r, c); const ks = await ch.keys(); for (let i = 0; i < ks.length - NAV_MAX; i++) await ch.delete(ks[i]); }));
    return x;
  })().catch(() => caches.match(r).then((m) => m || caches.match("/offline.html"))));
});
