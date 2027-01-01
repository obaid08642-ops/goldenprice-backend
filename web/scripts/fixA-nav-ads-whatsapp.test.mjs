// Slice A 2027-01-01: V3 bottom nav, no WhatsApp, empty-ad collapse,
// top-strip RTL marquee, sheet backdrop ownership, consent over bnav.
import assert from "node:assert";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const base = read("../src/layouts/Base.astro");
const bnav = base.slice(base.indexOf('class="bnav"'), base.indexOf("</nav>", base.indexOf('class="bnav"')));
for (const tab of ["home", "markets", "watch", "alerts", "more"]) ok(bnav.includes(`data-tab="${tab}"`), `bnav ${tab}`);
for (const gone of ["crypto", "rates", "calc", "mine"]) ok(!bnav.includes(`data-tab="${gone}"`), `bnav no ${gone}`);
ok(bnav.includes("bnavLabels(lang)"), "bnav short labels wired");
ok(read("../src/lib/bnav-labels.ts").includes("الرئيسية"), "bnav ar labels");
ok(!/whatsapp|wa\.me/i.test(base), "no whatsapp in Base");
ok(!/whatsapp|wa\.me/i.test(read("../src/data/app.ts")), "no whatsapp channel/sameAs");
ok(!read("../src/lib/p10-ui.js").includes("wa.me"), "no whatsapp share intent");
ok(base.includes("data-bnav-more") && base.includes("app hub optional"), "more wired + hub isolated");
ok(base.includes(':not([data-ad-done]):not([data-ad-assigned]):not([data-ad-deferred])') && base.includes("r.top<window.innerHeight+600"), "consent-independent ad sweep, below-fold safe");
const ads = read("../src/lib/ads.ts");
ok(ads.includes("function collapse(el,force)") && ads.includes("collapse(el,true)"), "force collapse at verdict");
const css = read("../src/styles/global.css");
ok(css.includes(".tk{direction:ltr}"), "ticker marquee LTR mechanics");
ok(css.includes("#rp-consent{bottom:calc(54px"), "consent banner above bottom nav");
ok(css.includes('.adpair:not(:has(>.adslot:not([data-ad-empty="1"]):is([data-ad-filled="1"],[data-ad-pending="1"])))'), "empty adpair collapses");
const ux = read("../src/scripts/ux-motion.ts");
ok(ux.includes("backdropTap") && !ux.includes("backdrop.onclick = onTap"), "backdrop closes open sheet only");
console.log(`fixA-nav-ads-whatsapp: ${n} assertions OK`);
