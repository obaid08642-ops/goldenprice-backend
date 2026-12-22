// Combined 138: check-admin-notices type hardening. The guard is a build
// gate over src/data/admin-notices/*.json; poisoned shapes must FAIL
// cleanly (never a stack, never a coerced pass), normal notices pass.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-admin-notices.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const recent = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const base = () => ({
  cur: "EGP", date: recent, kgPerUnit: 100,
  label: "Official wheat procurement price",
  publisherType: "official",
  quote: "The official procurement price is 2500 pounds per ardeb this season.",
  season: "2026 season", src: "Ministry of Supply (official notice)",
  unit: "quintal", url: "https://www.msit.gov.eg/notice", value: 2500,
});

function run(data, { fx = { rates: { EGP: 50 } }, file = "wheat-EG.json", dirAsFile = false, fxRaw = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "adm138-"));
  fs.mkdirSync(path.join(dir, "src/data"), { recursive: true });
  if (dirAsFile) fs.writeFileSync(path.join(dir, "src/data/admin-notices"), "x");
  else {
    fs.mkdirSync(path.join(dir, "src/data/admin-notices"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src/data/admin-notices", file),
      typeof data === "string" ? data : JSON.stringify(data));
  }
  const fxPath = path.join(dir, "fx.json");
  fs.writeFileSync(fxPath, fxRaw ?? JSON.stringify(fx));
  const r = spawnSync(process.execPath, [guard], { cwd: dir, encoding: "utf8", env: { ...process.env, FX_JSON: fxPath } });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data, opts) => {
  const r = run(data, opts);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-admin-notices/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(base()); ok("normal passes", r.status === 0 && /OK \(1 notices\)/.test(r.out), r.out); }
{ const d = base(); d.valueMax = 2600; d.quote += " The upper bound is 2600 pounds.";
  const r = run(d); ok("valueMax passes", r.status === 0, r.out); }
{ const d = base(); d.unit = "litre"; d.kgPerUnit = null;
  const r = run(d); ok("litre null kg passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never stack / coerced pass.
cleanFail("json null", "null");
cleanFail("json array", "[]");
cleanFail("json invalid", "{oops");
{ const d = base(); d.url = ["https://www.msit.gov.eg/notice"]; cleanFail("url array", d); }
{ const d = base(); d.url = "https://"; cleanFail("url no host", d); }
{ const d = base(); d.url = "https://exa mple.gov.eg/notice"; cleanFail("url space in host", d); }
{ const d = base(); d.src = ["Ministry of Supply"]; cleanFail("src array", d); }
{ const d = base(); d.src = "   "; cleanFail("src whitespace", d); }
{ const d = base(); d.label = { x: 1 }; cleanFail("label object", d); }
{ const d = base(); d.season = ["2026 season"]; cleanFail("season array", d); }
{ const d = base(); d.unit = "constructor"; d.kgPerUnit = null; cleanFail("unit prototype", d); }
{ const d = base(); d.unit = ["quintal"]; cleanFail("unit array", d); }
{ const d = base(); d.kgPerUnit = "100"; cleanFail("kgPerUnit string", d); }
{ const d = base(); d.date = [recent]; cleanFail("date array", d); }
{ const d = base(); d.cur = ["EGP"]; cleanFail("cur array", d); }
{ const d = base(); d.value = "2500"; cleanFail("value string", d); }
{ const d = base(); d.valueMax = "2600"; d.quote += " The upper bound is 2600 pounds."; cleanFail("valueMax string", d); }
cleanFail("slug prototype", base(), { file: "constructor-EG.json" });
cleanFail("fx null", base(), { fxRaw: "null" });
cleanFail("fx rate string", base(), { fx: { rates: { EGP: "50" } } });
cleanFail("fx invalid json", base(), { fxRaw: "{oops" });
cleanFail("dir is file", base(), { dirAsFile: true });

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
