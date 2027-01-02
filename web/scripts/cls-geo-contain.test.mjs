// CLS apex 2026-12-23 regression test (geo reserve collapse +
// contain v7 relocation). Pure node, no deps:
//   node scripts/cls-geo-contain.test.mjs
// CLS_TEST_ROOT overrides the web/ root for negative fixtures
// (point it at a pre-fix tree: this test must fail there).
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = process.env.CLS_TEST_ROOT
  ? new URL(`file://${process.env.CLS_TEST_ROOT}/`)
  : new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
let fail = 0;
const ok = (cond, msg) => { if (!cond) { console.error(`FAIL ${msg}`); fail++; } };

const css = read("src/styles/global.css");
const live = read("src/scripts/live.ts");
const ads = read("src/lib/ads.ts");

// Geo 2026-12-24: suggestion-only fixed bottom card, no reserve.
ok(css.includes(".geo.gone{display:none}"), ".geo.gone missing");
ok(css.includes(".geo.info{display:none}"), ".geo.info must stay hidden (no empty band)");
ok(css.includes(".geo.show{display:flex}"), ".geo.show missing");
ok(/\.geo\{[^}]*position:fixed/.test(css) && /\.geo\{[^}]*bottom:/.test(css), ".geo must be fixed bottom");
ok(!/\.geo\{[^}]*top:/.test(css), ".geo must never be top-anchored");
ok(!css.includes(".geo{height:112px"), "geo 112px reserve returned");
ok(live.includes("const geoHide") && !live.includes("geoInfo"), "live.ts geoHide missing / geoInfo returned");
ok(live.includes('classList.add("gone")'), "live.ts dismiss/hide must use .gone");
// Owner 2026-12-25: X close button = full refusal (same handler as No).
const assetPage = read("src/components/AssetPage.astro");
ok(assetPage.includes('id="geo-x"') && assetPage.includes('aria-label={t(lang, "dismiss")}'), "geo X button / translated aria-label missing");
ok(live.includes("const geoDismiss") && live.includes('$("geo-no")!.onclick = geoDismiss') && live.includes("geoX.onclick = geoDismiss"), "geo X must share the No refusal handler");
ok(live.includes('localStorage.setItem("geo-dismissed", JSON.stringify({ cc: boot.cc, loc: found.code }))'), "geo dismissal must be scoped to (page, IP) pair");
// Owner report 2026-12-26: pref/dismissal must not suppress the IP
// suggestion from every country forever.
ok(!live.includes('localStorage.getItem("geo-dismissed") || localStorage.getItem("pref")'), "global pref/dismissal suppression returned");
ok(live.includes("if (prefCc === found.code)"), "pref must suppress only when saved choice is the IP country");
ok(live.includes("d.loc === found.code && d.cc === boot.cc"), "dismissal must match the refused (page, IP) pair");
ok(!assetPage.includes('!localStorage.getItem("geo-dismissed")'), "trace prefetch must not skip returning visitors");
ok(/\.geo \.geo-x\{[^}]*min-width:48px[^}]*min-height:48px/.test(css), "geo X touch target must be >=48px");

// Contain v7: relocation only, pinning stays banned, loader parses.
for (const banned of ["2147483000", "__rpPinned", "__rpClose", "function pin(n)", "function refix(n)", "function creative(n)"])
  ok(!ads.includes(banned), `pinning returned: ${banned}`);
const m = ads.match(/const AD_LOADER_RAW = `([\s\S]*?)`;/);
ok(!!m, "AD_LOADER_RAW template not found");
let emitted = "";
if (m) {
  emitted = Function("return `" + m[1].replace(/\$\{[^}]*\}/g, "0") + "`")().replace(/\/\*[\s\S]*?\*\//g, "");
  try { new Function(emitted); } catch (e) { ok(false, `emitted loader does not parse: ${e.message}`); }
}
ok(emitted.includes("function relocate(n)"), "contain v7 relocate missing from emitted loader");
ok(!/position\s*=\s*["']fixed["']/.test(emitted), "loader must never set position:fixed");

// Behaviour: run contain() against a fake DOM and drive its
// MutationObserver callback with the injection shapes that matter.
{
  const containSrc = emitted.slice(emitted.indexOf("function contain()"), emitted.indexOf("\nfunction guardSlot"));
  ok(containSrc.length > 100, "contain() extraction failed");
  const mk = (tag, opts = {}) => ({
    nodeType: 1, tagName: tag, id: opts.id || "", className: opts.cls || "",
    offsetHeight: opts.h ?? 0, parentNode: null, children: [],
    attrs: {}, style: { getPropertyValue: () => "", removeProperty: () => {} },
    src: opts.src || "", href: opts.href || "",
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild(n) { n.parentNode = this; this.children.push(n); return n; },
    closest(sel) { let cur = this; while (cur) { for (const q of sel.split(",")) {
      if (q.startsWith(".") && (cur.className || "").split(" ").includes(q.slice(1))) return cur;
      if (q.startsWith("#") && cur.id === q.slice(1)) return cur; } cur = cur.parentNode; } return null; },
    querySelectorAll() { return opts.kids || []; },
    getBoundingClientRect() { return { top: opts.top ?? 0 }; },
  });
  const body = mk("BODY"); const main = mk("MAIN", { id: "main", cls: "m" });
  // Initial first-party section (present before contain starts):
  // late foreign-link content painted inside it must never relocate it.
  const initSec = mk("SECTION", { h: 400, kids: [mk("A", { href: "https://www.tradingview.com/" })] });
  main.appendChild(initSec);
  const slot = mk("DIV", { cls: "adslot", h: 290, top: 2000 });
  body.appendChild(main);
  let moCb = null, roCb = null, loadCb = null;
  const ctx = {
    window: { innerHeight: 940 },
    document: {
      body, documentElement: mk("HTML"),
      getElementById: (id) => (id === "main" ? main : null),
      querySelectorAll: (sel) => (sel === ".adslot" ? [slot] : []),
      addEventListener: (ev, cb) => { if (ev === "load") loadCb = cb; },
    },
    MutationObserver: class { constructor(cb) { moCb = cb; } observe() {} },
    ResizeObserver: class { constructor(cb) { roCb = cb; } observe() {} },
    getComputedStyle: (n) => ({ position: n.__pos || "static" }),
    location: { protocol: "https:", host: "radarprice.org" },
    console,
  };
  ctx.window.__rpContain = 0; ctx.window.MutationObserver = ctx.MutationObserver;
  ctx.window.ResizeObserver = ctx.ResizeObserver;
  vm.createContext(ctx);
  vm.runInContext(containSrc + "\ncontain();", ctx);
  ok(typeof moCb === "function", "contain() did not register a MutationObserver");
  const added = (parent, node) => { node.parentNode = parent; if (moCb) moCb([{ type: "childList", target: parent, addedNodes: [node] }]); };

  // Sized foreign in-flow injection at body start -> reserved slot.
  const inj = mk("DIV", { h: 250, kids: [mk("IFRAME", { src: "https://ads.example/x" })] });
  added(body, inj);
  ok(inj.parentNode === slot, "foreign in-flow injection must relocate into the reserved slot");
  ok(slot.getAttribute("data-ad-filled") === "1", "host slot must be marked filled");

  // First-party container with a foreign link -> never touched.
  const card = mk("SECTION", { cls: "card", h: 400, kids: [mk("A", { href: "https://www.tradingview.com/" })] });
  added(main, card);
  ok(card.parentNode === main, "first-party card must never be relocated");

  // Fixed foreign format -> left exactly as the network placed it.
  const fixed = mk("DIV", { h: 100, kids: [mk("IFRAME", { src: "https://ads.example/y" })] });
  fixed.__pos = "fixed";
  added(body, fixed);
  ok(fixed.parentNode === body, "fixed foreign format must be untouched");

  // 0x0 tag iframe -> untouched (must not block a slot).
  const tag = mk("IFRAME", { h: 0, src: "https://www.googletagmanager.com/x" });
  added(body, tag);
  ok(tag.parentNode === body, "0-height tag iframe must be untouched");

  // v8 wrapper-then-fill: empty wrapper inserted first (untouched),
  // foreign iframe appended inside it a beat later -> whole wrapper
  // relocates into the reserved slot before the filled layout paints.
  delete slot.attrs["data-ad-filled"];
  const wrapKids = [];
  const wrap = mk("DIV", { h: 0, kids: wrapKids });
  added(body, wrap);
  ok(wrap.parentNode === body, "empty wrapper must be untouched at insertion");
  wrap.offsetHeight = 250;
  const frame = mk("IFRAME", { src: "https://ads.example/z" });
  wrapKids.push(frame); frame.parentNode = wrap;
  if (moCb) moCb([{ type: "childList", target: wrap, addedNodes: [frame] }]);
  ok(wrap.parentNode === slot, "wrapper filled later must relocate into the reserved slot");

  // v10: text/CSS banner (foreign link, no media) inside a plain
  // initial section relocates - the documented v9 escape, matching
  // fill-dependent desktop CLS variance (.167-.403 after #773).
  delete slot.attrs["data-ad-filled"];
  const late = mk("DIV", { h: 200, kids: [mk("A", { href: "https://ads.example/click" })] });
  added(initSec, late);
  ok(late.parentNode === slot, "text banner with foreign link must relocate (v10)");
  ok(initSec.parentNode === main, "initial section itself must never be relocated (v10)");

  // v10 exempt: foreign-link rows inside a first-party .card stay.
  const cardSec = mk("SECTION", { cls: "card", h: 400 });
  main.appendChild(cardSec);
  const row = mk("DIV", { h: 60, kids: [mk("A", { href: "https://www.tradingview.com/" })] });
  added(cardSec, row);
  ok(row.parentNode === cardSec, "foreign-link row inside .card must never be relocated");

  // v11 (2027-01-01): cross-host dropdown rows are first-party chrome.
  // On world most language/country rows carry absolute apex hrefs;
  // contain() must never steal them into an adslot (menus emptied).
  delete slot.attrs["data-ad-filled"];
  const ddPanel = mk("DIV", { cls: "dd-p", h: 400 });
  main.appendChild(ddPanel);
  const ddRow = mk("A", { cls: "dd-i", h: 48, href: "https://radarprice.org/ar/eg/gold/" });
  added(ddPanel, ddRow);
  ok(ddRow.parentNode === ddPanel, "cross-host dropdown row must stay in its panel (v11)");
  ok(slot.getAttribute("data-ad-filled") !== "1", "dropdown row must not mark an adslot filled (v11)");
  const bnav = mk("NAV", { cls: "bnav", h: 56 });
  body.appendChild(bnav);
  const bnavLink = mk("A", { h: 48, href: "https://radarprice.org/ar/eg/" });
  added(bnav, bnavLink);
  ok(bnavLink.parentNode === bnav, "cross-host bottom-nav link must stay in the nav (v11)");


  // v9 (a): foreign MEDIA banner inserted INSIDE an initial section
  // (not a direct body/#main child) must relocate; v8 exempted it
  // forever via rootOf->initial.
  delete slot.attrs["data-ad-filled"];
  const inSec = mk("DIV", { h: 250, kids: [mk("IFRAME", { src: "https://ads.example/insec" })] });
  added(initSec, inSec);
  ok(inSec.parentNode === slot, "in-section foreign media injection must relocate into the reserved slot");
  ok(initSec.parentNode === main, "initial section itself must never be relocated");

  // v9 (a2): protocol-relative media URL is foreign too.
  delete slot.attrs["data-ad-filled"];
  const protoRel = mk("DIV", { h: 90, kids: [mk("IMG", { src: "//ads.example/banner.png" })] });
  added(initSec, protoRel);
  ok(protoRel.parentNode === slot, "protocol-relative foreign media must relocate");

  // v9 (b): growth with no DOM mutation - wrapper inserted at 0px
  // with a foreign img, img load expands it; ResizeObserver/load
  // re-judge must relocate before the grown layout paints.
  delete slot.attrs["data-ad-filled"];
  const grow = mk("DIV", { h: 0, kids: [mk("IMG", { src: "https://ads.example/grow.png" })] });
  added(body, grow);
  ok(grow.parentNode === body, "0px wrapper untouched at insertion (v9)");
  grow.offsetHeight = 250;
  if (roCb) roCb([{ target: grow }]);
  ok(grow.parentNode === slot, "load-grown wrapper must relocate on ResizeObserver re-judge");

  // v9 (b2): hidden removal is observed and re-judged.
  delete slot.attrs["data-ad-filled"];
  const hid = mk("DIV", { h: 0, kids: [mk("IFRAME", { src: "https://ads.example/hid" })] });
  added(body, hid);
  hid.offsetHeight = 120;
  if (moCb) moCb([{ type: "attributes", target: hid, attributeName: "hidden" }]);
  ok(hid.parentNode === slot, "hidden-removal growth must relocate");

  // v9 exempt: foreign media inside #brief (daily video) untouched.
  const brief = mk("SECTION", { id: "brief", cls: "card", h: 400 });
  main.appendChild(brief);
  const vid = mk("DIV", { h: 300, kids: [mk("IFRAME", { src: "https://www.youtube.com/embed/x" })] });
  added(brief, vid);
  ok(vid.parentNode === brief, "brief video media must never be relocated");

  // Same-origin sized node -> untouched.
  const own = mk("DIV", { h: 120, kids: [mk("IMG", { src: "https://radarprice.org/icons3d/gold.webp" })] });
  added(main, own);
  ok(own.parentNode === main, "same-origin node must be untouched");
}

// Partner slot reserve: card fills reserved space, empty reserve
// collapses only below the viewport.
{
  const partner = read("src/components/PartnerCard.astro");
  // Exact height + overflow (not min-height): the reserve must neither
  // grow when the card fills it nor shrink when empty — a min-height
  // reserve still lets a taller card push content down (CLS).
  ok(partner.includes('.partner-slot[data-partner-slot="primary"] { min-height: 140px; }'),
     "partner primary exact reserve missing");
  ok(partner.includes('.partner-slot[data-partner-slot="secondary"] { min-height: 88px; }'),
     "partner secondary exact reserve missing");
  ok(partner.includes('.partner-slot[data-partner-slot="primary"] { min-height: 210px; }'),
     "partner primary mobile exact reserve missing");
  ok(!/data-tpl-disclosure=\{tpl\.disclosure\} hidden/.test(partner),
     "partner slot must ship reserved, not hidden");
  ok(/const collapseEmpty = \(el\) => \{\s*el\.hidden = true;/.test(partner),
     "partner empty reserve collapses on verdict (P0 blank box)");
}


// 2026-12-24 owner device: info state must not render at all
ok(!css.includes(".geo.info{visibility:visible"), ".geo.info visible band returned");
if (fail) { console.error(`cls-geo-contain: ${fail} failure(s)`); process.exit(1); }
console.log("cls-geo-contain OK");
