// Post-948 full remaining audit batch (2027-01-02). Concrete items
// found by inspection/live read, owner-only items excluded
// (AdSense ids 0/29, device proof 0/2, network codes):
// 1 SW pushsubscriptionchange fetched relative /api/push/* on the site
//   origin (no such route; only /api/card is proxied) — rotated
//   web-push subscriptions were never re-registered.
// 2 Notification settings: unbounded fetches (sleeping API = hung
//   toggle), ignored subscribe-POST failure, master-on prefs failure
//   left enabled:true saved, partial stored/server prefs crashed
//   render on prefs.types/quiet.
// 3 Hilltop VAST fetch unbounded while the daily video sat paused.
// 4 Empty-ad sweep ran in hidden tabs and re-read rects of slots
//   already marked empty.
// 5 DB lookup columns without indexes (seq scans): push_alerts
//   endpoint, alerts token, native_alerts token, api_clients
//   canonical_email/email/subscription_id, webhook/invoices client.
// 6 EN home editorial possessive: "United States's gateway".
// 7 App colors off-brand: splash/status/offline #12131c seam vs the
//   #141d33 header, offline retry in unrelated green #1db954.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("sw: push resubscribe targets the API origin, version bumped", () => {
  const sw = read("web/public/sw.js");
  assert.ok(sw.includes('fetch("https://api.radarprice.org/api/push/key")'));
  assert.ok(sw.includes('fetch("https://api.radarprice.org/api/push/subscribe"'));
  assert.ok(!sw.includes('fetch("/api/push/'), "no relative /api/push fetch on site origin");
  assert.ok(sw.includes('const V = "pr-v18", NAV = "pr-nav-v18"'));
});

test("notifications: bounded fetches, subscribe checked, rollback, normalize", async () => {
  const src = read("web/src/scripts/notifications.ts");
  assert.match(src, /const fetchT = async/);
  assert.equal((src.match(/fetchT\(/g) || []).length, 4, "key+subscribe+preferences+alerts all bounded");
  assert.ok(!/await fetch\(/.test(src.replace("return await fetch(url", "")), "no unbounded fetch left");
  assert.match(src, /if \(!sr\?\.ok\) return "";/);
  assert.match(src, /if \(sub && create\) \{/, "retry re-posts subscribe (server upserts)");
  // master-on prefs failure rolls back to disabled, saved locally too
  const masterOn = src.slice(src.indexOf("if (!(await postWebPrefs()))"));
  assert.match(masterOn.slice(0, 400), /enabled: false/);
  assert.match(src, /saveNotifPrefs\(j\.prefs\);\s*\n\s*prefs = \{ \.\.\.\(readNotifPrefs\(\)/);

  // readNotifPrefs normalizes partial/corrupt stored shapes
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const { readNotifPrefs } = await import("../web/src/scripts/push.ts");
  store.set("rp_notif_prefs", JSON.stringify({ enabled: true }));
  const p = readNotifPrefs();
  assert.equal(p.enabled, true);
  assert.deepEqual(p.types, { alerts: false, daily: false, news: false });
  assert.deepEqual(p.quiet, { enabled: false, start: "22:00", end: "07:00" });
  assert.deepEqual(p.favorites, []);
  store.set("rp_notif_prefs", JSON.stringify({
    enabled: true,
    types: { alerts: true, daily: "yes", news: true },
    quiet: { enabled: true, start: "99:99", end: "06:30" },
    tzOffsetMinutes: 99999, favorites: ["GOLD", 7, "BTC"],
  }));
  const q = readNotifPrefs();
  assert.deepEqual(q.types, { alerts: true, daily: false, news: true });
  assert.deepEqual(q.quiet, { enabled: true, start: "22:00", end: "06:30" });
  assert.equal(q.tzOffsetMinutes, 840);
  assert.deepEqual(q.favorites, ["GOLD", "BTC"]);
  store.set("rp_notif_prefs", "{broken");
  assert.equal(readNotifPrefs(), null);
});

test("ads: VAST fetch bounded; sweep skips hidden + already-empty", async () => {
  const ads = await import("../web/src/lib/ads.ts");
  const html = ads.hilltopTrialHtml("vast", "en");
  assert.match(html, /AbortController/);
  assert.match(html, /setTimeout\(function\(\)\{ctl\.abort\(\)\},8000\)/);
  const base = read("web/src/layouts/Base.astro");
  assert.match(base, /var sweep=function\(\)\{if\(document\.hidden\)return;/);
  // Post-958: candidates bound to a var so the sweep can stop itself.
  assert.ok(base.includes(':not([data-ad-empty])");if(!cand.length&&sweepIv)'));
});

test("db: lookup indexes exist for token/endpoint/client columns", () => {
  const db = read("db.js");
  for (const idx of [
    "push_alerts_endpoint ON push_alerts (endpoint)",
    "alerts_token ON alerts (token)",
    "native_alerts_token_idx ON native_alerts (token)",
    "api_clients_canonical_email ON api_clients (canonical_email)",
    "api_clients_email ON api_clients (email)",
    "api_clients_subscription ON api_clients (subscription_id)",
    "webhook_alerts_client ON webhook_alerts (client_id)",
    "invoices_client ON invoices (client_id)",
  ]) assert.ok(db.includes(`CREATE INDEX IF NOT EXISTS ${idx}`), idx);
  // indexes on columns added by ALTER must come after those ALTERs
  assert.ok(db.indexOf("ADD COLUMN IF NOT EXISTS canonical_email") < db.indexOf("api_clients_canonical_email ON"));
  assert.ok(db.indexOf("ADD COLUMN IF NOT EXISTS subscription_id") < db.indexOf("api_clients_subscription ON"));
  assert.ok(db.indexOf("CREATE TABLE IF NOT EXISTS invoices") < db.indexOf("invoices_client ON"));
});

test("copy/colors: s-ending possessive; app brand navy/gold unified", () => {
  const asset = read("web/src/components/AssetPage.astro");
  assert.ok(asset.includes('${cn}${/s$/i.test(cn) ? "\'" : "\'s"} gateway'));
  assert.ok(!asset.includes("${cn}'s gateway"));
  for (const f of ["app/capacitor.config.ts", "app/www/index.html", "web/src/scripts/app-feel.ts"]) {
    const s = read(f);
    assert.ok(!s.includes("#1db954"), f);
    assert.ok(s.includes("#141d33"), f);
  }
  assert.ok(!read("app/capacitor.config.ts").includes("#12131c"));
  assert.ok(!read("app/www/index.html").includes("#12131c"));
  assert.ok(read("app/www/index.html").includes("background: #e9c766; color: #141d33;"));
});
