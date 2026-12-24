// Costs country-code integrity guard (audit 2026-12-24).
// Greece's documented household-gas row shipped as
// src/data/costs-extra/EL.json — EL is the Eurostat geo code, while the
// site publishes Greece as GR — so costsFor("GR") never saw it and
// /en/gr/costs/ omitted household gas while claiming a missing section
// means no documented figure exists. costs.json also carried EA (the
// euro-area aggregate) as an unreachable pseudo-country electricity row.
// Run: node web/scripts/costs-extra-country.test.mjs [repo-root]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const exists = (p) => existsSync(join(root, p));

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("Greece costs-extra row is filed under GR", exists("web/src/data/costs-extra/GR.json"));
check("Eurostat alias EL is not filed as a country", !exists("web/src/data/costs-extra/EL.json"));

let gr = null;
try { gr = JSON.parse(read("web/src/data/costs-extra/GR.json")); } catch { /* reported below */ }
check("GR household gas figure is the documented 0.0771 EUR/kWh",
  gr?.gas?.kwh === 0.0771 && gr?.gas?.cur === "EUR" && gr?.gas?.period === "2026-S1");
check("GR household electricity figure survives the rename",
  gr?.electricity?.kwh === 0.2401 && gr?.electricity?.cur === "EUR");

let costs = null;
try { costs = JSON.parse(read("web/src/data/costs.json")); } catch { /* reported below */ }
check("costs.json carries no EA aggregate country row",
  !!costs && !Object.hasOwn(costs.electricity || {}, "EA"));
check("costs.json Greece electricity row remains under GR",
  costs?.electricity?.GR?.kwh === 0.2401);

const checker = exists("web/scripts/check-costs.mjs") ? read("web/scripts/check-costs.mjs") : "";
check("check-costs rejects unpublished costs row keys",
  checker.includes("costs row key is not a published country code"));
check("check-costs rejects aggregate keys in automated costs.json",
  checker.includes("aggregates such as EA must not ship as countries"));

const fetcher = exists("web/scripts/fetch-costs.py") ? read("web/scripts/fetch-costs.py") : "";
check("fetch-costs maps EL to GR and skips the EA aggregate",
  fetcher.includes('{"EL": "GR", "UK": "GB"}') && fetcher.includes('cc != "EA"'));

if (fails) {
  console.error(`costs-extra-country: ${fails} FAIL`);
  process.exit(1);
}
console.log("costs-extra-country OK");
