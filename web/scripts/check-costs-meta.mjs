// check-costs-meta.mjs — audit 2026-12-25: the shortest composed costs
// pages (zh one-section, 47-49 chars) shipped a meta description and
// WebPage node under the 50-char standard #821 applied to the Dataset
// description only. Pins the lengthening contract in costs.astro:
// metaDescription lengthens only a short description with the page's own
// source line (never a repeated costs_note), Base and the WebPage node
// use it, and the visible intro keeps the original description.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "src/pages/[lang]/[country]/costs.astro"), "utf8");

assert.match(src, /const metaDescription = description\.length >= 50 \? description/);
assert.match(src, /\$\{description\} \$\{t\(lang, "costs_source", \{ src: sourceDbName\(lang\) \}\)\}/);
const metaBlock = src.slice(src.indexOf("const metaDescription"), src.indexOf("const datasetDescBase"));
assert.ok(!metaBlock.includes("costs_note"), "meta lengthening must not repeat costs_note");
assert.ok(src.includes("name: title, description: metaDescription, inLanguage"), "WebPage must use metaDescription");
assert.ok(src.includes("description={metaDescription}"), "Base meta must use metaDescription");
assert.ok(src.includes("<p>{description}</p>"), "visible intro keeps original description");
console.log("check-costs-meta: PASS");
