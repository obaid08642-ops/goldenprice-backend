// Combined 145: check-fallback structural hardening. Poisoned shapes must
// FAIL cleanly (never a bypassed pass, never an uncaught stack); the normal
// snapshot passes unchanged, offline (age leg) and against a live table.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-fallback.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const today = new Date().toISOString().slice(0, 10);
const CODES = ["USD","EUR","GBP","SAR","AED","EGP","TRY","INR","CNY","JPY","RUB","BRL","KWD","QAR","BHD","OMR","JOD","IQD","MAD","DZD","TND","CAD","AUD","UAH","PKR"];
const ratesLine = (extra = "") => `rates: { ${CODES.map((c) => `${c}: 1`).join(", ")}${extra} }`;
const apiOk = (stamp = today, rates = ratesLine(), before = "") => [
  before,
  `export const FALLBACK_AS_OF = "${stamp}";`,
  "const FALLBACK: Data = {",
  "  live: false,",
  `  ${rates},`,
  "  items: {},",
  "};",
].join("\n");

function run(src, url = "http://127.0.0.1:1/rates") {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fallback145-"));
    const file = path.join(dir, "api.ts");
    if (src != null) fs.writeFileSync(file, src);
    const child = spawn(process.execPath, [guard, file], {
      env: { ...process.env, FALLBACK_RATES_URL: url },
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("close", (status) => { fs.rmSync(dir, { recursive: true, force: true }); resolve({ status, out }); });
  });
}
const cleanFail = async (name, src, url) => {
  const r = await run(src, url);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|ENOENT|at .*check-fallback/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged: offline age leg, and live table within band.
{ const r = await run(apiOk()); ok("normal offline passes", r.status === 0 && /unreachable/.test(r.out), r.out); }
{
  const live = Object.fromEntries(CODES.map((c) => [c, 1]));
  const srv = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ rates: live })); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const r = await run(apiOk(), `http://127.0.0.1:${srv.address().port}/api/rates`);
  ok("normal live passes", r.status === 0 && /within band/.test(r.out), r.out);
  srv.close();
}
// Missing file: clean FAIL, no ENOENT stack.
await cleanFail("missing api.ts", null);
// Duplicate stamp: a fresh first declaration must not hide the real one.
await cleanFail("duplicate stamp", apiOk("2020-01-01", ratesLine(), `export const FALLBACK_AS_OF = "${today}";`));
// Trailing-comment stamp before an old real stamp.
await cleanFail("comment stamp", apiOk("2020-01-01", ratesLine(), `const x = 1; // FALLBACK_AS_OF = "${today}"`));
// Stamp inside a string literal before an old real stamp.
await cleanFail("string stamp", apiOk("2020-01-01", ratesLine(), `const s = "FALLBACK_AS_OF = \\"${today}\\"";`));
// Decoy rates object between stamp and FALLBACK must not be read as the table
// (here FALLBACK itself is truncated below the floor).
await cleanFail("decoy rates", [
  `export const FALLBACK_AS_OF = "${today}";`,
  `const OTHER = { ${ratesLine()} };`,
  "const FALLBACK: Data = { live: false, rates: { USD: 1 }, items: {} };",
].join("\n"));
// Junk inside the rates object is not silently ignored.
await cleanFail("lowercase entry", apiOk(today, ratesLine(", eur: 0.9")));
await cleanFail("spread entry", apiOk(today, ratesLine(", ...OTHER_RATES")));
await cleanFail("garbage token", apiOk(today, ratesLine(", GARBAGE")));
await cleanFail("quoted key", apiOk(today, ratesLine(', "ZZZ": 2')));
await cleanFail("computed key", apiOk(today, ratesLine(", [\"ZZZ\"]: 2")));
// Oversized live body: deviation leg must not buffer it unbounded; the
// guard falls back to the age leg with the loud warning, never a stack.
{
  const big = JSON.stringify({ rates: { EUR: 1 }, pad: "x".repeat(2 * 1024 * 1024) });
  const srv = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(big); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const r = await run(apiOk(), `http://127.0.0.1:${srv.address().port}/api/rates`);
  ok("oversized live body age-leg only", r.status === 0 && /unreachable|skipped/.test(r.out) && !/within band/.test(r.out), r.out.slice(0, 200));
  srv.close();
}

console.log(`combined145 fallback-hardening: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
