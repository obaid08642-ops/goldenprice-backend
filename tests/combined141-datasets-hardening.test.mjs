// Combined 141: check-datasets type hardening. The guard is a build
// gate over src/data/staples/ + src/data/construction/; poisoned
// shapes must FAIL cleanly (never a coerced pass, never an uncaught
// stack), normal rows pass unchanged.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-datasets.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const recent = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const row = (value, unit) => ({
  value, unit, date: recent,
  url: "https://www.example.gov.eg/prices",
  src: "Ministry of Supply",
  quote: `The official published price is ${value} per unit today.`,
});
const staples = () => ({ cur: "USD", items: { sugar: row(2, "kg") } });
const construction = () => ({ cur: "USD", items: { cement: row(10, "bag50kg") } });

function run(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "datasets141-"));
  for (const [kind, data] of [["staples", opts.staples ?? staples()], ["construction", opts.construction ?? construction()]]) {
    if (opts["no_" + kind]) continue;
    fs.mkdirSync(path.join(dir, "src/data", kind), { recursive: true });
    if (opts[kind + "_dirfile"]) { fs.mkdirSync(path.join(dir, "src/data", kind, "EG.json")); continue; }
    fs.writeFileSync(path.join(dir, "src/data", kind, "EG.json"),
      typeof data === "string" ? data : JSON.stringify(data));
  }
  const fxPath = path.join(dir, "fx.json");
  fs.writeFileSync(fxPath, typeof opts.fx === "string" ? opts.fx : JSON.stringify(opts.fx ?? { rates: { USD: 1, EUR: 0.9 } }));
  const r = spawnSync(process.execPath, [guard], { cwd: dir, encoding: "utf8", env: { ...process.env, FX_JSON: fxPath } });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, opts) => {
  const r = run(opts);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-datasets/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(); ok("normal passes", r.status === 0 && /OK \(2 figures\)/.test(r.out), r.out); }
{ const s = staples(); s.cur = "EUR"; s.items.sugar.value = 1.8;
  s.items.sugar.quote = "The official published price is 1.8 per unit today.";
  const r = run({ staples: s }); ok("eur passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never coerced pass, never stack.
cleanFail("staples malformed", { staples: "{nope" });
cleanFail("staples null", { staples: "null" });
cleanFail("staples array", { staples: "[]" });
cleanFail("construction dir missing", { no_construction: true });
cleanFail("staples file is dir", { staples_dirfile: true });
cleanFail("fx malformed", { fx: "{nope" });
cleanFail("fx no rates", { fx: {} });
cleanFail("fx rates array", { fx: { rates: [1] } });
{ const s = staples(); s.cur = ["USD"]; cleanFail("cur array", { staples: s }); }
{ const s = staples(); s.cur = "EUR"; cleanFail("fx rate string", { staples: s, fx: { rates: { EUR: "0.9" } } }); }
{ const s = staples(); s.cur = "EUR"; cleanFail("fx rate boolean", { staples: s, fx: { rates: { EUR: true } } }); }
{ const s = staples(); s.items = []; cleanFail("items array", { staples: s }); }
{ const s = staples(); s.items.sugar = ["x"]; cleanFail("row array", { staples: s }); }
{ const s = staples(); s.items.constructor = row(2, "kg"); cleanFail("item prototype", { staples: s }); }
{ const s = staples(); s.items.sugar.url = ["https://www.example.gov.eg/prices"]; cleanFail("url array", { staples: s }); }
{ const s = staples(); s.items.sugar.url = "https://"; cleanFail("url no host", { staples: s }); }
{ const s = staples(); s.items.sugar.url = "https://exa mple.gov.eg/prices"; cleanFail("url space in host", { staples: s }); }
{ const s = staples(); s.items.sugar.src = ["Ministry of Supply"]; cleanFail("src array", { staples: s }); }
{ const s = staples(); s.items.sugar.src = {}; cleanFail("src object", { staples: s }); }
{ const s = staples(); s.items.sugar.src = "   "; cleanFail("src whitespace", { staples: s }); }
{ const s = staples(); s.items.sugar.quote = " ".repeat(30) + "2"; cleanFail("quote whitespace padded", { staples: s }); }

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
