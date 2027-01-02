// Frontend/design/ads audit post-#960 (2027-01-02, code+computation, no
// browser): history template V3 shell + rail, en/developers rail parity,
// bottom-nav active tab by path (not slug), dropdown accessible names,
// consent 48px floor, home-rail centering, header icon 48px, 404 V3 drift.
import assert from "node:assert";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

const hist = read("../src/pages/[lang]/history.astro");
ok(hist.includes('<main class="m" id="main" tabindex="-1">'), "history main container");
ok(hist.includes('class="withrail"') && hist.includes('class="adrail"'), "history rail shell");
for (const s of ["mid", "feed", "rail", "rail2", "sec1", "small1", "bottom"])
  ok(hist.includes(`<AdSlot name="${s}"`), `history slot ${s}`);
ok(hist.includes('<form class="form" id="hist-form">'), "history styled form");
ok(!hist.includes("<form id="), "history no unclassed form");
ok(hist.includes('id="hist-out" dir="ltr" hidden'), "history output hidden until filled");

const dev = read("../src/pages/en/developers.astro");
ok(dev.includes('class="withrail"') && dev.includes('<AdSlot name="rail" lang="en" />')
  && dev.includes('<AdSlot name="rail2" lang="en" />'), "en/developers rail parity");
const devSlots = [...dev.matchAll(/<AdSlot name="(\w+)"/g)].map((x) => x[1]);
ok(new Set(devSlots).size === devSlots.length, "en/developers no duplicate slot names");

const base = read("../src/layouts/Base.astro");
ok(base.includes("const bnavHome = path === url(lang, country.code);"), "bnav home by path");
ok(base.includes("const bnavMarkets = !bnavHome && !bnavWatch"), "bnav markets excludes home/watch");
ok(!base.includes('on: slug === "" && !tail'), "bnav slug-empty home test gone");
ok(base.includes('aria-controls="dd-cc-panel" aria-label='), "country dropdown accessible name");
ok(base.includes('aria-controls="dd-lg-panel" aria-label='), "language dropdown accessible name");
ok(!base.includes('<a href="#" data-rp-consent-open>'), "consent link has real fallback href");

const consent = read("../src/lib/consent.ts");
ok(!consent.includes("min-height:44px"), "consent controls at 48px floor");
ok((consent.match(/width:24px;height:24px/g) || []).length === 2, "consent checkboxes 24px");

const css = read("../src/styles/global.css");
ok(css.includes("@media(min-width:1024px){.adrail.homerail{justify-content:center}}"), "home rail centred");
ok(css.includes(".hd .ic{width:48px;height:48px"), "header icon buttons 48px");

const nf = read("../src/pages/404.astro");
ok(nf.includes("min-height:58px") && nf.includes("border-bottom:2px solid var(--gold)"), "404 V3 bar");
ok(nf.includes("border-radius:16px;padding:20px 24px"), "404 V3 card");
ok(nf.includes("font-size:28px;line-height:1.25"), "404 V3 h1");
ok(!nf.includes("font-size:15px"), "404 off-scale 15px gone");

console.log(`frontend-post960: ${n} assertions OK`);
