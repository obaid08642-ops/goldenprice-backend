// Combined 152: scrape-bars.mjs hardening. Pure bars() must import without
// playwright, never throw on malformed rows, never read signed/percent/
// weight cells as prices, bound counts, and parse normal dealer rows
// identically. CLI rejects non-https/credentialed/excess URLs cleanly.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const script = process.env.SCRAPEBARS_SCRIPT ||
  fileURLToPath(new URL("../web/scripts/scrape-bars.mjs", import.meta.url));
// Base revision loads playwright at import time; give it a stub so the
// negative proof measures bars() itself, not the missing dependency.
const stubDir = fs.mkdtempSync(path.join(os.tmpdir(), "scrape152-"));
const stub = path.join(stubDir, "pw.cjs");
fs.writeFileSync(stub, 'module.exports={chromium:{launch:async()=>{throw new Error("stub launch")}}};\n');
process.env.PW_PATH = stub;

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let bars;
try { ({ bars } = await import(pathToFileURL(script).href)); ok("import", typeof bars === "function"); }
catch (e) { ok("import", false, e.message); console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }

// Normal dealer rows parse identically to the base revision.
ok("normal-us-eu", eq(bars([["10 g", "1,234.56", "1.300,00"], ["1 oz", "2,650", "2,700"]]).map((r) => [r.grams, r.prices]),
  [[10, [1234.56, 1300]], [31.1035, [2650, 2700]]]));
ok("normal-tola-baht", eq(bars([["1 tola", "900"], ["1 baht", "1,200"]]).map((r) => r.grams), [11.6638, 15.244]));
ok("normal-currency-cell", eq(bars([["5 g", "AED 620", "AED 640"]])[0].prices, [620, 640]));
ok("normal-num-cells", eq(bars([["5 g", 123, 124]])[0].prices, [123, 124]));

// Signed / percent / second-weight cells are never prices.
ok("negative-not-price", eq(bars([["10 g", "-500", "600"]])[0].prices, [600]));
ok("percent-not-price", eq(bars([["10 g", "5%", "600"]])[0].prices, [600]));
ok("weight-not-price", eq(bars([["10 g", "20 g", "500"]])[0].prices, [500]));
ok("only-bad-prices-dropped", bars([["10 g", "-5", "3%"]]).length === 0);

// Weight bounds.
ok("zero-weight-dropped", bars([["0 g", "100", "110"]]).length === 0);
ok("huge-weight-dropped", bars([["9999 tola", "100"]]).length === 0);
ok("kg-bar-kept", bars([["1000 g", "130000"]]).length === 1);

// Malformed input never throws.
const safe = (fn) => { try { return fn(); } catch { return "THREW"; } };
ok("nonarray", eq(safe(() => bars("x")), []) && eq(safe(() => bars(null)), []) && eq(safe(() => bars(undefined)), []));
ok("null-row-skipped", safe(() => bars([null, ["10 g", "500"]]).length) === 1);
ok("junk-cells-skipped", safe(() => bars([[null, {}, ["10 g"], "10 g", "500"]]).length) === 1);
ok("empty", eq(bars([]), []));

// Bounds + dedupe.
ok("prices-capped", bars([["10 g", ...Array(5000).fill("100")]])[0].prices.length === 16);
ok("rows-capped", bars(Array.from({ length: 5000 }, (_, i) => ["10 g", String(100 + i)])).length === 2000);
ok("exact-dup-deduped", bars([["10 g", "500"], ["10 g", "500"]]).length === 1);
ok("distinct-kept", bars([["10 g", "500"], ["10 g", "501"]]).length === 2);
ok("huge-price-dropped", bars([["10 g", "99999999999999"]]).length === 0);

// CLI validation: clean failure, no stack, no browser launch attempted.
const cli = (args) => spawnSync(process.execPath, [script, ...args],
  { encoding: "utf8", env: { ...process.env, PW_PATH: stub }, timeout: 20000 });
for (const [name, args] of [
  ["cli-no-url", []],
  ["cli-file-url", ["file:///etc/passwd"]],
  ["cli-http-external", ["http://example.com/"]],
  ["cli-credentials", ["https://user:pass@example.com/"]],
  ["cli-too-many", Array(21).fill("https://example.com/")],
  ["cli-garbage", ["not a url"]],
]) {
  const r = cli(args);
  ok(name, r.status === 1 && /scrape-bars:/.test(r.stderr) && !/at .*\.mjs:/.test(r.stderr), `status=${r.status} err=${r.stderr.slice(0, 120)}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
