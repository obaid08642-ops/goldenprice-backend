// combined123 — format.ts hardening. A corrupt `digits` argument
// (NaN/Infinity/negative/>100) made Intl.NumberFormat throw RangeError,
// failing the whole static build from one bad call; a real-but-tiny
// value below the 10-decimal cap rendered as signed zero
// ("-0.0000000000"), pct() signed a change that rounds to 0.00%, -0
// rendered "-0.00", and currencyName("constructor") returned the
// inherited Object constructor function instead of a string.
// format.ts imports "../data/languages" extensionless (Astro-resolved),
// so the harness rewrites that one import to a bcpOf stub and imports
// the transformed copy; every other byte is the shipped module.
// Run: node tests/combined123-format-hardening.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const src = readFileSync(new URL("../web/src/lib/format.ts", import.meta.url), "utf8")
  .replace(/^import .*$/m, 'const bcpOf = (l) => l; type Lang = string;');
const dir = mkdtempSync(join(tmpdir(), "fmt123-"));
const file = join(dir, "format.mts");
writeFileSync(file, src);
const { fmt, pct, currencyName, countryName, digitsFor } = await import(file);

let pass = 0, fail = 0;
const is = (name, got, want) => {
  if (Object.is(got, want)) pass++;
  else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

// normal paths unchanged
is("fmt normal", fmt("en", 1234.5), "1,234.50");
is("fmt tiny rate", fmt("en", 0.0000238), "0.00002380");
is("fmt digits 0", fmt("en", 85.4, 0), "85");
is("fmt digits 6", fmt("en", 1 / 3, 6), "0.333333");
is("fmt null", fmt("en", null), "—");
is("fmt NaN value", fmt("en", NaN), "—");
is("pct up", pct("en", 1.234), "+1.23%");
is("pct down", pct("en", -1.234), "−1.23%");
is("pct zero", pct("en", 0), "0.00%");
is("currency FOK", currencyName("en", "FOK"), "Faroese króna");
is("currency USD", currencyName("en", "USD"), "US Dollar");
is("country EG", countryName("en", "EG"), "Egypt");
is("digitsFor big", digitsFor(100000), 0);

// corrupt digits never throw; fall back to adaptive / clamped
const safe=(f)=>{try{return f()}catch(e){return `THROW:${e.constructor.name}`}};
is("fmt digits NaN", safe(()=>fmt("en", 1.5, NaN)), "1.5000"); // adaptive fallback: [1,10) is 4dp since the FX-precision fix
is("fmt digits Infinity", safe(()=>fmt("en", 1.5, Infinity)), "1.5000");
is("fmt digits negative", safe(()=>fmt("en", 1.5, -3)), "2");
is("fmt digits huge", safe(()=>fmt("en", 1.5, 101)), "1.50000000000000000000");
is("fmt digits fractional", safe(()=>fmt("en", 1.567, 2.9)), "1.57");

// signed zero / rounds-to-zero honesty
is("fmt -0", fmt("en", -0), "0.0000");
is("fmt tiny positive not zero", fmt("en", 1e-12), "<0.0000000001");
is("fmt tiny negative not -0", fmt("en", -1e-12), ">-0.0000000001");
is("pct rounds to zero unsigned", pct("en", -0.001), "0.00%");
is("pct tiny positive unsigned", pct("en", 0.004), "0.00%");

// prototype keys / malformed codes return strings, never inherited members
is("currency constructor", currencyName("en", "constructor"), "constructor");
is("currency toString", currencyName("en", "toString"), "toString");
is("currency empty", currencyName("en", ""), "");
is("country malformed", countryName("en", "!!"), "!!");

console.log(`${pass}/${pass + fail} pass`);
if (fail) process.exit(1);
