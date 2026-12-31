// Phase 16 file-count headroom: the apex build measured 20,053 dist
// files against Cloudflare Pages' 20,000 cap. Khmer (km, 120 apex files
// + boot) and Uzbek (uz, 119 + boot) moved to the world set — the ka/hy
// precedent — so the apex regenerates ~241 fewer files while the world
// build regenerates their full tail/editorial/country set and the apex
// 301-handovers /km/* and /uz/* (world-redirects parses languages.ts).
// This pins the 47/50 canonical split and every surface that hardcodes
// it, so a future language move cannot silently desync copy from code.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };

const src = read("web/src/data/languages.ts");
const block = (name) => {
  const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\]`).exec(src);
  return m ? [...m[1].matchAll(/code: "([a-z-]+)"[^}]*host: "(main|world)"/g)].map((x) => ({ code: x[1], host: x[2] })) : [];
};
const main = block("MAIN_LANGS"), world = block("WORLD_LANGS");
ok("main-47", main.length === 47 && main.every((l) => l.host === "main"), `main=${main.length}`);
ok("world-51-entries", world.length === 51, `world=${world.length}`); // English + 50 canonical world languages
ok("world-canonical-50", world.filter((l) => l.host === "world").length === 50);
ok("total-97", new Set([...main, ...world].map((l) => l.code)).size === 97);
for (const code of ["km", "uz"]) {
  ok(`${code}-world`, world.some((l) => l.code === code && l.host === "world") && !main.some((l) => l.code === code));
  ok(`${code}-dict-world`, fs.existsSync(path.join(ROOT, `web/src/i18n/lang-world/${code}.json`)) && !fs.existsSync(path.join(ROOT, `web/src/i18n/lang/${code}.json`)));
}
const dicts = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith(".json"));
ok("dict-dirs-47-50", dicts("web/src/i18n/lang").length === 47 && dicts("web/src/i18n/lang-world").length === 50,
  `${dicts("web/src/i18n/lang").length}/${dicts("web/src/i18n/lang-world").length}`);
// Every dict's split copy must read 47/50, never the stale 49/48.
let stale = 0, checked = 0;
for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"])
  for (const name of dicts(dir)) {
    for (const line of read(`${dir}/${name}`).split("\n")) {
      if (!line.includes("radarprice.org") || !/(?<!\d)47(?!\d)/.test(line)) continue;
      checked++;
      if (!/(?<!\d)50(?!\d)/.test(line) || /(?<!\d)(49|48)(?!\d)/.test(line)) stale++;
    }
  }
ok("dict-copy-47-50", checked === 97 * 4 && stale === 0, `checked=${checked} stale=${stale}`);
ok("copy-truth-gate-47-50", read("web/scripts/check-copy-truth.mjs").includes('"97", "47", "50", "world.radarprice.org"'));
ok("world-redirects-47-50", read("web/scripts/world-redirects.mjs").includes("(47/50 canonical split)"));
// Home-country publication survives the move: KH still lists km and UZ
// still lists uz, so the world build's combos() regenerates their
// country pages (and LANG_CODES gating keeps them off the apex).
const countries = read("web/src/data/countries.ts");
ok("kh-km-home", /\{ code: "KH"[^}]*langs: \["km"\]/.test(countries));
ok("uz-uz-home", /\{ code: "UZ"[^}]*langs: \["uz", "ru"\]/.test(countries));

console.log(`phase16-filecount-lang-split: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
