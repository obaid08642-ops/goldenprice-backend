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
  src.includes('description: fullCosts ? `${description} ${t(lang, "costs_note")}` : description'));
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
const sectionWord = (n) => `actual section${n === 1 ? "" : "s"}`;
check("one section reads singular", sectionWord(1) === "actual section");
check("three sections read plural", sectionWord(3) === "actual sections");

console.log(fails ? `costs-dataset-note FAIL (${fails})` : "costs-dataset-note OK");
process.exit(fails ? 1 : 0);
