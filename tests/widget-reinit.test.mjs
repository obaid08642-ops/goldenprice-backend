// widget.js responsive + re-init contract (audit 2026-12-25).
// Extracts the client script served by GET /widget.js from ../server.js
// WITHOUT executing server.js, then runs only that snippet in a vm
// against a minimal fake DOM (no network, no Node APIs exposed).
// Negative gate was proven locally against pre-fix main e9a76867:
// fixed 300px width, no RadarPriceWidget.init, dynamic elements left
// uninitialised, script re-inclusion double-initialised.

import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

function extractWidgetScript(path) {
  const src = readFileSync(path, "utf8");
  const m = src.match(/app\.get\("\/widget\.js"[\s\S]*?`([\s\S]*?)`\)/);
  assert.ok(m, `widget.js script string not found in ${path}`);
  return m[1];
}

// ---------- minimal fake DOM ----------
function matches(el, selector) {
  if (selector === "[data-gp-widget]") return el.hasAttribute("data-gp-widget");
  if (selector === "iframe[data-gp-widget-frame]")
    return el.tagName === "IFRAME" && el.hasAttribute("data-gp-widget-frame");
  return el.tagName === selector.toUpperCase();
}

class FakeEl {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.attrs = new Map();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.connected = false;
  }
  hasAttribute(k) { return this.attrs.has(k); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) {
    this.attrs.set(k, String(v));
    if (this.connected) this.ownerDocument._notify({ type: "attributes", target: this, attributeName: k, addedNodes: [] });
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    const mark = (n) => { n.connected = this.connected; n.children.forEach(mark); };
    mark(child);
    if (this.connected)
      this.ownerDocument._notify({ type: "childList", target: this, addedNodes: [child] });
    return child;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (matches(c, selector)) out.push(c); walk(c); });
    walk(this);
    // NodeList-like: the widget script calls .forEach on the result.
    out.forEach = Array.prototype.forEach.bind(out);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

class FakeDocument {
  constructor({ readyState = "complete", scriptSrc = "https://radarprice.org/widget.js" } = {}) {
    this.readyState = readyState;
    this.currentScript = { src: scriptSrc };
    this._observers = [];
    this._listeners = {};
    this.documentElement = new FakeEl("html", this);
    this.documentElement.connected = true;
    this.body = new FakeEl("body", this);
    this.documentElement.appendChild(this.body);
  }
  createElement(tag) { return new FakeEl(tag, this); }
  querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  fire(type) { (this._listeners[type] || []).forEach((fn) => fn()); }
  _notify(mutation) {
    for (const obs of this._observers) {
      if (mutation.type === "attributes" && obs.options.attributeFilter &&
          !obs.options.attributeFilter.includes(mutation.attributeName)) continue;
      obs.cb([mutation]);
    }
  }
}

function loadWidget(script, docOpts) {
  const document = new FakeDocument(docOpts);
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; }
    observe(target, options) { this.options = options || {}; document._observers.push(this); }
    disconnect() {}
  }
  const sandbox = {
    document,
    location: { origin: "https://host-site.example" },
    MutationObserver: FakeMutationObserver,
    URL, URLSearchParams, console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const run = () => vm.runInContext(script, sandbox, { filename: "widget.js" });
  return { document, sandbox, run };
}

function widgetEl(document, attrs) {
  const el = document.createElement("div");
  for (const [k, v] of Object.entries(attrs)) el.attrs.set(k, v); // pre-connect: no mutation
  return el;
}
const iframes = (el) => el.children.filter((c) => c.tagName === "IFRAME");

// ---------- positive gate: stage ----------
const stageScript = extractWidgetScript(new URL("../server.js", import.meta.url));
let passed = 0;
const ok = (name) => { passed++; console.log(`  ok - ${name}`); };


{
  const { document, sandbox, run } = loadWidget(stageScript);
  const el = widgetEl(document, {
    "data-gp-widget": "GOLD", "data-variant": "gold-gram",
    "data-cc": "EG", "data-lang": "ar", "data-karat": "21",
  });
  document.body.appendChild(el);
  run();
  assert.equal(iframes(el).length, 1);
  const f = iframes(el)[0];
  // Backward compat: same embed URL, attributes and defaults as before.
  assert.equal(f.src, "https://radarprice.org/embed/GOLD?variant=gold-gram&cc=EG&lang=ar&karat=21");
  assert.equal(String(f.width), "300");
  assert.equal(String(f.height), "118");
  assert.equal(f.loading, "lazy");
  assert.equal(f.title, "GOLD price");
  assert.equal(f.style.border, "0");
  assert.equal(f.style.borderRadius, "12px");
  ok("static element + existing embed attributes unchanged");

  // Responsive: shrinks with container, aspect preserved, never wider than card.
  assert.equal(f.style.maxWidth, "100%");
  assert.equal(f.style.height, "auto");
  assert.equal(f.style.aspectRatio, "300 / 118");
  ok("iframe responsive (max-width:100%, height:auto, aspect-ratio 300/118)");

  // Idempotent: repeated init() + re-including the script add nothing.
  assert.equal(typeof sandbox.window.RadarPriceWidget.init, "function");
  sandbox.window.RadarPriceWidget.init();
  sandbox.window.RadarPriceWidget.init(document.body);
  run(); // second <script> inclusion
  assert.equal(iframes(el).length, 1);
  ok("idempotent (init xN + script re-inclusion = still 1 iframe)");

  // Dynamic: element added after load is initialised by MutationObserver.
  const dyn = widgetEl(document, { "data-gp-widget": "btc" });
  document.body.appendChild(dyn);
  assert.equal(iframes(dyn).length, 1);
  assert.equal(iframes(dyn)[0].src, "https://radarprice.org/embed/BTC");
  ok("dynamically added [data-gp-widget] auto-initialised (observer)");

  // Dynamic nested: widget inside a newly added wrapper subtree.
  const wrap = document.createElement("section");
  const nested = widgetEl(document, { "data-gp-widget": "" });
  wrap.appendChild(nested);
  document.body.appendChild(wrap);
  assert.equal(iframes(nested).length, 1);
  assert.equal(iframes(nested)[0].src, "https://radarprice.org/embed/GOLD"); // empty -> GOLD default
  ok("nested dynamic widget initialised; empty symbol defaults to GOLD");

  // Dynamic attribute: existing element gains data-gp-widget later.
  const late = document.createElement("div");
  document.body.appendChild(late);
  assert.equal(iframes(late).length, 0);
  late.setAttribute("data-gp-widget", "SILVER");
  assert.equal(iframes(late).length, 1);
  assert.equal(iframes(late)[0].src, "https://radarprice.org/embed/SILVER");
  ok("element gaining data-gp-widget attribute initialised");

  // Manual init(root): detached subtree the observer cannot see.
  const detached = widgetEl(document, { "data-gp-widget": "EURUSD" });
  assert.equal(iframes(detached).length, 0);
  sandbox.window.RadarPriceWidget.init(detached);
  assert.equal(iframes(detached).length, 1);
  sandbox.window.RadarPriceWidget.init(detached);
  assert.equal(iframes(detached).length, 1);
  ok("window.RadarPriceWidget.init(root) works and stays idempotent");

  // Host cleared the container: explicit init() re-creates exactly one.
  el.children = [];
  sandbox.window.RadarPriceWidget.init();
  assert.equal(iframes(el).length, 1);
  ok("manual init() re-creates iframe after container cleared");
}
{
  // Script in <head> before body parsed: DOMContentLoaded path, no doubles.
  const { document, run } = loadWidget(stageScript, { readyState: "loading" });
  run();
  const el = widgetEl(document, { "data-gp-widget": "GOLD" });
  document.body.appendChild(el); // observer catches it even before DCL
  document.fire("DOMContentLoaded");
  assert.equal(iframes(el).length, 1);
  ok("readyState=loading: element still initialised exactly once");
}

console.log(`widget-reinit: ${passed} checks passed`);
