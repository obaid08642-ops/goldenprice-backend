// Combined 146: check-change-watch structural hardening. Poisoned shapes
// must FAIL cleanly (never a bypassed pass, never an uncaught stack); the
// normal registry passes unchanged.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-change-watch.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const entry = (over = {}) => ({
  cadence: "monthly", mode: "due-list", rowDate: "2026-12-01",
  lastVerified: "2026-12-01", nextDue: "2027-01-01",
  source: "Official Fuel Board", url: "https://fuel.example.gov/prices",
  ...over,
});
const autoEntry = (over = {}) => entry({
  mode: "auto",
  extract: {
    url: "https://fuel.example.gov/prices",
    petrol95: "Petrol ([0-9.]+)", diesel: "Diesel ([0-9.]+)",
    quoteSpan: "Petrol [0-9.]+ Diesel [0-9.]+",
  },
  ...over,
});
const row = { fuel: { date: "2026-12-01", petrol95: 1 } };

function run({ registry, manual, auto } = {}) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "changewatch146-"));
    fs.mkdirSync(path.join(dir, "src/data/costs-extra"), { recursive: true });
    const write = (name, v) => fs.writeFileSync(
      path.join(dir, "src/data", name), typeof v === "string" ? v : JSON.stringify(v));
    write("fuel-watch.json", registry ?? { countries: { EG: entry() } });
    write("costs-manual.json", manual ?? { EG: row });
    write("costs.json", auto ?? { fuel: {} });
    const child = spawn(process.execPath, [guard], {
      cwd: dir, env: { ...process.env, CHANGE_WATCH_TODAY: "2026-12-22" },
    });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    child.on("close", (status) => { fs.rmSync(dir, { recursive: true, force: true }); resolve({ status, out }); });
  });
}
const cleanFail = async (name, opts) => {
  const r = await run(opts);
  ok(name, r.status === 1 && !/TypeError|SyntaxError|ENOENT|at .*check-change-watch|at .*change-watch/.test(r.out),
    `status=${r.status} out=${r.out.slice(0, 240)}`);
};

// Normal paths unchanged: due-list and auto entries pass.
{ const r = await run(); ok("normal due-list passes", r.status === 0 && /OK \(1 watched/.test(r.out), r.out); }
{ const r = await run({ registry: { countries: { EG: autoEntry() } } });
  ok("normal auto passes", r.status === 0, r.out); }

// Unreadable / malformed registry: clean FAIL, no stack.
await cleanFail("malformed registry JSON", { registry: "{not json" });
await cleanFail("registry null", { registry: "null" });
await cleanFail("countries array", { registry: { countries: [entry()] } });
await cleanFail("registry entry null", { registry: { countries: { EG: null } } });
await cleanFail("data entry null", { manual: { EG: null } });
await cleanFail("auto fuel null", {
  registry: { countries: { DE: entry({ cadence: "automated", mode: "automated" }) } },
  manual: {}, auto: { fuel: null },
});

// Prototype key must not count as a registry entry (unwatched row bypass).
await cleanFail("prototype cc unwatched", { manual: { EG: row, constructor: row } });
// Country codes are two uppercase letters in both registry and data.
await cleanFail("lowercase cc", {
  registry: { countries: { eg: entry() } }, manual: { eg: row },
});

// Entry evidence fields are real strings; url is https with a dotted host.
await cleanFail("source array", { registry: { countries: { EG: entry({ source: ["Official"] }) } } });
await cleanFail("source whitespace", { registry: { countries: { EG: entry({ source: "   " }) } } });
await cleanFail("url array", { registry: { countries: { EG: entry({ url: ["https://fuel.example.gov/"] }) } } });
await cleanFail("url http", { registry: { countries: { EG: entry({ url: "http://fuel.example.gov/" }) } } });
await cleanFail("url no host", { registry: { countries: { EG: entry({ url: "https://" }) } } });

// Auto extraction contract: real https url, real string patterns.
await cleanFail("extract url array", {
  registry: { countries: { EG: autoEntry({ extract: { ...autoEntry().extract, url: ["https://fuel.example.gov/"] } }) } },
});
await cleanFail("extract url http", {
  registry: { countries: { EG: autoEntry({ extract: { ...autoEntry().extract, url: "http://fuel.example.gov/" } }) } },
});
await cleanFail("extract pattern number", {
  registry: { countries: { EG: autoEntry({ extract: { ...autoEntry().extract, petrol95: 123 } }) } },
});
await cleanFail("extract quoteSpan array", {
  registry: { countries: { EG: autoEntry({ extract: { ...autoEntry().extract, quoteSpan: ["Petrol"] } }) } },
});
await cleanFail("extract not object", {
  registry: { countries: { EG: autoEntry({ extract: "https://fuel.example.gov/" }) } },
});

// Bookkeeping cannot come from the future.
await cleanFail("lastVerified future", {
  registry: { countries: { EG: entry({ lastVerified: "2027-06-01", nextDue: "2027-07-01" }) } },
});

console.log(`combined146 changewatch-hardening: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
