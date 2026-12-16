// Minimal service worker: makes the site installable and keeps the app shell available offline. Prices are never cached here (they always come from the network).
const V = "pr-v6", NAV = "pr-nav-v6", NAV_MAX = 20, SHELL = ["/favicon.svg", "/logo.svg", "/manifest.webmanifest", "/offline.html"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== NAV).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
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
    data: { url: typeof d.url === "string" && d.url.startsWith("https://radarprice.org/") ? d.url : "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if (new URL(c.url).origin === location.origin && "focus" in c) { c.focus(); if ("navigate" in c) return c.navigate(u).catch(() => {}); return undefined; } }
    return clients.openWindow(u);
  }));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/_astro/") || /\.(png|svg|ico|webp|woff2?)$/.test(u.pathname)) { e.respondWith(caches.match(r).then((m) => m || fetch(r).then((x) => { if (x.ok) { const c = x.clone(); caches.open(V).then((ch) => ch.put(r, c)); } return x; }))); return; }
  if (r.mode === "navigate") e.respondWith(fetch(r).then((x) => { if (!x.ok) return x; const c = x.clone(); caches.open(NAV).then(async (ch) => { await ch.put(r, c); const ks = await ch.keys(); for (let i = 0; i < ks.length - NAV_MAX; i++) await ch.delete(ks[i]); }); return x; }).catch(() => caches.match(r).then((m) => m || caches.match("/offline.html"))));
});
