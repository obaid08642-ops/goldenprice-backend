// PyPI client test wiring guard (gap scan 2026-12-24).
// clients/pypi/tests/test_client.py was run by NO gate: root npm test
// globbed tests/, clients/npm/test/ and gateway/test/ only (web/scripts
// joined in a sibling slice), and no workflow runs it either — so the
// Python client's bounds/redirect/error-contract pins could drift or
// break undetected while every gate stayed green, exactly how the
// web/scripts cls pin went stale. This guard lives in tests/ (already
// globbed by root npm test, so no package.json/workflow edit is needed)
// and executes the Python suite, failing loudly if python3 is missing
// instead of silently skipping the only coverage the client has.
// Run: node tests/pypi-client-wired.test.mjs [repo-root]
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");

let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) fails++;
};

const suite = join(root, "clients/pypi/tests/test_client.py");
check("pypi test suite exists", existsSync(suite));

const run = spawnSync(
  "python3",
  ["-m", "unittest", "discover", "-s", join(root, "clients/pypi/tests"), "-v"],
  { encoding: "utf8", timeout: 120_000 },
);
if (run.error) {
  check("python3 available to run the pypi suite", false, String(run.error.message || run.error));
} else {
  const out = `${run.stdout || ""}\n${run.stderr || ""}`;
  const ran = /Ran (\d+) tests/.exec(out);
  check("pypi suite ran tests", !!ran && Number(ran[1]) >= 9, ran ? `${ran[1]} tests` : "no Ran line");
  check("pypi suite passed", run.status === 0 && /\bOK\b/.test(out),
    run.status === 0 ? "" : out.trim().split("\n").slice(-6).join(" | "));
}

if (fails) {
  console.error(`pypi-client-wired: ${fails} FAIL`);
  process.exit(1);
}
console.log("pypi-client-wired OK");
