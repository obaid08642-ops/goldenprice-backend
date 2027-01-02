// Package 156: badge.svg content-type gate through the embed proxy.
// The 0650 gate required HTML for every 200 on this mount, so the
// image badge (/embed/badge.svg -> image/svg+xml from embed-badge.js,
// flag still off) would 502 through the proxy the day the flag turns
// on — named remaining in 154/155. The allowance is exactly that
// path and exactly that type; badge.svg conversely requires SVG.
import assert from "node:assert/strict";
import { onRequest } from "../web/functions/embed/[symbol].js";

let passed = 0;
const ok = (name, cond) => { assert.ok(cond, name); passed++; };

let upstream = null;
globalThis.fetch = async () => upstream();

const req = (url, method = "GET") => ({ request: new Request(url, { method }) });
const B = "https://radarprice.org";
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120"><text>1</text></svg>';
const typed = (body, type, status = 200, headers = {}) =>
  () => new Response(status === 304 ? null : body, { status, headers: { "content-type": type, ...headers } });

// 1: the badge itself — SVG 200 on badge.svg passes byte-identical,
//    keeps the backend cache-control, gains sandbox + nosniff.
upstream = typed(SVG, "image/svg+xml; charset=utf-8", 200,
  { "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600", etag: '"abc"' });
let r = await onRequest(req(`${B}/embed/badge.svg?variant=spot&sym=GOLD`));
ok("badge svg 200", r.status === 200 && (await r.text()) === SVG);
ok("badge type kept", r.headers.get("content-type") === "image/svg+xml; charset=utf-8");
ok("badge cache kept+augmented", r.headers.get("cache-control") === "public, max-age=300, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400");
ok("badge sandbox", r.headers.get("content-security-policy") === "sandbox");
ok("badge nosniff", r.headers.get("x-content-type-options") === "nosniff");

// 2: type spellings the backend/Express can emit still pass.
for (const t of ["image/svg+xml", "IMAGE/SVG+XML;CHARSET=UTF-8", " image/svg+xml ; charset=utf-8"]) {
  upstream = typed(SVG, t);
  r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
  ok(`badge type ${t}`, r.status === 200);
}

// 3: an HTML 200 on badge.svg is a wake/error document wearing an
//    image URL — 502 no-store, never the public cache.
upstream = typed("<html>wake</html>", "text/html; charset=utf-8", 200,
  { "cache-control": "public, max-age=86400" });
r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
ok("badge html 502", r.status === 502 && r.headers.get("cache-control") === "no-store");

// 4: near-miss types on badge.svg stay rejected.
for (const t of ["image/svg", "image/svg+xml.evil", "image/png", "application/json", "text/plain", ""]) {
  upstream = typed(SVG, t);
  r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
  ok(`badge rejects ${t || "(none)"}`, r.status === 502);
}

// 5: SVG anywhere else on the mount is not the embed document.
upstream = typed(SVG, "image/svg+xml; charset=utf-8");
r = await onRequest(req(`${B}/embed/GOLD?variant=spot`));
ok("svg off badge 502", r.status === 502 && r.headers.get("cache-control") === "no-store");
upstream = typed(SVG, "image/svg+xml");
r = await onRequest(req(`${B}/embed/badge.svgx?variant=spot`));
ok("svg badge.svgx 502", r.status === 502);
upstream = typed(SVG, "image/svg+xml");
r = await onRequest(req(`${B}/embed/BADGE.SVG?variant=spot`));
ok("svg BADGE.SVG 502", r.status === 502);

// 6: the HTML document routes are unchanged, sandbox not imposed.
upstream = typed("<html>card</html>", "text/html; charset=utf-8");
r = await onRequest(req(`${B}/embed/GOLD`));
ok("html card 200", r.status === 200 && (await r.text()) === "<html>card</html>");
ok("html no sandbox imposed", r.headers.get("content-security-policy") === null);
upstream = typed("<html>badge</html>", "text/html; charset=utf-8");
r = await onRequest(req(`${B}/embed/GOLD?variant=spot&cc=EG`));
ok("html badge doc 200", r.status === 200);

// 7: non-200 keeps the error path — flag-off / payload HTML 404s on
//    badge.svg pass through as no-store errors, not gated to 502.
upstream = typed("<!doctype html><title>Not found</title>", "text/html; charset=utf-8", 404);
r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
ok("badge flag-off 404", r.status === 404 && r.headers.get("cache-control") === "no-store");

// 8: HEAD and 304 on the badge carry the pins, no body touched.
upstream = typed(SVG, "image/svg+xml; charset=utf-8");
r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`, "HEAD"));
ok("badge HEAD 200", r.status === 200 && r.headers.get("content-security-policy") === "sandbox"
  && r.headers.get("x-content-type-options") === "nosniff");
upstream = typed(null, "image/svg+xml; charset=utf-8", 304, { etag: '"abc"' });
r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
ok("badge 304", r.status === 304 && r.headers.get("content-security-policy") === "sandbox");

// 9: an upstream CSP on the badge cannot survive the sandbox pin.
upstream = typed(SVG, "image/svg+xml", 200, { "content-security-policy": "default-src *" });
r = await onRequest(req(`${B}/embed/badge.svg?variant=spot`));
ok("badge upstream csp replaced", r.headers.get("content-security-policy") === "sandbox");

console.log(`combined156 badge-svg-gate: ${passed} passed`);
