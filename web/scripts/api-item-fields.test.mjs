// Unknown overview-item fields guard (audit 2026-12-24).
// 106 bounded the item-key count and 109 bounded the known string
// fields, but each surviving item kept every other field the payload
// shipped: a malformed/compromised overview carrying a megabyte junk
// field per catalog item was retained whole by the live poll's delta
// merge for the session, and perf kept arbitrary extra keys the same
// way. The contract is the OverviewItem shape plus `unit` (shipped on
// every live item); anything else must be dropped at the same gate
// (sanitizeItemKeys) every sanitizer already passes through, and the
// kept `unit` string must itself be bounded.
// Run: node web/scripts/api-item-fields.test.mjs [path-to-api.ts]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "lib", "api.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const setOf = (name) => {
  const m = src.match(new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`));
  return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : null;
};

// Every OverviewItem interface field (plus the live `unit`) is kept,
// and nothing beyond the contract is kept.
const iface = src.match(/export interface OverviewItem \{([^}]*)\}/);
const ifaceFields = iface
  ? [...iface[1].matchAll(/(\w+)\??:/g)].map((x) => x[1])
  : [];
const itemFields = setOf("ITEM_FIELDS");
check("OverviewItem interface parsed", ifaceFields.length >= 20);
check("ITEM_FIELDS exists", itemFields !== null);
check(
  "ITEM_FIELDS = interface fields + unit, no extras",
  itemFields !== null &&
    [...itemFields].sort().join(",") ===
      [...new Set([...ifaceFields, "unit"])].sort().join(","),
);
check(
  "PERF_FIELDS is exactly the six period changes",
  (setOf("PERF_FIELDS") || []).sort().join(",") === "d30,d7,d90,y1,y5,ytd",
);
check(
  "unknown item fields are deleted",
  src.includes("for (const k of Object.keys(rec)) if (!ITEM_FIELDS.has(k)) delete rec[k];"),
);
check(
  "unknown perf keys are deleted",
  src.includes("for (const k of Object.keys(pr)) if (!PERF_FIELDS.has(k)) delete pr[k];"),
);
check(
  "field stripping runs at the sanitizeItemKeys gate",
  /export function sanitizeItemKeys[\s\S]*?sanitizeItemFields\(items\);/.test(src),
);
check(
  "kept unit string is bounded",
  src.includes("/^[a-z]{1,8}$/.test(rec.unit)"),
);

if (fails) {
  console.error(`api-item-fields: ${fails} FAIL`);
  process.exit(1);
}
console.log("api-item-fields OK");
