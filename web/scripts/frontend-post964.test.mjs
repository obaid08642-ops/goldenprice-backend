// Frontend/design/ads/speed audit post-#964 (2027-01-02, code+
// computation, no browser): consent inline comment strip, Base
// is:inline/style comments not shipped, Arabic-script letter-spacing
// reset (Safari/WebKit breaks joins), JS smooth-scroll honours
// reduced motion, theme pressed syncs on system change, desktop nav
// dropdown aria-expanded/focus, country/language filter empty state,
// offline page ar/en + auto-reconnect, print tables not clipped.
import assert from "node:assert";
import fs from "node:fs";
import zlib from "node:zlib";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 1) Consent JS: raw template keeps comments, emission strips
// full-line // comments (inline on every page, like the ad loader).
const consent = read("../src/lib/consent.ts");
const cm = consent.match(/const CONSENT_JS_RAW = `([\s\S]*?)`;/);
ok(!!cm, "CONSENT_JS_RAW template present");
ok(consent.includes("export const CONSENT_JS = CONSENT_JS_RAW.replace(/^\\s*\\/\\/.*$/gm, \"\");"),
  "emitted consent JS strips full-line comments");
const craw = Function("return `" + cm[1].replace(/\$\{[^}]*\}/g, "0") + "`")();
const cstrip = craw.replace(/^\s*\/\/.*$/gm, "");
new Function(cstrip); n++; // stripped emission parses
ok(!/^\s*\/\//m.test(cstrip), "no full-line comments survive consent stripping");
ok(craw.length - cstrip.length > 2000, "consent comments were >2 KB inline");
ok(zlib.gzipSync(cstrip).length < zlib.gzipSync(craw).length - 800,
  "consent gzip saving >800 B per page");
for (const k of ["__rpOnConsent", "showBanner", "watchTcf", "rpConsent", "cdn-cgi/trace"])
  ok(cstrip.includes(k), `consent behaviour kept: ${k}`);
// No string/regex literal may start a line with // in the raw template
// beyond the comments themselves (the strip is line-anchored).
for (const line of craw.split("\n"))
  if (/^\s*\/\//.test(line)) ok(!line.includes('"') || line.trim().startsWith("// "),
    `comment line is prose, not code: ${line.trim().slice(0, 40)}`);

const base = read("../src/layouts/Base.astro");
// 2) Base is:inline scripts + inline style ship no maintainer comments.
for (const m of base.matchAll(/<script is:inline>([\s\S]*?)<\/script>/g)) {
  ok(!/^\s*\/\//m.test(m[1]), "is:inline script ships no // comments");
  ok(!m[1].includes("/*"), "is:inline script ships no /* */ comments");
}
for (const m of base.matchAll(/<style is:global>([\s\S]*?)<\/style>/g))
  ok(!m[1].includes("/*"), "inline style ships no comments");

// 3) Arabic-script (and Devanagari) letter-spacing reset: Safari
// still applies tracking between joined letters, breaking words in
// .plabel/.adlabel/h1 on the owner's iPhone.
const css = read("../src/styles/global.css");
for (const l of ["ar", "bal", "ckb", "fa", "ps", "sd", "ur", "hi", "mr", "ne"])
  ok(css.includes(`:lang(${l}) *`), `letter-spacing reset covers :lang(${l})`);
ok(/letter-spacing:normal!important/.test(css), "letter-spacing reset is normal !important");

// 4) JS smooth scrolling honours prefers-reduced-motion.
ok(base.includes('behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"'),
  "bnav More scroll respects reduced motion");
const live = read("../src/scripts/live.ts");
ok(live.includes('behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"'),
  "push panel scroll respects reduced motion");
ok(!/behavior: "smooth"/.test(base) && !/behavior: "smooth"/.test(live),
  "no unconditional JS smooth scroll left");

// 5) Theme toggle pressed state follows OS scheme changes.
ok(base.includes('matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemePressed)'),
  "theme pressed syncs on system scheme change");

// 6) Desktop nav dropdowns: opening one resets the others'
// aria-expanded; Escape returns focus to the trigger.
ok(base.includes("w.querySelector(\".nvt\")?.setAttribute(\"aria-expanded\", \"false\")"),
  "opening a nav dropdown resets sibling aria-expanded");
ok(base.includes("suppressFocusOpen = true; trigger.focus()"),
  "Escape returns focus to nav trigger without reopening");

// 7) Country/language filter: empty state + live result count.
ok(base.includes('class="dd-empty"'), "dropdown empty-state row in markup");
ok(base.includes('role="status"'), "dropdown result count is a live region");
ok(base.includes("emptyRow.hidden = visCount !== 0"), "empty row shows exactly at zero results");
ok(css.includes(".dd-empty{"), "dd-empty styled");
ok(css.includes(".dd-count{"), "dd-count styled");

// 8) Offline page: ar/en by navigator language, auto-reconnect,
// viewport-fit + safe-area padding.
const off = read("../public/offline.html");
ok(off.includes("viewport-fit=cover"), "offline viewport-fit cover");
ok(off.includes("safe-area-inset"), "offline safe-area padding");
ok(off.includes("غير متصل"), "offline Arabic copy present");
ok(off.includes('addEventListener("online"'), "offline auto-reloads on reconnect");
ok(off.includes("navigator.language"), "offline picks language from browser");

// 9) Print: scrollable table wrappers must not clip columns.
ok(base.includes("body .tbl{overflow:visible"), "print table wrapper overflow visible");

console.log(`frontend-post964: ${n} assertions OK`);
