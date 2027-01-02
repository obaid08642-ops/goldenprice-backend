// Remaining design defects (owner audit 2027-01-01): single-row 58px
// mobile header, short bottom-nav labels in all 97 languages, desktop
// nav wraps instead of scrolling off-screen, bottom banners never stack.
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

const css = read("web/src/styles/global.css");
const base = read("web/src/layouts/Base.astro");
const labels = read("web/src/lib/bnav-labels.ts");

// 1. Single-row header at <=900px, V3 58px.
ok(css.includes('grid-template-areas:"brand country lang theme menu"'), "one-row header grid");
ok(/@media\(max-width:900px\)\{\n\.hd-in\{[^}]*height:58px/.test(css), "58px mobile bar");
ok(css.includes(".lg .lv{display:none}"), "live pill hidden on mobile bar");
ok(css.includes(".dd-cc .dd-bt{display:none}"), "country pill compact (flag+code)");

// 2. Short bnav labels: every shipped language present, none is the old
//    English-only fallback in the template.
const langFiles = [
  ...fs.readdirSync(path.join(root, "web/src/i18n/lang")),
  ...fs.readdirSync(path.join(root, "web/src/i18n/lang-world")),
].filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
ok(langFiles.length === 97, `97 languages (got ${langFiles.length})`);
for (const code of langFiles) {
  const key = code.includes("-") ? `"${code}"` : code;
  ok(labels.includes(`\n  ${key}: { home:`), `bnav labels for ${code}`);
}
ok(!base.includes(': "Home"}'), "no English Home fallback in template");
ok(base.includes("bnavLabels(lang).home"), "home label wired");
ok(css.includes(".bnav-l{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"), "one-line tab labels");
ok(css.includes(".bnav a,.bnav button{height:54px"), "fixed tab-bar height");

// 3. Desktop nav is ONE nowrap scroller row (post-#941 audit: wrap grew
//    the sticky header to a third row and deadened the fade mask).
ok(css.includes(".hd-nav .nav{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden}"), "nav one-row scroller");

// 4. Consent pending owns the bottom edge.
ok(css.includes('html[data-rp-consent="pending"] .geo'), "geo waits for consent");
ok(css.includes('html[data-rp-consent="pending"] .pwa'), "pwa waits for consent");

console.log(`design-remaining-20270101: ${n} assertions OK`);
