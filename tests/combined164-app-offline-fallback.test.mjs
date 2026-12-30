// Package 164: the Capacitor shell's bundled offline fallback
// (app/www/index.html) was a bare English paragraph — no viewport (so it
// rendered zoomed-out desktop-width on phones), no retry affordance, and
// no Arabic for the site's primary audience, unlike the web offline.html
// standard. Pin the fixed contract: viewport + safe-area, bilingual
// ar/en copy, a no-JS retry anchor to the live site the shell loads
// (capacitor.config.ts server.url), 48px touch target, and zero external
// resources or inline handlers (it must render fully offline; the one
// inline auto-reconnect script is pinned below).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("../app/www/index.html", import.meta.url), "utf8");
const config = readFileSync(new URL("../app/capacitor.config.ts", import.meta.url), "utf8");

let pass = 0;
const ok = (cond, name) => { assert.ok(cond, name); pass++; };

ok(html.startsWith("<!doctype html>"), "doctype first");
ok(/<meta name="viewport" content="width=device-width, initial-scale=1/.test(html), "viewport");
ok(html.includes("viewport-fit=cover") && html.includes("safe-area-inset"), "safe-area");
ok(html.includes('lang="ar"') && html.includes("رادار الأسعار"), "arabic copy");
ok(html.includes("direction: rtl"), "arabic rtl");
ok(html.includes("You are offline"), "english copy");
// Retry target must equal the shell's live server.url — never stale prices.
const serverUrl = config.match(/server:\s*\{\s*url:\s*"([^"]+)"/)?.[1];
ok(serverUrl === "https://radarprice.org", "server.url read from config");
ok(html.includes(`href="${serverUrl}/"`), "retry anchor to live site");
ok(/min-height:\s*48px/.test(html) && /min-width:\s*48px/.test(html), "48px touch target");
ok(html.includes(":focus-visible"), "focus visible");
// Auto-reconnect script (2026-12-26) is inline-only: no src, no fetch,
// online listener + bounded poll, anchor above remains the no-JS path.
ok(!/<script[^>]+src=/i.test(html), "no external script");
ok(html.includes('addEventListener("online"'), "auto-reconnect on online event");
ok(!/fetch\(|XMLHttpRequest/.test(html), "offline page makes no network calls itself");
ok(!/\son\w+\s*=/i.test(html), "no inline handlers");
// Fully offline: the only absolute URL allowed is the retry anchor itself.
const urls = [...html.matchAll(/https?:\/\/[^"'\s)]+/g)].map((m) => m[0]);
ok(urls.length >= 1 && urls.every((u) => u === `${serverUrl}/`), "only URL anywhere is the live-site retry target");
ok(!/<link|<img|<iframe/i.test(html), "no external tags");

console.log(`combined164-app-offline-fallback: ${pass}/${pass} pass`);
