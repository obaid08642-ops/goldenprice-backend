// Combined 137: check-disclosures type hardening. The guard is a build
// gate over disclosures.json; poisoned shapes must FAIL cleanly (never a
// stack, never a coerced pass), and the normal disclosure must pass.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-disclosures.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const isoDaysAgo = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const base = () => ({
  AR: { fx: {
    body: "Argentina has legal securities-derived dollar rates obtained through a registered broker, and the headline rate on this page is the official rate.",
    date: isoDaysAgo(3),
    figures: [{ cur: "ARS", label: "Dólar MEP (close)", value: 1658.8 }],
    quote: "El dólar MEP cerró a $1.658,80 y la brecha con el dólar oficial es de 2.1% en la jornada.",
    src: "Ámbito Financiero (close)",
    url: "https://www.ambito.com/finanzas/dolar-hoy",
  } },
});

function run(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "disc137-"));
  fs.mkdirSync(path.join(dir, "src/data"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/data/disclosures.json"), typeof data === "string" ? data : JSON.stringify(data));
  const r = spawnSync(process.execPath, [guard], { cwd: dir, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data) => {
  const r = run(data);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|at .*check-disclosures/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(base()); ok("normal passes", r.status === 0 && /OK \(1 disclosures\)/.test(r.out), r.out); }
{ const d = base(); delete d.AR.fx.figures; const r = run(d); ok("no figures passes", r.status === 0, r.out); }
{ const d = base(); d.AR.fx.date = isoDaysAgo(900); d.AR.fx.historical = true; delete d.AR.fx.figures;
  const r = run(d); ok("historical:true old passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never stack / coerced pass.
{ const d = base(); d.AR.fx.figures = "1658.8"; cleanFail("figures string", d); }
{ const d = base(); d.AR.fx.figures = { value: 1658.8 }; cleanFail("figures object", d); }
{ const d = base(); d.AR.fx.figures = [null]; cleanFail("figure null", d); }
{ const d = base(); d.AR.fx.figures[0].value = "1658.8"; cleanFail("figure value string", d); }
{ const d = base(); d.AR.fx.figures[0].value = true; cleanFail("figure value boolean", d); }
{ const d = base(); d.AR.fx.figures[0].label = { x: 1 }; cleanFail("figure label object", d); }
{ const d = base(); d.AR.fx.figures[0].cur = ["ARS"]; cleanFail("figure cur array", d); }
{ const d = base(); d.AR.fx.date = isoDaysAgo(900); d.AR.fx.historical = "false"; delete d.AR.fx.figures;
  cleanFail("historical string false", d); }
{ const d = base(); d.AR.fx.body = Array(70).fill("word"); cleanFail("body array", d); }
{ const d = base(); d.AR.fx.url = ["https://www.ambito.com/finanzas/dolar-hoy"]; cleanFail("url array", d); }
{ const d = base(); d.AR.fx.src = ["Ámbito Financiero"]; cleanFail("src array", d); }
{ const d = base(); d.AR.fx.src = "   "; cleanFail("src whitespace", d); }
{ const d = base(); d.AR.fx.quote = " ".repeat(30); cleanFail("quote whitespace", d); }
{ const d = base(); d.AR.fx.url = "https://"; cleanFail("url no host", d); }
{ const d = base(); d.AR.fx.url = "https://exa mple.com/page"; cleanFail("url space host", d); }
{ const d = base(); d.AR.fx.body += " The parallel rate is 1658.80 ars today."; cleanFail("body live figure lowercase", d); }
cleanFail("top-level array", []);
cleanFail("kinds array", { AR: [] });
cleanFail("entry array", { AR: { fx: [] } });
cleanFail("invalid json", "{not json");

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
