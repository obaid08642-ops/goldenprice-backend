// Combined 143: check-gold-premium type hardening. Poisoned shapes must
// FAIL cleanly (never a coerced pass, never an uncaught stack); the normal
// board row passes unchanged.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-gold-premium.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const today = new Date().toISOString().slice(0, 10);
const row = () => ({
  cur: "EGP", date: today, grams: { "24": 6845 }, buyGrams: { "24": 6000 },
  includesMaking: false, publisherType: "association",
  quote: "سجل سعر الذهب اليوم عيار 24 بمنتصف تعاملات الصاغة 6845 جنيها للبيع و6000 جنيها للشراء دون المصنعية",
  src: "شعبة الذهب والمجوهرات", term: "المصنعية", termEn: "making charge",
  url: "https://www.example-news.com/gold/today",
  range: { date: today, min: 100, max: 200, unit: "per_gram", src: "Example News",
    url: "https://www.example-news.com/gold/range",
    quote: "تتراوح تكلفة المصنعية والدمغة بين 100 و200 جنيه للجرام حسب التصميم" },
  metals: { silver: { unit: "gram", price: 90,
    quote: "سجل سعر جرام الفضة اليوم في السوق المحلية 90 جنيها للجرام الواحد" } },
  wedge: { date: today, src: "Example News", url: "https://www.example-news.com/gold/wedge",
    why: "Local board price traded above the global reference on supply pressure.",
    quote: "Local 24-karat gold exceeds its global reference price this week." },
});
const fxOk = () => ({ rates: { EGP: 50 } });

function run(data, fx = fxOk()) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gold143-"));
  fs.mkdirSync(path.join(dir, "src/data/gold-premium"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src/data/gold-premium/EG.json"),
    typeof data === "string" ? data : JSON.stringify(data));
  const fxFile = path.join(dir, "fx.json");
  fs.writeFileSync(fxFile, typeof fx === "string" ? fx : JSON.stringify(fx));
  const r = spawnSync(process.execPath, [guard], {
    cwd: dir, encoding: "utf8", env: { ...process.env, FX_JSON: fxFile },
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data, fx) => {
  const r = run(data, fx);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-gold-premium/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged.
{ const r = run(row()); ok("normal row passes", r.status === 0 && /OK \(1 countries\)/.test(r.out), r.out); }

// Poisoned shapes: clean FAIL, never coerced pass, never stack.
cleanFail("malformed json", "{nope");
cleanFail("null row", "null");
cleanFail("array row", "[]");
cleanFail("fx malformed", row(), "{nope");
cleanFail("fx null", row(), "null");
cleanFail("fx no rates", row(), {});
cleanFail("fx rates array", row(), { rates: [] });
cleanFail("fx rate string", row(), { rates: { EGP: "50" } });
cleanFail("fx rate boolean", row(), { rates: { EGP: true } });
{ const x = row(); x.url = ["https://www.example-news.com/gold/today"]; cleanFail("url array", x); }
{ const x = row(); x.url = "https://"; cleanFail("url no host", x); }
{ const x = row(); x.url = "https://exa mple.com/gold"; cleanFail("url host space", x); }
{ const x = row(); x.src = "   "; cleanFail("src whitespace", x); }
{ const x = row(); x.src = ["شعبة الذهب"]; cleanFail("src array", x); }
{ const x = row(); x.term = "   "; cleanFail("term whitespace", x); }
{ const x = row(); x.termEn = ["making charge"]; cleanFail("termEn array", x); }
{ const x = row(); x.cur = ["EGP"]; cleanFail("cur array", x); }
{ const x = row(); x.date = [today]; cleanFail("date array", x); }
{ const x = row(); x.grams = { "24": "6845" }; cleanFail("grams string", x); }
{ const x = row(); x.grams = []; cleanFail("grams array", x); }
{ const x = row(); x.buyGrams = { "24": "6000" }; cleanFail("buyGrams string", x); }
{ const x = row(); x.quote = "6845 6000" + " ".repeat(30); cleanFail("quote padded", x); }
{ const x = row(); x.range.min = "100"; x.range.max = "200"; cleanFail("range string figures", x); }
{ const x = row(); x.range.url = ["https://www.example-news.com/gold/range"]; cleanFail("range url array", x); }
{ const x = row(); x.range.src = "   "; cleanFail("range src whitespace", x); }
{ const x = row(); x.range = []; cleanFail("range array", x); }
{ const x = row(); x.metals.silver.price = "90"; cleanFail("metal price string", x); }
{ const x = row(); x.metals = []; cleanFail("metals array", x); }
{ const x = row(); x.wedge.why = " ".repeat(30) + "x"; cleanFail("wedge why padded", x); }
{ const x = row(); x.wedge.src = "   "; cleanFail("wedge src whitespace", x); }
{ const x = row(); x.wedge.url = ["https://www.example-news.com/gold/wedge"]; cleanFail("wedge url array", x); }
{ const x = row(); x.wedge = []; cleanFail("wedge array", x); }

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
