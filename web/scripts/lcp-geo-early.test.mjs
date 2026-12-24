// LCP/CLS v11 gate (2026-12-23, two PSI runs after v10: apex CLSd
// 0.167 stable, world 0.403/0.201, LCPm world 5.3/5.5 stable):
// 1) geo bar is the largest painted element but shipped empty/hidden
//    and filled by deferred modules (Astro splits Base scripts around
//    the AssetPage module), so its first paint was LCP seconds in.
//    It must ship server-rendered (show info + country/currency text).
// 2) .adslot reserve was min-height only: creative max-height:100%
//    resolves against an auto height as none, so a taller-than-reserve
//    fill grew the slot in-viewport and shifted everything below
//    (desktop CLS). Reserve must be a definite height.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(process.env.PAGE_PATH || join(here, "../src/components/AssetPage.astro"), "utf8");
const css = readFileSync(process.env.CSS_PATH || join(here, "../src/styles/global.css"), "utf8");
let fail = 0;
const ok = (cond, msg) => { if (!cond) { console.error("FAIL", msg); fail++; } };

ok(page.includes('<div class="geo show info" id="geo" data-cc={country.code}>'),
  "geo card ships hidden-info until mismatch proven");
ok(css.includes(".geo.info{display:none}") && css.includes(".geo.show{display:flex}"),
  "geo card hidden by default, shown only on mismatch");
ok(css.includes(".geo{display:none;position:static;"),
  "geo card must be in-flow position:static, never an overlay");
{
  const geoRules = [...css.matchAll(/\.geo(?:\.[a-z]+)?\{([^}]*)\}/g)].map((m) => m[1]);
  ok(geoRules.length >= 3 && !geoRules.some((r) => /(?:^|;)\s*(?:position\s*:\s*(?!static\b)[a-z-]+|top|bottom|left|right|inset(?:-[a-z]+)?|z-index|transform|translate|rotate|scale)\s*:/.test(r)),
    "geo overlay/pinning geometry returned");
}
ok(css.includes("text-align:center;height:calc(var(--adh,90px) + 40px)"), "adslot definite desktop height reserve");
ok(css.includes("@media(max-width:1023px){.adslot{height:calc(var(--adhm,50px) + 40px)}"), "adslot definite mobile height reserve");
ok(!css.includes("text-align:center;min-height:calc(var(--adh"), "adslot min-height reserve returned (taller fill grows slot)");

if (fail) { console.error(`lcp-geo-early: ${fail} FAIL`); process.exit(1); }
console.log("lcp-geo-early: OK");
