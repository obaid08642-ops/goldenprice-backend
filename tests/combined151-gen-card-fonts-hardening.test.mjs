// Combined 151: gen-card-fonts.mjs structural hardening. The generator
// subsets per-script card fonts from the i18n dictionaries; a missing or
// corrupt dictionary, missing source font, failed/garbage subset or
// symlinked input/output must FAIL cleanly with the previous .b64 set
// byte-identical and no staging/charset leftovers; normal output unchanged.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = process.env.CARDFONTS_SCRIPT ||
  fileURLToPath(new URL("../gen-card-fonts.mjs", import.meta.url));
const src = fs.readFileSync(script, "utf8");
const langBlock = src.slice(src.indexOf("LANG_FONT = {"), src.indexOf("};", src.indexOf("LANG_FONT = {")));
const LANGS = [...langBlock.matchAll(/(?:^|[,{]\s*)"?([a-z]{2,3}(?:-[a-z]{2})?)"?: \["/gm)].map((m) => m[1]);
const FONT_FILES = [...new Set([...src.matchAll(/Noto[A-Za-z-]+\.(?:ttf|ttc)/g)].map((m) => m[0]))];
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const STUB = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
const out = a.find((x) => x.startsWith("--output-file=")).slice(14);
const text = a.find((x) => x.startsWith("--text-file=")).slice(12);
const mode = process.env.STUB_MODE || "ok";
if (mode === "fail-arabic" && out.includes("arabic-700")) { console.error("stub boom"); process.exit(3); }
if (mode === "garbage") { fs.writeFileSync(out, "not a font"); process.exit(0); }
const charset = fs.readFileSync(text, "utf8");
const head = Buffer.from([0, 1, 0, 0]);
fs.writeFileSync(out, Buffer.concat([head, Buffer.alloc(2048, 7), Buffer.from(charset, "utf8")]));
`;

function run({ mutateDict, dropDict, symlinkDict, dropFont, stubMode = "ok", extraArg = false, missingWeb = false, outIsFile = false, symlinkOut = false } = {}) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cardfonts151-"));
    const web = path.join(dir, "web");
    const langDir = path.join(web, "src/i18n/lang");
    fs.mkdirSync(langDir, { recursive: true });
    fs.mkdirSync(path.join(web, "src/i18n/lang-world"), { recursive: true });
    for (const code of LANGS) {
      if (code === dropDict) continue;
      const p = path.join(langDir, `${code}.json`);
      if (code === symlinkDict) { fs.writeFileSync(path.join(dir, "outside.json"), "{}"); fs.symlinkSync(path.join(dir, "outside.json"), p); continue; }
      let dict = { assets: { gold: `Gold${String.fromCodePoint(0xe000 + LANGS.indexOf(code))}` }, ui: { per: "per" } };
      if (mutateDict && code === "ka") dict = mutateDict;
      fs.writeFileSync(p, typeof dict === "string" ? dict : JSON.stringify(dict));
    }
    const fonts = path.join(dir, "fonts");
    fs.mkdirSync(fonts);
    for (const f of FONT_FILES) if (f !== dropFont) fs.writeFileSync(path.join(fonts, f), "srcfont");
    const stub = path.join(dir, "stub-python");
    fs.writeFileSync(stub, STUB, { mode: 0o755 });
    const mutated = src
      .replaceAll("/usr/share/fonts/truetype/noto", fonts)
      .replaceAll("/usr/share/fonts/opentype/noto", fonts)
      .replaceAll('"python3"', JSON.stringify(stub));
    const gen = path.join(dir, "gen-card-fonts.mjs");
    fs.writeFileSync(gen, mutated);
    const outDir = path.join(dir, "out");
    if (outIsFile) fs.writeFileSync(outDir, "file");
    else {
      fs.mkdirSync(outDir);
      fs.writeFileSync(path.join(outDir, "base-400.b64"), "SENTINEL");
      if (symlinkOut) {
        fs.rmSync(path.join(outDir, "base-400.b64"));
        fs.writeFileSync(path.join(dir, "outside.b64"), "OUTSIDE");
        fs.symlinkSync(path.join(dir, "outside.b64"), path.join(outDir, "base-400.b64"));
      }
    }
    const argv = [gen, missingWeb ? path.join(dir, "nope") : web, outDir];
    if (extraArg) argv.push("extra");
    const child = spawn("node", argv, { env: { ...process.env, STUB_MODE: stubMode } });
    let out = "";
    child.stdout.on("data", (x) => { out += x; });
    child.stderr.on("data", (x) => { out += x; });
    child.on("close", (code) => {
      const files = fs.existsSync(outDir) && fs.statSync(outDir).isDirectory() ? fs.readdirSync(outDir).sort() : [];
      resolve({
        code, out, dir, files,
        sentinel: files.includes("base-400.b64") && !symlinkOut ? fs.readFileSync(path.join(outDir, "base-400.b64"), "utf8") : null,
        outside: symlinkOut ? fs.readFileSync(path.join(dir, "outside.b64"), "utf8") : null,
        ttf: (n) => files.includes(n) ? fs.readFileSync(path.join(outDir, n), "utf8") : "",
        outExists: fs.existsSync(outDir),
      });
    });
  });
}
const cleanFail = (r) => r.code !== 0 && /gen-card-fonts: FAIL/.test(r.out) && !/\n\s+at /.test(r.out);
const untouched = (r) => r.sentinel === "SENTINEL" && r.files.length === 1;

const normal = await run();
ok("normal exit 0", normal.code === 0, normal.out.slice(-300));
ok("normal 48 b64 + 48 ttf, no leftovers", normal.files.filter((f) => f.endsWith(".b64")).length === 48 &&
  normal.files.filter((f) => f.endsWith(".ttf")).length === 48 && normal.files.length === 96, normal.files.join(","));
ok("base charset has en dict strings", normal.ttf("base-400.ttf").includes(String.fromCodePoint(0xe000 + LANGS.indexOf("en"))));
ok("arabic charset has ar dict strings", normal.ttf("arabic-400.ttf").includes(String.fromCodePoint(0xe000 + LANGS.indexOf("ar"))));
ok("report total line", /total base64 bytes/.test(normal.out));

for (const [name, opts] of [
  ["missing dictionary", { dropDict: "ka" }],
  ["corrupt dictionary", { mutateDict: "{nope" }],
  ["non-string asset value", { mutateDict: { assets: { gold: 5 }, ui: {} } }],
  ["assets not object", { mutateDict: { assets: [], ui: {} } }],
  ["symlinked dictionary", { symlinkDict: "ka" }],
  ["missing source font", { dropFont: "NotoSansGeorgian-Bold.ttf" }],
  ["subset fails mid-run", { stubMode: "fail-arabic" }],
  ["garbage subset output", { stubMode: "garbage" }],
  ["extra argument", { extraArg: true }],
]) {
  const r = await run(opts);
  ok(`${name}: clean FAIL`, cleanFail(r), `code=${r.code} out=${r.out.slice(-200)}`);
  ok(`${name}: previous set untouched, no leftovers`, untouched(r), r.files.join(","));
}

const mw = await run({ missingWeb: true });
ok("missing webRoot: clean FAIL", cleanFail(mw), mw.out.slice(-200));
ok("missing webRoot: previous set untouched", untouched(mw), mw.files.join(","));

const of = await run({ outIsFile: true });
ok("outDir is a file: clean FAIL", cleanFail(of), of.out.slice(-200));

const so = await run({ symlinkOut: true });
ok("symlinked output target: clean FAIL", cleanFail(so), so.out.slice(-200));
ok("symlinked output target: outside untouched", so.outside === "OUTSIDE");

console.log(`combined151 gen-card-fonts: ${pass} pass, ${fail} fail (langs=${LANGS.length}, fonts=${FONT_FILES.length})`);
process.exit(fail ? 1 : 0);
