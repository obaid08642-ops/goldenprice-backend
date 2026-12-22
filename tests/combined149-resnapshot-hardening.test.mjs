// Combined 149: resnapshot-fallback.mjs structural hardening. The tool
// rewrites api.ts source, so decoy anchors, unparseable existing entries,
// unbounded/invalid live bodies and zero-formatting rates must FAIL
// cleanly with nothing written; the normal rewrite is unchanged.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = process.env.RESNAPSHOT_SCRIPT ||
  fileURLToPath(new URL("../web/scripts/resnapshot-fallback.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const CODES = ["USD","EUR","GBP","SAR","AED","EGP","TRY","INR","CNY","JPY","RUB","BRL","KWD","QAR","BHD","OMR","JOD","IQD","MAD","DZD","TND","CAD","AUD","UAH"];
const liveRates = Object.fromEntries(CODES.map((c, i) => [c, c === "EUR" ? 0.9 : 1 + i / 10]));
const apiTs = (over = {}) => [
  over.before ?? "// header",
  `export const FALLBACK_AS_OF = "2026-01-01";`,
  "const FALLBACK: Data = {",
  "  live: false,",
  `  rates: { ${over.rates ?? CODES.map((c) => `${c}: 1`).join(", ")} },`,
  "  items: {},",
  "};",
  over.after ?? "// tail",
  "",
].join("\n");

let serverBody = () => JSON.stringify({ rates: liveRates });
const server = http.createServer((req, res) => {
  const body = serverBody();
  res.writeHead(200, { "content-type": "application/json" });
  res.end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}/api/rates`;

function run({ api = apiTs(), body, args = [], url = baseUrl, missingApi = false } = {}) {
  return new Promise((resolve) => {
    serverBody = body ?? (() => JSON.stringify({ rates: liveRates }));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "resnap149-"));
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src/lib"), { recursive: true });
    fs.copyFileSync(script, path.join(dir, "scripts/resnapshot-fallback.mjs"));
    const apiPath = path.join(dir, "src/lib/api.ts");
    if (!missingApi) fs.writeFileSync(apiPath, api);
    const child = spawn("node", ["scripts/resnapshot-fallback.mjs", ...args],
      { cwd: dir, env: { ...process.env, FALLBACK_RATES_URL: url } });
    let out = "";
    child.stdout.on("data", (x) => { out += x; });
    child.stderr.on("data", (x) => { out += x; });
    child.on("close", (code) => resolve({
      code, out,
      after: fs.existsSync(apiPath) ? fs.readFileSync(apiPath, "utf8") : null,
      tmpLeft: fs.readdirSync(path.join(dir, "src/lib")).filter((f) => f.includes(".tmp")),
    }));
  });
}
const cleanFail = (r, api) => r.code === 1 && !/^\s+at /m.test(r.out) && r.after === api && r.tmpLeft.length === 0;

// Normal rewrite: rates + stamp only, order preserved, tail untouched.
{
  const api = apiTs();
  const r = await run({ api });
  ok("normal rewrite exits 0", r.code === 0, r.out);
  ok("normal rewrite writes live EUR", r.after.includes("EUR: 0.9"));
  ok("normal rewrite bumps stamp to today", r.after.includes(`FALLBACK_AS_OF = "${new Date().toISOString().slice(0, 10)}"`));
  ok("normal rewrite keeps tail", r.after.endsWith("// tail\n"));
  ok("no tmp left", r.tmpLeft.length === 0);
}
// Dry run writes nothing.
{
  const api = apiTs();
  const r = await run({ api, args: ["--dry-run"] });
  ok("dry run exits 0, writes nothing", r.code === 0 && r.after === api, r.out);
}
// Missing api.ts: clean FAIL, no stack.
{
  const r = await run({ missingApi: true });
  ok("missing api.ts clean fail", r.code === 1 && !/^\s+at /m.test(r.out), r.out);
}
// Decoy stamp in a comment before the real one: only anchored counts,
// decoy untouched, real stamp bumped.
{
  const api = apiTs({ before: '// FALLBACK_AS_OF = "1999-01-01" mentioned in comment' });
  const r = await run({ api });
  ok("comment decoy ignored", r.code === 0 && r.after.includes('// FALLBACK_AS_OF = "1999-01-01"') &&
     r.after.includes(`export const FALLBACK_AS_OF = "${new Date().toISOString().slice(0, 10)}"`), r.out);
}
// Duplicate anchored stamp / FALLBACK: refuse.
{
  const api = apiTs({ after: 'export const FALLBACK_AS_OF = "2026-02-02";' });
  ok("duplicate stamp refused", cleanFail(await run({ api }), api));
  const api2 = apiTs({ after: "const FALLBACK: Data = {\n};" });
  ok("duplicate FALLBACK refused", cleanFail(await run({ api: api2 }), api2));
}
// Unparseable existing entries are not silently dropped.
for (const [name, rates] of [
  ["spread entry", `${CODES.map((c) => `${c}: 1`).join(", ")}, ...EXTRA`],
  ["lowercase code", `${CODES.map((c) => `${c}: 1`).join(", ")}, xxx: 2`],
  ["quoted key", `${CODES.map((c) => `${c}: 1`).join(", ")}, "XXX": 2`],
  ["garbage entry", `${CODES.map((c) => `${c}: 1`).join(", ")}, XXX: abc`],
  ["duplicate code", `${CODES.map((c) => `${c}: 1`).join(", ")}, EUR: 2`],
]) {
  const api = apiTs({ rates });
  ok(`${name} refused`, cleanFail(await run({ api }), api));
}
// Live body problems: nothing written.
{
  const api = apiTs();
  ok("oversized live body refused", cleanFail(await run({ api, body: () => JSON.stringify({ rates: liveRates, pad: "x".repeat(2 * 1024 * 1024) }) }), api));
  ok("EUR string refused", cleanFail(await run({ api, body: () => JSON.stringify({ rates: { ...liveRates, EUR: "0.9" } }) }), api));
  ok("rates array refused", cleanFail(await run({ api, body: () => JSON.stringify({ rates: [1, 2] }) }), api));
  const { GBP, ...noGbp } = liveRates;
  ok("missing live code refused", cleanFail(await run({ api, body: () => JSON.stringify({ rates: noGbp }) }), api));
  ok("huge live rate refused", cleanFail(await run({ api, body: () => JSON.stringify({ rates: { ...liveRates, IQD: 1e12 } }) }), api));
  ok("non-JSON live body refused", cleanFail(await run({ api, body: () => "not json" }), api));
}
// Small rate formats non-zero instead of 0.
{
  const r = await run({ body: () => JSON.stringify({ rates: { ...liveRates, KWD: 0.00004 } }) });
  ok("small rate stays non-zero", r.code === 0 && r.after.includes("KWD: 0.00004"), r.out);
}
// URL / argument discipline.
{
  const api = apiTs();
  ok("http non-loopback refused", cleanFail(await run({ api, url: "http://example.com/api/rates" }), api));
  ok("credential URL refused", cleanFail(await run({ api, url: "https://user:pass@example.com/api/rates" }), api));
  ok("unknown arg refused", cleanFail(await run({ api, args: ["--force"] }), api));
}

server.close();
console.log(`combined149 resnapshot-hardening: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
