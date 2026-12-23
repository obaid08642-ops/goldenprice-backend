// LCP geo-early gate: the geo info line must paint from the first Base
// module (document order before AssetPage; hub module waited for it), not wait for live.ts (see Base.astro comment 2026-12-23).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const basePath = process.env.BASE_PATH || join(here, "../src/layouts/Base.astro");
const base = readFileSync(basePath, "utf8");
let fail = 0;
const ok = (cond, msg) => { if (!cond) { console.error("FAIL", msg); fail++; } };

const start = base.indexOf("// LCP 2026-12-23");
const endMark = "still fills the reserve */ }";
const end = base.indexOf(endMark, start) + endMark.length;
ok(start > 0 && base.indexOf("<header", start) > end, "early geo block before header/slot");
ok(start > 0 && end > start, "early geo block in first Base module, before header/slot/AssetPage module");
const block = start > 0 && end > start ? base.slice(start, end) : "";
ok(block.includes('document.querySelector(\'script[data-dd-json="country"]\')'), "reads on-page country JSON, no extra request");
ok(block.includes('geoEl.classList.add("show", "info")'), "paints info state (buttons hidden by .geo.info)");
ok(!block.includes("fetch("), "no fetch in early geo block");

// Behavioural: run the extracted block against a fake DOM.
function run(rows, cc, preset = "") {
  const classes = new Set();
  const geoEl = { getAttribute: () => cc, classList: { add: (...c) => c.forEach((x) => classes.add(x)) } };
  const geoTx = { textContent: preset };
  const document = {
    getElementById: (id) => (id === "geo" ? geoEl : id === "geo-text" ? geoTx : null),
    querySelector: () => ({ textContent: JSON.stringify(rows) }),
  };
  new Function("document", block.replace(/: unknown/g, ""))(document);
  return { text: geoTx.textContent, classes: [...classes].sort() };
}
const rows = [["US", "United States", "", "USD", "US Dollar", "/en/us/gold/"], ["GE", "საქართველო", "", "GEL", "ლარი", "/ka/ge/gold/"], ["EG", "Egypt", "Arab Republic of Egypt", "EGP", "Egyptian Pound", "/en/eg/gold/"]];
let r = run(rows, "GE");
ok(r.text === "საქართველო · GEL" && r.classes.join() === "info,show", `ka/ge info painted early (${r.text})`);
r = run(rows, "US");
ok(r.text === "United States · USD", `en/us info painted early (${r.text})`);
r = run(rows, "EG");
ok(r.text === "Arab Republic of Egypt · EGP", "full name wins over short name, matching geoInfo()");
r = run(rows, "XX");
ok(r.text === "" && r.classes.length === 0, "unknown country leaves reserve for live.ts");
r = run(rows, "GE", "already");
ok(r.text === "already" && r.classes.length === 0, "existing text never overwritten");

if (fail) { console.error(`lcp-geo-early: ${fail} FAIL`); process.exit(1); }
console.log("lcp-geo-early: OK");
