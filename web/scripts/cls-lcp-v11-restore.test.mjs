// v11 restore gate (2026-12-23): #777 shipped global.css from a stale
// snapshot, silently dropping merged fixes. Pin both halves: the v11
// definite adslot height AND everything it dropped (script fonts,
// geo never-collapse reserve, ticker gap, prefers-contrast).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(process.env.CSS_PATH || join(here, "../src/styles/global.css"), "utf8");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };
ok(css.includes("text-align:center;height:calc(var(--adh,90px) + 40px)"), "v11 definite adslot height");
ok(css.includes("@media(max-width:1023px){.adslot{height:calc(var(--adhm,50px) + 40px)}"), "v11 definite mobile adslot height");
for (const s of [":lang(ka){font-family:\"Noto Sans Georgian\"", ":lang(he){font-family:\"Noto Sans Hebrew\"",
  ":lang(th){font-family:\"Noto Sans Thai\"", ":lang(zh-tw){font-family:\"Noto Sans TC\"",
  ":lang(bal),:lang(ckb),:lang(fa),:lang(ps),:lang(sd),:lang(ur)",
  "@media (prefers-contrast:more)", ".geo{display:none;position:static;", ".geo.info{display:none}", ".geo.show{display:flex}", ".geo.gone{display:none}",
  ".tk a.tk-i{display:inline-flex;align-items:center;gap:6px"]) ok(css.includes(s), `restored: ${s.slice(0, 48)}`);
ok(!css.includes(".geo{height:112px"), "geo empty-band reserve returned");
{
  const geoRules = [...css.matchAll(/\.geo(?:\.[a-z]+)?\{([^}]*)\}/g)].map((m) => m[1]);
  ok(geoRules.length >= 3 && !geoRules.some((r) => /(?:^|;)\s*(?:position\s*:\s*(?!static\b)[a-z-]+|top|bottom|left|right|inset(?:-[a-z]+)?|z-index|transform|translate|rotate|scale)\s*:/.test(r)),
    "geo overlay/pinning geometry returned");
}
if (fail) { console.error(`cls-lcp-v11-restore: ${fail} FAIL`); process.exit(1); }
console.log("cls-lcp-v11-restore: OK");
