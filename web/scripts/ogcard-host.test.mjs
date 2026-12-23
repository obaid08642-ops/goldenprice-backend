// og:image host contract (audit 2026-12-23, live sample both domains).
// AssetPage built the share-card URL on the apex host unconditionally, so
// every world asset page shipped og:image/twitter:image (and the share
// button's data-card) pointing cross-host to radarprice.org while its
// canonical and JSON-LD sat on world.radarprice.org. The card proxy
// answers on both hosts (live: world /api/card/ge/gold.png?lang=ka 200
// image/png, bytes identical to apex), so the card belongs on the page
// language's canonical host via absLangUrl — en stays apex, world
// languages stay world. Run: node web/scripts/ogcard-host.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "components", "AssetPage.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check(
  "cardUrl built via absLangUrl(lang, /api/card/…)",
  /const cardUrl = view === "asset" \? absLangUrl\(lang, `\/api\/card\/\$\{country\.code\.toLowerCase\(\)\}\/\$\{asset!\.slug\}\.png\?lang=\$\{lang\}`\) : undefined;/.test(src),
);
check(
  "no hard-coded apex card host remains",
  !src.includes("https://radarprice.org/api/card/"),
);
check(
  "no API-base card host (2026-12-05 owner report stays closed)",
  !src.includes("api.radarprice.org/api/card/"),
);
check(
  "ogImage and share data-card both consume cardUrl",
  src.includes("ogImage={cardUrl}") && src.includes("data-card={cardUrl}"),
);

// Host mapping the fix relies on (mirrors data/languages.ts HOST_BASE/hostOf):
const HOST_BASE = { main: "https://radarprice.org", world: "https://world.radarprice.org" };
const hostOf = (l) => (["en", "ar", "de"].includes(l) ? "main" : "world");
const absLangUrl = (l, p) => HOST_BASE[hostOf(l)] + p;
check(
  "ka card lands on world",
  absLangUrl("ka", "/api/card/ge/gold.png?lang=ka") ===
    "https://world.radarprice.org/api/card/ge/gold.png?lang=ka",
);
check(
  "en card stays on apex",
  absLangUrl("en", "/api/card/us/gold.png?lang=en") ===
    "https://radarprice.org/api/card/us/gold.png?lang=en",
);

if (fails) {
  console.error(`ogcard-host: ${fails} FAIL`);
  process.exit(1);
}
console.log("ogcard-host: OK");
