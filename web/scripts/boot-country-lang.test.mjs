// Boot country search-language contract (audit 2026-12-24).
// live.ts sends a country search hit to /{lang}/{cc}/ using the `lang`
// field of boot/<lang>.json countries[]. The fallback for a language the
// country does not publish used to be langsFor(x)[0]: a diaspora language
// for GB/US/CA/AU/NZ/SG (ur/es/fr/zh) and, on the world build, the ka
// overlay for English-main countries (langs: []), so e.g. a Lithuanian
// reader searching Ireland landed on /ka/ie/. The fallback is now the
// country's main language (mainLangFor, the llms.txt rule), gated to the
// build's LANG_CODES so an apex payload never names a world-host language.
// Run: node web/scripts/boot-country-lang.test.mjs [boot-file]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "boot", "[lang].json.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("mainLangFor is imported from data/countries", /import \{[^}]*\bmainLangFor\b[^}]*\} from "\.\.\/\.\.\/data\/countries";/.test(src));
check("published language still wins for the country", src.includes("langsFor(x).includes(lang) ? lang :"));
check("fallback is the country's main language", src.includes("const main = mainLangFor(x);"));
check("main language is gated to this build's LANG_CODES", src.includes("LANG_CODES.includes(main) ? main : \"en\""));
const code = src.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
check("diaspora/overlay first-language fallback is gone", !code.includes("langsFor(x)[0]"));

// Functional mirror of the fallback rule on the proven fixture shapes:
// [country langs on the build, mainLangFor, build LANG_CODES, reader lang, want]
const pick = (langs, main, codes, lang) =>
  langs.includes(lang) ? lang : codes.includes(main) ? main : "en";
const APEX = ["en", "ar", "fr", "ur", "es", "zh"];
const WORLD = ["ka", "lt", "kk", "ru"];
const cases = [
  [["ka", "en"], "en", WORLD, "lt", "en", "world lt reader, Ireland (ka overlay) -> en, never ka"],
  [["ur", "hi", "bn", "pl", "ka", "en"], "en", WORLD, "lt", "en", "world lt reader, GB (diaspora ur) -> en"],
  [["es", "zh", "vi", "fil", "en"], "en", APEX, "ar", "en", "apex ar reader, US (diaspora es) -> en"],
  [["ar", "en"], "ar", APEX, "fr", "ar", "apex fr reader, Egypt -> ar (main)"],
  [["ar", "en"], "ar", APEX, "ar", "ar", "published reader language wins"],
  [[], "lt", APEX, "fr", "en", "apex fr reader, Lithuania -> en (lt is world-host)"],
  [["lt", "ka", "en"], "lt", WORLD, "ka", "ka", "world ka reader, Lithuania -> ka (published)"],
  [["ru", "kk", "ka", "en"], "kk", WORLD, "lt", "kk", "world lt reader, Kazakhstan -> kk (main)"],
  [["ru", "en"], "kk", APEX, "fr", "en", "apex fr reader, Kazakhstan -> en (kk is world-host)"],
];
for (const [langs, main, codes, lang, want, name] of cases)
  check(name, pick(langs, main, codes, lang) === want);

if (fails) {
  console.error(`boot-country-lang: ${fails} FAIL`);
  process.exit(1);
}
console.log("boot-country-lang OK");
