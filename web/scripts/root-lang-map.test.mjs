// Root language map contract (audit 2026-12-24).
// The root redirect filtered each country's languages to the SERVING
// build's LANG_CODES, although dest() already absolutises to the
// language's canonical host. Live: apex root GE=[ru,en] (Georgian device
// -> Russian page), world root EG=[ka,en] (Arabic device -> Georgian
// page, the world full-set overlay), and a saved pref in the other
// host's language was ignored. The map must carry the combined
// catalogue (allLangsFor) and the country's own language (mainLangFor)
// as the no-browser-match fallback (langs[0] is diaspora/overlay).
// Run: node web/scripts/root-lang-map.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "index.astro");
const src = readFileSync(file, "utf8");
let bad = 0;
const need = (needle, why) => { if (!src.includes(needle)) { console.log(`FAIL missing ${why}: ${needle}`); bad++; } };
const ban = (needle, why) => { if (src.includes(needle)) { console.log(`FAIL banned ${why}: ${needle}`); bad++; } };
need('import { COUNTRIES, allLangsFor, mainLangFor } from "../data/countries";', "combined-catalogue imports");
need("langs: allLangsFor(c), main: mainLangFor(c)", "map carries combined langs + own language");
need("return entry.main || entry.langs[0];", "fallback is the country's own language");
ban("langsFor(c).filter((l) => LANG_CODES.includes(l))", "serving-build filter deletes other-host language");
ban("return entry.langs[0];", "diaspora/overlay first-language fallback");
// Owner geo/language rule surface stays: pref first, trace country,
// device language when published for the country.
need("localStorage.getItem(\"pref\")", "saved pref first");
need('fetch("/cdn-cgi/trace"', "Cloudflare country signal");
need("dest(pickLang(c), c.code)", "device-language pick for trace country");
console.log(bad ? `root-lang-map: ${bad} FAIL` : "root-lang-map OK");
process.exit(bad ? 1 : 0);
