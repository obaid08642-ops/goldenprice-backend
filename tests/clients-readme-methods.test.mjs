// Client README method-list guard (audit 2026-12-24).
// Both package READMEs omitted two implemented, exported and tested
// public methods — currencies() and localHistory()/local_history() —
// from the method list package users read.
// Run: node tests/clients-readme-methods.test.mjs [repo-root]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const read = (p) => existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "";

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const npm = read("clients/npm/README.md");
const pypi = read("clients/pypi/README.md");
for (const method of ["plans()", "symbols()", "overview()", "price(sym)",
  "rates()", "currencies()", "usage()"]) {
  check(`npm README lists ${method}`, npm.includes(method));
  check(`pypi README lists ${method}`, pypi.includes(method));
}
check("npm README lists localHistory with its options",
  npm.includes("localHistory(cc,{series,field,since,limit})"));
check("pypi README lists local_history with its options",
  pypi.includes("local_history(cc, series, field, since, limit)"));

if (fails) {
  console.error(`clients-readme-methods: ${fails} FAIL`);
  process.exit(1);
}
console.log("clients-readme-methods OK");
