// Cross-host language handover + generated redirect rules (build chain step).
//
// The two builds are one multilingual site split across two subdomains:
// the main build publishes the 50 main languages, the world build English
// + the 47 reserve languages (src/data/languages.ts). A language URL
// requested on the WRONG host used to 404 (only /ka/* had a handover
// rule) — the 2026-12-10 crawler-log pass measured that as the dominant
// AI-crawler 404 family (OAI-SearchBot 6,044, GPTBot 4,787 and
// GoogleOther 1,668 wrong-host 404s in 7 days, mostly main-language
// URLs enumerated on the world host). This step generates, per build:
//
//   main build  → /<world-lang>/* 301 https://world.radarprice.org/<world-lang>/:splat
//   world build → /<main-lang>/*  301 https://radarprice.org/<main-lang>/:splat
//
// for every language the other host owns (English is built on both and
// never redirected). It also generates the static companions the same
// enumeration hits: /sitemap-<other-lang>.xml → the owning host, and
// the en/ar-only hub pages (widget/compare/status/partners/
// data-deletion — getStaticPaths is en/ar in each) → their English hub
// for every other language this build publishes.
//
// Language sets are parsed from src/data/languages.ts at build time, so
// adding a language extends the rules with no second list to maintain.
// Rules are regenerated into dist/_redirects on every build: any stale
// generated rule already in the file (including the historical /ka/*
// line in web/public/_redirects) is stripped first, the hand-authored
// rules (markets, app) are preserved, static rules are written before
// dynamic ones, and the Cloudflare Pages limits (2,000 static + 100
// dynamic) are asserted so an over-limit file fails the build instead
// of silently dropping its tail at deploy time.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = join(process.cwd(), "dist", "_redirects");
const isWorld = process.env.BUILD_SET === "world";
const HOSTS = { main: "https://radarprice.org", world: "https://world.radarprice.org" };
const EN_AR_HUBS = ["widget", "compare", "status", "partners", "data-deletion"];

// Parse MAIN_LANGS / WORLD_LANGS ({ code, host } entries) from the source
// of truth. Fails loudly if the shape changes — a silent empty set would
// ship a build with no handovers at all.
function langSets() {
  const src = readFileSync(join(process.cwd(), "src", "data", "languages.ts"), "utf8");
  const block = (name) => {
    const m = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\]`).exec(src);
    if (!m) throw new Error(`world-redirects: ${name} block not found in src/data/languages.ts`);
    return [...m[1].matchAll(/code: "([a-z-]+)"[^}]*host: "(main|world)"/g)].map((x) => ({ code: x[1], host: x[2] }));
  };
  const main = block("MAIN_LANGS");
  const world = block("WORLD_LANGS");
  if (main.length < 40 || world.length < 40) throw new Error(`world-redirects: implausible language counts main=${main.length} world=${world.length}`);
  const all = new Map();
  for (const l of [...main, ...world]) if (!all.has(l.code)) all.set(l.code, l.host);
  return { main, world, all };
}

if (!existsSync(file)) {
  console.error("world-redirects: dist/_redirects missing — the hand-authored rules (markets, app) would be lost.");
  process.exit(1);
}

const { main, world, all } = langSets();
const ownBuild = isWorld ? world : main; // languages this build publishes
const otherHost = isWorld ? "main" : "world";
// Languages the OTHER host owns and this build does not publish at all:
// exactly the set that 404s here today. (English is in both builds.)
const foreign = [...all.entries()].filter(([code, host]) => host === otherHost && !ownBuild.some((l) => l.code === code)).map(([code]) => code);

// Strip previously generated rules (and the historical hand-authored
// /ka/* line, now generated) so regeneration is idempotent; keep every
// other hand-authored rule verbatim.
const GENERATED = [
  /^\/[a-z-]+\/\* https:\/\/(world\.)?radarprice\.org\/[a-z-]+\/:splat 301$/,
  /^\/sitemap-[a-z-]+\.xml https:\/\/(world\.)?radarprice\.org\/sitemap-[a-z-]+\.xml 301$/,
  new RegExp(`^\\/[a-z-]+\\/(${EN_AR_HUBS.join("|")})\\/ \\/en\\/\\1\\/ 301$`),
];
const kept = readFileSync(file, "utf8").split(/\r?\n/).filter((line) => line.trim() && !GENERATED.some((re) => re.test(line.trim())));

const statik = [
  ...foreign.map((l) => `/sitemap-${l}.xml ${HOSTS[otherHost]}/sitemap-${l}.xml 301`),
  ...ownBuild.filter((l) => l.code !== "en" && l.code !== "ar").flatMap((l) => EN_AR_HUBS.map((p) => `/${l.code}/${p}/ /en/${p}/ 301`)),
];
const dynamic = [
  ...foreign.map((l) => `/${l}/* ${HOSTS[otherHost]}/${l}/:splat 301`),
  ...kept, // hand-authored rules (markets, app) are dynamic; they keep their relative order
];
if (statik.length > 2000 || dynamic.length > 100) {
  console.error(`world-redirects: rule budget exceeded (static ${statik.length}/2000, dynamic ${dynamic.length}/100) — Cloudflare would silently drop the overflow.`);
  process.exit(1);
}
// A generated rule must never redirect a language this build publishes
// (that would loop or shadow real pages; redirects win over assets).
for (const l of ownBuild) {
  if (dynamic.some((r) => r.startsWith(`/${l.code}/*`))) {
    console.error(`world-redirects: refusing to generate a handover for own-build language ${l.code}.`);
    process.exit(1);
  }
}
writeFileSync(file, [...statik, ...dynamic].join("\n") + "\n");
console.log(`world-redirects: ${isWorld ? "world" : "main"} build — ${foreign.length} ${otherHost}-language handovers, ${statik.length} static + ${dynamic.length} dynamic rules (limits 2000/100).`);
