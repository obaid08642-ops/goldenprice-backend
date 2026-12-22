// Combined 139: check-retail type hardening. The guard is a build gate
// over src/data/retail/<CC>.json; poisoned shapes must FAIL cleanly
// (never a coerced pass), normal retail files pass unchanged.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-retail.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const recent = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const src = (n) => ({ url: `https://www.example${n}.gov.eg/tariff`, what: "official tariff", quote: "The official tariff rate applies to gold jewelry imports." });
const metal = () => ({
  vatJewelryPct: 14, vatBullionPct: 0, importDutyPct: 5,
  makingPct: { typical: 10, min: 5, max: 20 },
  usedGoldDiscountPct: null,
  barPremiumPct: { "1g": 20, "10g": 10, "100g": 5 },
  barBuybackDiscountPct: { typical: 2 },
});
const base = () => ({
  country: "EG", tier: 1, verifiedAt: recent, confidence: "high",
  sources: [src(1), src(2), src(3)],
  gold: metal(), silver: metal(), notes: "checked",
});

function run(data, cc = "EG") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ret139-"));
  fs.mkdirSync(path.join(dir, "src/data/retail"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/data/retail/EG.json"),
    typeof data === "string" ? data : JSON.stringify(data));
  const r = spawnSync(process.execPath, [guard, cc], { cwd: dir, encoding: "utf8" });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data, cc) => {
  const r = run(data, cc);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-retail/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(base()); ok("normal passes", r.status === 0 && /EG: OK/.test(r.out), r.out); }
{ const d = base(); d.sources[0].url = "https://customs.gov.bz/CHAPTER 71 PEARLS.pdf";
  const r = run(d); ok("space in url path passes", r.status === 0, r.out); }
{ const d = base(); d.tier = 2; d.sources = [src(1)]; d.gold.barPremiumPct = {}; d.silver.barPremiumPct = {};
  const r = run(d); ok("tier2 one source passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never coerced pass.
cleanFail("cc traversal", base(), "../retail/EG");
cleanFail("cc lowercase", base(), "eg");
{ const d = base(); d.sources[0] = ["https://www.example1.gov.eg/tariff"]; cleanFail("source array", d); }
{ const d = base(); d.sources[0].url = ["https://www.example1.gov.eg/tariff"]; cleanFail("url array", d); }
{ const d = base(); d.sources[0].url = "https://"; cleanFail("url no host", d); }
{ const d = base(); d.sources[0].url = "https://exa mple.gov.eg/tariff"; cleanFail("url space in host", d); }
{ const d = base(); d.sources[0].what = ["official tariff"]; cleanFail("what array", d); }
{ const d = base(); d.sources[0].what = "   "; cleanFail("what whitespace", d); }
{ const d = base(); d.sources[0].quote = " ".repeat(30); cleanFail("quote whitespace", d); }
{ const d = base(); d.gold.barPremiumPct = [20, 10]; cleanFail("barPremium array", d); }
{ const d = base(); d.gold.makingPct = { typical: null, min: 5, max: 20 }; cleanFail("making typical null", d); }
{ const d = base(); d.gold.makingPct = { typical: 10, min: 20, max: 5 }; cleanFail("making min>max", d); }
{ const d = base(); d.gold.makingPct = { typical: 25, min: 5, max: 20 }; cleanFail("making typical>max", d); }
{ const d = base(); d.gold.barBuybackDiscountPct = { typical: null }; cleanFail("buyback typical null", d); }
{ const d = base(); d.gold.barBuybackDiscountPct = [{ typical: 2 }]; cleanFail("buyback array", d); }
{ const d = base(); d.notes = "   "; const r = run(d); ok("notes whitespace passes or fails cleanly", r.status === 0 || r.status === 1, r.out); }

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
