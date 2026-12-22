// Contain v6 regression: NO element may ever be pinned fixed by contain().
// Live defect 2026-12-22 13:17-13:20 Riyadh (after v5 publish, Egypt gold):
// markets table still a fixed transparent layer over the page and the
// TradingView partner card fixed over the app bar; header no longer pinned.
// Root: v2-v5 pinning judged a node by its DESCENDANTS (creative() = any
// cross-origin img/iframe or external link below it) plus attribute-flip
// refix() on the whole subtree, so any first-party container holding an
// external link (partner CTA / chart credit) or cross-origin media could
// be pinned whole when anyone mutated its class/style — whack-a-mole
// exemptions (v4 markets, v5 header/partner-card) kept missing the next
// ancestor. v6 removes pinning entirely; contain() only strips inline
// geometry from body/html (push-down margin), which cannot pin content.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
const start = ads.indexOf("function contain(){if(window.__rpContain");
assert.ok(start >= 0, "contain() not found");
const end = ads.indexOf("\nfunction guardSlot", start);
const src = ads.slice(start, end).replace(/\\\\/g, "\\");

function el(tag, cls = "", id = "") {
  const e = {
    tagName: tag, className: cls, id, nodeType: 1, children: [],
    parentElement: null, __pos: "static",
    style: { _v: {}, setProperty(k, v) { this._v[k] = v; }, getPropertyValue(k) { return this._v[k] || ""; }, removeProperty(k) { delete this._v[k]; } },
    getAttribute() { return null; },
    setAttribute() {},
    appendChild(c) { c.parentElement = e; e.children.push(c); return c; },
    remove() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
  };
  return e;
}

function runContain() {
  const body = el("BODY"); body.parentElement = null;
  const html = el("HTML");
  let cb = null;
  class MO { constructor(f) { cb = f; } observe() {} }
  const window = { MutationObserver: MO };
  const document = { body, documentElement: html, createElement: (t) => el(t.toUpperCase()) };
  const getComputedStyle = (n) => ({ position: n.__pos || "static" });
  const location = { hostname: "radarprice.org", href: "https://radarprice.org/ar/eg/gold/" };
  new Function("window", "document", "MutationObserver", "getComputedStyle", "location",
    src + "; contain();")(window, document, MO, getComputedStyle, location);
  return { body, html, fire: (ms) => cb(ms) };
}

// 1) LIVE CASE: first-party section holding #markets + partner external
//    link, class/style mutated (flash/reveal/network) — must NOT pin.
{
  const { body, fire } = runContain();
  const main = el("MAIN"); main.parentElement = body;
  const sec = el("SECTION", "card"); sec.parentElement = main;
  const markets = el("DIV", "", "markets"); markets.parentElement = sec;
  const link = el("A"); link.href = "https://www.tradingview.com/"; link.hostname = "www.tradingview.com";
  sec.querySelector = (s) => (s === "a[href]" ? link : null);
  sec.querySelectorAll = () => [];
  fire([{ type: "attributes", target: sec }]);
  assert.notEqual(sec.style._v.position, "fixed", "markets section pinned by refix");
  assert.equal(sec.children.length, 0, "close button injected into first-party section");
  console.log("ok markets+partner section attribute flip not pinned");
}
// 2) LIVE CASE: .partner-slot wrapper (card inside, external CTA) mutated.
{
  const { body, fire } = runContain();
  const main = el("MAIN"); main.parentElement = body;
  const slot = el("DIV", "partner-slot"); slot.parentElement = main;
  const card = el("DIV", "partner-card partner-small"); card.parentElement = slot;
  const link = el("A"); link.href = "https://www.tradingview.com/x"; link.hostname = "www.tradingview.com";
  slot.querySelector = (s) => (s === "a[href]" ? link : null);
  fire([{ type: "attributes", target: slot }]);
  fire([{ type: "childList", addedNodes: [card] }]);
  assert.notEqual(slot.style._v.position, "fixed", "partner-slot pinned");
  assert.notEqual(card.style._v.position, "fixed", "partner-card pinned");
  console.log("ok partner slot/card not pinned");
}
// 3) Late first-party repaint nodes inside #markets: never pinned.
{
  const { body, fire } = runContain();
  const markets = el("DIV", "", "markets"); markets.parentElement = body;
  const row = el("DIV", "mrow"); row.parentElement = markets;
  const img = el("IMG"); img.getAttribute = () => "https://cdn.example.net/x.png";
  row.querySelectorAll = () => [img];
  fire([{ type: "childList", addedNodes: [row] }]);
  assert.notEqual(row.style._v.position, "fixed", "markets repaint row pinned");
  console.log("ok markets repaint not pinned");
}
// 4) External body-level injection: NOT pinned either (v6 trade-off —
//    reserved slots + collapse rules carry CLS; pinning broke the page).
{
  const { body, fire } = runContain();
  const ad = el("DIV", "push"); ad.parentElement = body;
  const img = el("IMG"); img.getAttribute = () => "https://cdn.example.net/x.png";
  ad.querySelectorAll = () => [img];
  fire([{ type: "childList", addedNodes: [ad] }]);
  assert.notEqual(ad.style._v.position, "fixed", "external injection pinned in v6");
  console.log("ok external injection not pinned (pinning removed)");
}
// 5) Header scroll class toggle: not pinned (v5 case stays fixed).
{
  const { body, fire } = runContain();
  const header = el("HEADER", "hd hd-hide"); header.parentElement = body; header.__pos = "sticky";
  fire([{ type: "attributes", target: header }]);
  assert.notEqual(header.style._v.position, "fixed", "header pinned");
  console.log("ok header not pinned");
}
// 6) Push-down defence kept: inline geometry on body/html is stripped.
{
  const { body, html, fire } = runContain();
  body.style.setProperty("margin-top", "150px");
  html.style.setProperty("transform", "translateY(150px)");
  fire([{ type: "attributes", target: body }]);
  fire([{ type: "attributes", target: html }]);
  assert.equal(body.style.getPropertyValue("margin-top"), "", "body push-down margin not stripped");
  assert.equal(html.style.getPropertyValue("transform"), "", "html push-down transform not stripped");
  console.log("ok body/html push-down geometry stripped");
}
console.log("contain-v6-no-pin: all pass");
