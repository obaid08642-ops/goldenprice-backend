// Converter amount echo (audit 2026-12-25): the FX-precision change made
// fmt(lang, 1) render "1.0000" (pair precision). The currencies board echo
// was pinned to input precision in fx-web-precision, but live.ts convert()
// re-renders the same sentence on every poll/input with fmt(boot.lang, amt)
// and would overwrite it with "1.0000 EUR = 1.0678 USD". The echo must keep
// input precision (integer -> 0dp, else 2dp, same as currencies.astro),
// while the converted value keeps pair precision via fmt(boot.lang, v).
// Run: node tests/live-fx-echo.test.mjs [path-to-live.ts] [path-to-format.ts]
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const livePath = process.argv[2] ?? new URL("../web/src/scripts/live.ts", import.meta.url).pathname;
const formatPath = process.argv[3] ?? new URL("../web/src/lib/format.ts", import.meta.url).pathname;

const live = readFileSync(livePath, "utf8");
assert.match(live,
  /replace\("\{amount\}", fmt\(boot\.lang, amt, Number\.isInteger\(amt\) \? 0 : 2\)\)/,
  "live.ts converter echo keeps input precision, not pair precision");
assert.match(live, /replace\("\{value\}", fmt\(boot\.lang, v\)\)/,
  "live.ts converted value keeps pair precision");
assert.ok(!live.includes('replace("{amount}", fmt(boot.lang, amt))'),
  "live.ts old echo (1 -> 1.0000) is gone");

// Functional: the exact fmt() the bundle ships, with the echo digits rule.
const src = readFileSync(formatPath, "utf8")
  .replace(/^import .*$/m, "const bcpOf = (l) => l; type Lang = string;");
const dir = mkdtempSync(join(tmpdir(), "livefxecho-"));
const file = join(dir, "format.mts");
writeFileSync(file, src);
const { fmt } = await import(file);
const echo = (amt) => fmt("en", amt, Number.isInteger(amt) ? 0 : 2);
assert.equal(echo(1), "1");          // was "1.0000" via fmt("en", 1)
assert.equal(fmt("en", 1), "1.0000"); // pair precision itself unchanged
assert.equal(echo(100), "100");
assert.equal(echo(1.5), "1.50");
assert.equal(fmt("en", 1.06781), "1.0678"); // converted value: 4dp pair

console.log("live-fx-echo: all checks passed");
