// Costs Dataset description contract (audit 2026-12-24).
// The composed (non-full) costs description already ends with the
// costs_note sentence, and the Dataset JSON-LD appended costs_note
// again unconditionally — so the structured-data description of every
// non-full costs page (163 of 182 countries with costs data) repeated
// the sentence verbatim, e.g. live /en/ru/costs/, /en/eg/costs/ and
// /en/us/costs/. Only the full template (fuel + electricity + Big Mac,
// 19 countries), whose costs_desc carries no note, may append it.
// Same page, same class: the English editorial paragraph printed
// "1 actual sections" for the 96 one-section countries.
// Follow-on (apex publish blocked 2026-12-24): without the duplicate, the
// shortest composed Dataset descriptions fall under check-schema's
// 50-char standard — zh one-section pages /zh/au/costs/ 49,
// /zh/ca//nz//sg/ 48, /zh/us/ 47. Only a short Dataset description is
// lengthened, with the page's own source line and update date (the
// cities-page precedent), never by repeating costs_note.
// Run: node web/scripts/costs-dataset-note.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "[lang]", "[country]", "costs.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("composed description still ends with costs_note",
  src.includes('join(" · ")} — ${name} (${country.cur}). ${t(lang, "costs_note")}`'));
check("Dataset appends costs_note only for the full template",
  src.includes('const datasetDescBase = fullCosts ? `${description} ${t(lang, "costs_note")}` : description;'));
check("short Dataset description lengthened with source line and date",
  src.includes('const datasetDescription = datasetDescBase.length >= 50 ? datasetDescBase') &&
  src.includes('t(lang, "costs_source", { src: sourceDbName(lang) })') &&
  src.includes('t(lang, "costs_asof", { date: costsModified })'));
check("Dataset node uses the lengthened description",
  src.includes('"@type": "Dataset", name: title, description: datasetDescription,'));
check("no unconditional Dataset costs_note append remains",
  !src.includes('description: `${description} ${t(lang, "costs_note")}`'));
check("editorial paragraph singularises one section",
  src.includes('actual section${costSections.length === 1 ? "" : "s"} for'));
check("no bare plural sections template remains",
  !src.includes("actual sections for"));

// Simulate both branches with the live English strings.
const note = "These figures change slowly, may be delayed at times, and are shown only where a published source exists.";
const composed = `Big Mac price — Russia (RUB). ${note}`;
const full = "Latest pump prices, household electricity tariff and Big Mac price in United Arab Emirates, in AED, with sources.";
const dataset = (fullCosts, description) => (fullCosts ? `${description} ${note}` : description);
check("non-full: note appears exactly once",
  dataset(false, composed).split(note).length - 1 === 1);
check("full: note appended exactly once",
  dataset(true, full).split(note).length - 1 === 1);
// Simulate the 50-char lengthening with the real zh strings that blocked
// the apex publish (one Big Mac section, short country names).
const zhNote = "这些数字变化缓慢，有时可能会延迟，仅在有已发布来源时显示。";
const zhSource = "来源：Radar Price 数据库";
const lengthen = (base, modified) => (base.length >= 50 ? base
  : `${base} ${zhSource}${modified ? ` · 数据截至${modified}` : ""}`);
for (const [name, cur, len] of [["澳大利亚", "AUD", 49], ["加拿大", "CAD", 48], ["新西兰", "NZD", 48], ["新加坡", "SGD", 48], ["美国", "USD", 47]]) {
  const base = `巨无霸价格 — ${name} (${cur}). ${zhNote}`;
  check(`zh ${cur} base is ${len} chars (under 50)`, base.length === len);
  check(`zh ${cur} lengthened to >= 50, note still once`,
    lengthen(base, "2026-07-01").length >= 50 &&
    lengthen(base, null).length >= 50 &&
    lengthen(base, "2026-07-01").split(zhNote).length - 1 === 1);
}
check("long Dataset description left unchanged",
  lengthen(composed, "2026-07-01") === composed);
const sectionWord = (n) => `actual section${n === 1 ? "" : "s"}`;
check("one section reads singular", sectionWord(1) === "actual section");
check("three sections read plural", sectionWord(3) === "actual sections");

console.log(fails ? `costs-dataset-note FAIL (${fails})` : "costs-dataset-note OK");
process.exit(fails ? 1 : 0);
