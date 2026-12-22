// Combined 142: check-mandi type hardening. Poisoned shapes must FAIL
// cleanly (never a coerced pass, never an uncaught stack); normal
// snapshots (empty awaiting_api_key and full ok) pass unchanged.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-mandi.mjs", import.meta.url));
const registry = JSON.parse(fs.readFileSync(new URL("../web/src/data/mandi/registry.json", import.meta.url), "utf8"));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const DATE = "2026-12-20";
const snapshot = () => ({
  country: "IN", status: "ok", date: DATE, unit: registry.unit,
  attribution: {
    provider: registry.provider, dataset: registry.dataset,
    datasetUrl: registry.datasetUrl, licence: registry.licence, licenceUrl: registry.licenceUrl,
  },
  method: "National median across reporting markets in the aggregation window; thin rows dropped.",
  rows: registry.commodities.slice(0, 8).map((c) => {
    const mid = (c.bandInrPerQuintal[0] + c.bandInrPerQuintal[1]) / 2;
    return {
      id: c.id, medianInrPerQuintal: mid, p25InrPerQuintal: mid, p75InrPerQuintal: mid,
      p10InrPerQuintal: mid, p90InrPerQuintal: mid,
      markets: 100, states: 10, reports: 500, latestDate: DATE,
    };
  }),
});

function run(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mandi142-"));
  const file = path.join(dir, "IN.json");
  fs.writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
  const r = spawnSync(process.execPath, [guard, file], {
    encoding: "utf8", env: { ...process.env, MANDI_NOW: "2026-12-22" },
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, data) => {
  const r = run(data);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|at .*check-mandi/.test(r.out), r.out.slice(0, 200));
};

// Normal paths unchanged.
{ const r = run(snapshot()); ok("full snapshot passes", r.status === 0 && /OK \(mandi IN: 8 commodities/.test(r.out), r.out); }
{ const r = run({ status: "awaiting_api_key", date: null, rows: [] });
  ok("empty awaiting passes", r.status === 0, r.out); }

// Poisoned shapes: clean FAIL, never coerced pass, never stack.
cleanFail("malformed json", "{nope");
cleanFail("null snapshot", "null");
cleanFail("array snapshot", "[]");
cleanFail("string snapshot", '"ok"');
{ const s = snapshot(); s.rows[0] = null; cleanFail("null row", s); }
{ const s = snapshot(); s.rows[0] = "wheat"; cleanFail("string row", s); }
{ const s = snapshot(); s.rows[0] = [s.rows[0]]; cleanFail("array row", s); }
{ const s = snapshot(); s.date = [DATE]; cleanFail("date array", s); }
{ const s = snapshot(); s.rows[0].latestDate = [DATE]; cleanFail("latestDate array", s); }
{ const s = snapshot(); s.method = " ".repeat(60); cleanFail("method whitespace", s); }
{ const s = snapshot(); s.attribution = []; cleanFail("attribution array", s); }
{ const s = snapshot(); s.rows[0].latestDate = "2026-12-21"; cleanFail("latest after snapshot", s); }
{ const s = snapshot(); s.rows[0].states = 500; cleanFail("states absurd", s); }
{ const s = snapshot(); s.rows[0].id = ["wheat"]; cleanFail("id array", s); }
{ const s = snapshot(); s.status = ["ok"]; cleanFail("status array", s); }

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
