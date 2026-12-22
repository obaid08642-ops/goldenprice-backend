// Contain v5 regression: refix() must never pin first-party landmarks.
// Live defect 2026-12-22 (post-publish visual verify, 390px Egypt gold):
// <header class="hd"> toggles hd-hide on scroll; as a top-level node it
// passed every refix() gate and was pinned fixed at the bottom with a
// close button over the app bar. External injection must still pin.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const ads = readFileSync(new URL("../web/src/lib/ads.ts", import.meta.url), "utf8");
const start = ads.indexOf("function contain(){if(window.__rpContain");
assert.ok(start >= 0, "contain() not found");
const end = ads.indexOf("\nfunction guardSlot", start);
const src = ads.slice(start, end).replace(/\\\\/g, "\\"); // loader is a template string in ads.ts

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
  const document = {
    body, documentElement: html,
    createElement: (t) => el(t.toUpperCase()),
  };
  const MutationObserver = MO;
  const getComputedStyle = (n) => ({ position: n.__pos || "static" });
  const location = { hostname: "radarprice.org", href: "https://radarprice.org/ar/eg/gold/" };
  new Function("window", "document", "MutationObserver", "getComputedStyle", "location",
    src + "; contain();")(window, document, MutationObserver, getComputedStyle, location);
  return { body, fire: (ms) => cb(ms) };
}

// 1) header class toggle (hd-hide on scroll) must NOT pin
{
  const { body, fire } = runContain();
  const header = el("HEADER", "hd"); header.parentElement = body; header.__pos = "sticky";
  header.className = "hd hd-hide";
  fire([{ type: "attributes", target: header }]);
  assert.notEqual(header.style._v.position, "fixed", "header pinned by refix");
  console.log("ok header class toggle not pinned");
}
// 2) top-level first-party div attribute flip, no creative: not pinned
{
  const { body, fire } = runContain();
  const geo = el("DIV", "geo show", "geo"); geo.parentElement = body;
  fire([{ type: "attributes", target: geo }]);
  assert.notEqual(geo.style._v.position, "fixed", "#geo pinned by refix");
  const plain = el("DIV", "wrap"); plain.parentElement = body;
  fire([{ type: "attributes", target: plain }]);
  assert.notEqual(plain.style._v.position, "fixed", "plain top div pinned by refix");
  console.log("ok top-level non-creative attribute flips not pinned");
}
// 3) external in-flow injection at body level still pinned + close button
{
  const { body, fire } = runContain();
  const ad = el("DIV", "push"); ad.parentElement = body;
  const img = el("IMG"); img.getAttribute = () => "https://cdn.example.net/x.png";
  ad.querySelectorAll = () => [img];
  fire([{ type: "childList", addedNodes: [ad] }]);
  assert.equal(ad.style._v.position, "fixed", "external injection not pinned");
  assert.equal(ad.children.length, 1, "pinned creative lost close button");
  console.log("ok external injection pinned with close button");
}
// 4) seen fixed overlay flipped in-flow is re-pinned (v3 behaviour kept)
{
  const { body, fire } = runContain();
  const ad = el("DIV", "push"); ad.parentElement = body; ad.__pos = "fixed";
  fire([{ type: "childList", addedNodes: [ad] }]);
  assert.notEqual(ad.style._v.position, "fixed", "already-fixed overlay touched");
  ad.__pos = "static";
  fire([{ type: "attributes", target: ad }]);
  assert.equal(ad.style._v.position, "fixed", "flipped overlay not re-pinned");
  console.log("ok seen overlay flip re-pinned");
}
// 5) first-party PartnerCard (external CTA link) inserted late: not pinned
{
  const { body, fire } = runContain();
  const card = el("DIV", "partner-card partner-small"); card.parentElement = body;
  fire([{ type: "childList", addedNodes: [card] }]);
  assert.notEqual(card.style._v.position, "fixed", "partner-card pinned");
  console.log("ok partner-card not pinned");
}
console.log("contain-v5-header: all pass");
