// 163: astro SITE/BUILD_SET agreement — Astro.site is the build-host
// origin Base.astro/AssetPage/index.astro stamp into og:image and
// altHref. BUILD_SET=world with SITE unset used to default to the apex,
// so a world build silently shipped apex og:image/alt URLs; an explicit
// SITE naming the other host (or carrying credentials) shipped the same
// wrong origin with no error, against the config's own fail-loud rule
// for malformed deploy env. The default now follows BUILD_SET and an
// explicit mismatch throws before anything is built.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const src = readFileSync(new URL("../web/astro.config.mjs", import.meta.url), "utf8")
  .replace('import { defineConfig } from "astro/config";', "const defineConfig = (c) => c;");
const dir = mkdtempSync(join(tmpdir(), "astro163-"));
const file = join(dir, "astro.config.mjs");
writeFileSync(file, src);

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

function run(env) {
  const clean = { ...process.env };
  delete clean.BUILD_SET; delete clean.SITE;
  const r = spawnSync(process.execPath,
    ["--input-type=module", "-e", `const c = (await import(${JSON.stringify(file)})).default; console.log(JSON.stringify({ site: c.site, define: c.vite.define.__BUILD_SET__ }));`],
    { env: { ...clean, ...env }, encoding: "utf8" });
  return { status: r.status, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
}

let r = run({ BUILD_SET: "world" });
check("world+unset SITE defaults to world origin", r.status === 0 && JSON.parse(r.out).site === "https://world.radarprice.org", r.out + r.err);
r = run({ BUILD_SET: "main" });
check("main+unset SITE defaults to apex", r.status === 0 && JSON.parse(r.out).site === "https://radarprice.org", r.out + r.err);
r = run({});
check("no env defaults to apex/main", r.status === 0 && JSON.parse(r.out).site === "https://radarprice.org" && JSON.parse(r.out).define === '"main"', r.out + r.err);
r = run({ BUILD_SET: "world", SITE: "https://world.radarprice.org" });
check("world+matching SITE ok", r.status === 0 && JSON.parse(r.out).site === "https://world.radarprice.org", r.out + r.err);
r = run({ BUILD_SET: "world", SITE: "https://radarprice.org" });
check("world+apex SITE throws", r.status !== 0 && /SITE/.test(r.err), r.out + r.err);
r = run({ BUILD_SET: "main", SITE: "https://world.radarprice.org" });
check("main+world SITE throws", r.status !== 0 && /SITE/.test(r.err), r.out + r.err);
r = run({ SITE: "https://user:pass@radarprice.org" });
check("SITE with credentials throws", r.status !== 0 && /SITE/.test(r.err), r.out + r.err);
r = run({ BUILD_SET: "World" });
check("BUILD_SET typo still throws", r.status !== 0 && /BUILD_SET/.test(r.err), r.out + r.err);
r = run({ SITE: "http://radarprice.org" });
check("http SITE still throws", r.status !== 0 && /SITE/.test(r.err), r.out + r.err);
r = run({ SITE: "https://radarprice.org/path" });
check("SITE with path still throws", r.status !== 0 && /SITE/.test(r.err), r.out + r.err);

console.log(`combined163: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
