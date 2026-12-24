// Administered-notice unit-label contract (audit 2026-12-24).
// unitLabel() derives labels for notice units with no dictionary key
// (bag45/bag60/bushel56/bushel60) instead of leaking the raw internal
// key — but maund40, rabta830, rabta1050, bhori and loaf had no
// derivation, so the raw key printed as the unit: live
// "4,500.00 PKR per maund40" on /en/pk/wheat/ and /ur/pk/wheat/.
// The AdminNotice unit union also omitted those units (and tola),
// drifting from check-admin-notices' UNIT_KG table. Every unit the
// checker accepts must have a label path and a union member.
// Run: node web/scripts/notice-unit-labels.test.mjs [render.ts] [admin-notices.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const render = readFileSync(process.argv[2] || join(here, "..", "src", "lib", "render.ts"), "utf8");
const notices = readFileSync(process.argv[3] || join(here, "..", "src", "data", "admin-notices.ts"), "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

// Every unit in check-admin-notices' UNIT_KG table.
const UNITS = ["quintal", "ardeb", "bag45", "bag50", "bag60", "bag64", "kilo", "ton", "litre", "bushel56", "bushel60", "maund40", "rabta830", "rabta1050", "tola", "bhori", "loaf"];
const unitKey = /const UNIT_KEY[^=]*= \{([^}]*)\}/.exec(render)?.[1] ?? "";
for (const u of UNITS) {
  const labelled =
    unitKey.includes(`${u}:`) ||
    (u.startsWith("bag") && render.includes("/^bag(\\d+)$/")) ||
    (u.startsWith("bushel") && render.includes("/^bushel\\d+$/")) ||
    (u.startsWith("maund") && render.includes("/^maund(\\d+)$/")) ||
    (u.startsWith("rabta") && render.includes("/^rabta(\\d+)$/")) ||
    render.includes(`unit === "${u}"`);
  check(`unit "${u}" has a label path (no raw-key leak)`, labelled);
  check(`unit "${u}" is in the AdminNotice union`, notices.includes(`"${u}"`));
}
check("maund label spells the mass", render.includes("maund (${maund[1]} kg)"));
check("bhori label spells the mass", render.includes('"bhori (11.664 g)"'));

if (fails) {
  console.error(`notice-unit-labels: ${fails} FAIL`);
  process.exit(1);
}
console.log("notice-unit-labels OK");
