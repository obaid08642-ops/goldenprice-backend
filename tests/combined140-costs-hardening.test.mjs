// Combined 140: check-costs type hardening. The guard is a build gate
// over src/data/costs-manual.json + costs-extra/; poisoned shapes must
// FAIL cleanly (never a coerced pass, never an uncaught stack), normal
// rows pass unchanged.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-costs.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const recent = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const fuel = () => ({
  petrol95: 1.5, diesel: 1.4, lpg: null, kerosene: null, cur: "USD",
  url: "https://www.example.gov.eg/fuel-prices", src: "Ministry of Energy",
  quote: "The official petrol price is 1.5 and diesel is 1.4 per litre today.",
  date: recent,
});
const base = () => ({ EG: { fuel: fuel() } });

function run(data, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cost140-"));
  fs.mkdirSync(path.join(dir, "src/data/costs-extra"), { recursive: true });
  // Guard also validates costs keys against published country codes and
  // costs.json aggregates; fixture both so the normal path can pass.
  fs.writeFileSync(path.join(dir, "src/data/countries.ts"),
    'export const COUNTRIES = [{ code: "EG" }, { code: "SA" }];\n');
  fs.writeFileSync(path.join(dir, "src/data/costs.json"), "{}");
  fs.mkdirSync(path.join(dir, "src/pages/[lang]/[country]"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/pages/[lang]/[country]/costs.astro"),
    'const siteRoot = absLangUrl(lang, "");\nlicense: `${siteRoot}/${lang}/terms/`\n');
  if (!opts.noManual) fs.writeFileSync(path.join(dir, "src/data/costs-manual.json"),
    typeof data === "string" ? data : JSON.stringify(data));
  if (opts.extra !== undefined) fs.writeFileSync(path.join(dir, "src/data/costs-extra/SA.json"),
    typeof opts.extra === "string" ? opts.extra : JSON.stringify(opts.extra));
  const fxPath = path.join(dir, "fx.json");
  fs.writeFileSync(fxPath, typeof opts.fx === "string" ? opts.fx : JSON.stringify(opts.fx ?? { rates: { EUR: 0.9 } }));
  const r = spawnSync(process.execPath, [guard], { cwd: dir, encoding: "utf8", env: { ...process.env, FX_JSON: fxPath } });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data, opts) => {
  const r = run(data, opts);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-costs/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(base()); ok("normal passes", r.status === 0 && /OK \(1 countries\)/.test(r.out), r.out); }
{ const d = base(); d.EG.fuel.url = "https://www.example.gov.eg/RATE SCHEDULES.pdf";
  const r = run(d); ok("space in url path passes", r.status === 0, r.out); }
{ const d = base(); d.EG.electricity = { kwh: 0.2, cur: "USD", url: "https://www.example.gov.eg/tariff",
    src: "Electricity Authority", quote: "The residential tariff is 0.2 per kilowatt hour.", date: recent };
  const r = run(d); ok("electricity passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never coerced pass.
cleanFail("manual malformed", "{nope");
cleanFail("manual null", "null");
cleanFail("manual array", "[]");
cleanFail("entry null", { EG: null });
cleanFail("row string", { EG: { fuel: "x" } });
cleanFail("extra malformed", base(), { extra: "{nope" });
cleanFail("fx malformed", base(), { fx: "{nope" });
cleanFail("fx no rates", base(), { fx: {} });
{ const d = base(); d.EG.fuel.url = ["https://www.example.gov.eg/fuel-prices"]; cleanFail("url array", d); }
{ const d = base(); d.EG.fuel.url = "https://"; cleanFail("url no host", d); }
{ const d = base(); d.EG.fuel.url = "https://exa mple.gov.eg/x"; cleanFail("url space in host", d); }
{ const d = base(); d.EG.fuel.src = ["Ministry of Energy"]; cleanFail("src array", d); }
{ const d = base(); d.EG.fuel.src = "   "; cleanFail("src whitespace", d); }
{ const d = base(); d.EG.fuel.quote = ["The official petrol price is 1.5 and diesel is 1.4 per litre."]; cleanFail("quote array", d); }
{ const d = base(); d.EG.fuel.quote = " ".repeat(30) + "1.5 1.4"; cleanFail("quote whitespace padded", d); }
{ const d = base(); d.EG.fuel.petrol95 = "1.5"; cleanFail("petrol95 string", d); }
{ const d = base(); d.EG.fuel.diesel = true; cleanFail("diesel boolean", d); }
{ const d = base(); d.EG.fuel.cur = ["USD"]; cleanFail("cur array", d); }
{ const d = base(); d.EG.fuel.cur = "constructor"; cleanFail("cur prototype", d); }
{ const d = base(); d.EG.fuel.date = [recent]; cleanFail("date array", d); }
{ const d = base(); d.EG.lpg_cylinder = { price: 10, kg: "12.5", cur: "USD",
    url: "https://www.example.gov.eg/lpg", src: "Ministry of Energy",
    quote: "The 12.5 kg cylinder price is 10 as published today.", date: recent };
  cleanFail("kg string", d); }

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
