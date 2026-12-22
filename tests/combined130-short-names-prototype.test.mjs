// 130: web/src/lib/short-names.ts — switcher name wrappers must always
// return a string. The override maps are plain objects read by raw key,
// so a prototype key pair (code "__proto__", lang "constructor" /
// "toString" / "hasOwnProperty") inherited Object.prototype members and
// returned a FUNCTION as the displayed name (Base.astro then calls
// .localeCompare on it during the static build); a non-string code was
// returned raw (null / 42) despite the declared string return. A
// trailing parenthetical gloss with one nested pair was also never
// stripped. short-names.ts imports "./format" extensionless
// (Astro-resolved), so the harness rewrites the imports to Intl stubs
// mirroring format.ts displayName's fallback; every other byte is the
// shipped module. Run: node tests/combined130-short-names-prototype.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const stub = `
type Lang = string;
const dn = (l, t, c) => { try { return new Intl.DisplayNames([l], { type: t }).of(c) || c; } catch { return c; } };
const countryName = (l, c) => c === "ZZ" ? "Foo (Bar (Baz))" : dn(l, "region", c);
const currencyName = (l, c) => c === "ZZZ" ? "Foo （Bar （Baz））" : dn(l, "currency", c);
`;
const src = stub + readFileSync(new URL("../web/src/lib/short-names.ts", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "");
const dir = mkdtempSync(join(tmpdir(), "sn130-"));
const file = join(dir, "short-names.mts");
writeFileSync(file, src);
const { switcherCurrencyName, switcherCountryName } = await import(file);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  if (Object.is(got, want)) pass++;
  else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)} (${typeof got}) want ${JSON.stringify(want)}`); }
};

// Normal path unchanged: overrides, Intl names, paren-strip exclusions.
eq("BAM ar override", switcherCurrencyName("ar", "BAM"), "مارك بوسني");
eq("BAM en override", switcherCurrencyName("en", "BAM"), "Convertible Mark");
eq("USD en Intl", switcherCurrencyName("en", "USD"), "US Dollar");
eq("EG ar Intl", switcherCountryName("ar", "EG"), "مصر");
eq("HK en bare stem", switcherCountryName("en", "HK"), "Hong Kong");
eq("CD bg paren kept (load-bearing)", switcherCountryName("bg", "CD"), "Конго (Киншаса)");
eq("XPF ta paren kept (load-bearing)", switcherCurrencyName("ta", "XPF"), "ஃப்ராங்க் (CFP)");

// Prototype keys are missing keys, never inherited Object members.
for (const lang of ["constructor", "toString", "hasOwnProperty", "valueOf", "__proto__"]) {
  eq(`currency __proto__/${lang}`, switcherCurrencyName(lang, "__proto__"), "__proto__");
  eq(`country __proto__/${lang}`, switcherCountryName(lang, "__proto__"), "__proto__");
}
eq("currency constructor/en", switcherCurrencyName("en", "constructor"), "constructor");
eq("country constructor/en", switcherCountryName("en", "constructor"), "constructor");
eq("currency toString/en", switcherCurrencyName("en", "toString"), "toString");

// Non-string codes still return a string (declared return type).
eq("currency null code", switcherCurrencyName("en", null), "");
eq("country undefined code", switcherCountryName("en", undefined), "");
eq("country numeric code", switcherCountryName("en", 42), "42");
eq("currency object code typeof", typeof switcherCurrencyName("en", {}), "string");

// One nested trailing parenthetical gloss strips like a flat one.
eq("nested paren country", switcherCountryName("en", "ZZ"), "Foo");
eq("nested fullwidth paren currency", switcherCurrencyName("en", "ZZZ"), "Foo");

console.log(`combined130 short-names: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
