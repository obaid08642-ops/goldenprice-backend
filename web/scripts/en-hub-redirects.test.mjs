// English one-segment hub redirect contract (audit 2026-12-23).
// English is built on both hosts; the world dynamic rules cover
// /en/<cc>/ and /en/<cc>/<page>/, but a one-segment hub (/en/crypto/,
// /en/news/, /en/methodology/, /en/p/, …) matched neither and served a
// 200 duplicate of its apex canonical on world.radarprice.org
// (live-verified 2026-12-23). world-redirects.mjs must 301 every such
// hub to apex on the world build only, strip its own rules on
// regeneration (idempotent), and fail loud on a count mismatch.
// Run: node web/scripts/en-hub-redirects.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "world-redirects.mjs");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const HUBS = [
  "crypto", "currencies", "news", "p",
  "developers", "my-gold",
  "about", "terms", "privacy", "disclaimer", "cookies", "contact", "methodology",
];
const block = /const EN_HUBS = \[([\s\S]*?)\];/.exec(src)?.[1] ?? "";
for (const h of HUBS) {
  check(`EN_HUBS lists "${h}"`, new RegExp(`"${h}"`).test(block));
}
check("EN_HUBS carries the en/ar-only hubs via EN_AR_HUBS",
  block.includes("...EN_AR_HUBS"));
check("world build emits /en/<hub>/ -> apex 301 for every EN_HUBS entry",
  src.includes("...(isWorld ? EN_HUBS.map((p) => `/en/${p}/ https://radarprice.org/en/${p}/ 301`) : [])"));
check("generated-rule strip covers the English hub rules (idempotent regeneration)",
  src.includes("new RegExp(`^\\\\/en\\\\/(${EN_HUBS.join(\"|\")})\\\\/ https:\\\\/\\\\/radarprice\\\\.org\\\\/en\\\\/\\\\1\\\\/ 301$`)"));
check("count guard fails loud on a shortfall or a main-build rule",
  src.includes("const expectedEnHubs = isWorld ? EN_HUBS.length : 0;")
  && src.includes("English hub rules ${enHubRules.length}, expected ${expectedEnHubs}"));
check("compare-subpage strip matches the world absolute-target spelling (idempotent regeneration)",
  src.includes("(?:https:\\/\\/radarprice\\.org)?\\/en\\/compare\\/radar-price-vs-\\1\\/ 301$/"));
check("English city pages stay on world (200 self-rewrite untouched)",
  src.includes('"/en/:cc/cities/ /en/:cc/cities/ 200"'));

console.log(fails ? `en-hub-redirects: ${fails} FAIL` : "en-hub-redirects OK");
process.exit(fails ? 1 : 0);
