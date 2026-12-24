// Dataset distribution guard contract (2026-12-24 publish blocker):
// schema.org allows Dataset.distribution as a single DataDownload OR a
// list of them; #835 shipped the methodology Local-Gap Dataset with the
// list form (Google's Dataset example shape), and check-schema read
// .contentUrl/.encodingFormat off the array itself, failing the world
// build on /en/methodology/ (18,954 pages) although both fields were
// present on the entry. The guard must accept both forms and still fail
// every entry missing either field — no weakening.
// Run: node web/scripts/check-schema-distribution.test.mjs
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "check-schema.mjs");
let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}${ok ? "" : " " + extra}`);
  if (!ok) fails++;
};

const ld = (node) => `<script type="application/ld+json">${JSON.stringify(node)}</script>`;

// Minimal /en/developers/ satisfying check-schema's developers pin, so a
// clean synthetic dist exits 0 and only the Dataset rule decides.
const developers = `<!doctype html><html><head><title>Developers | Radar Price</title>
<link rel="canonical" href="https://radarprice.org/en/developers/"></head><body>
<p>How do I get an API key? Request one from the developers page.</p>
${ld({ "@context": "https://schema.org", "@type": "WebPage", name: "Developers", description: "Radar Price developer API.", inLanguage: "en", url: "https://radarprice.org/en/developers/" })}
${ld({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
  { "@type": "ListItem", position: 1, name: "Radar Price", item: "https://radarprice.org/en/eg/" },
  { "@type": "ListItem", position: 2, name: "Developers", item: "https://radarprice.org/en/developers/" }] })}
${ld({ "@context": "https://schema.org", "@type": "WebAPI", name: "Radar Price API", provider: { "@type": "Organization", name: "Radar Price" }, inLanguage: "en" })}
${ld({ "@context": "https://schema.org", "@type": "Service", name: "Radar Price API", provider: { "@type": "Organization", name: "Radar Price" }, inLanguage: "en" })}
${ld({ "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "en", mainEntity: [
  { "@type": "Question", name: "How do I get an API key?", acceptedAnswer: { "@type": "Answer", text: "Request one from the developers page." } }] })}
</body></html>`;

const dataset = (distribution) => ({
  "@context": "https://schema.org", "@type": "Dataset",
  name: "Radar Price Local-Gap and Bar-Premium Series",
  description: "Gold bar premiums by size, buyback and used-gold discounts, making charge and taxes, and the observed local 24-karat gram price with its date, for every researched country.",
  url: "https://radarprice.org/en/methodology/#local-gap-series", inLanguage: "en",
  creator: { "@type": "Organization", name: "Radar Price", url: "https://radarprice.org/" },
  license: "https://radarprice.org/en/terms/",
  ...(distribution === undefined ? {} : { distribution }),
});
const methodology = (distribution) => `<!doctype html><html><head><title>Methodology | Radar Price</title>
<link rel="canonical" href="https://radarprice.org/en/methodology/"></head><body>
${ld(dataset(distribution))}</body></html>`;

function run(distribution) {
  const dist = mkdtempSync(join(tmpdir(), "check-schema-dist-"));
  mkdirSync(join(dist, "en", "developers"), { recursive: true });
  mkdirSync(join(dist, "en", "methodology"), { recursive: true });
  writeFileSync(join(dist, "en", "developers", "index.html"), developers);
  writeFileSync(join(dist, "en", "methodology", "index.html"), methodology(distribution));
  const r = spawnSync(process.execPath, [guard, dist], { encoding: "utf8" });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}

const csv = { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: "https://radarprice.org/data/local-gap.csv" };

// Positive: the exact #835 list form that blocked the world build.
let r = run([csv]);
check("list distribution with contentUrl+encodingFormat passes", r.status === 0, r.out);
// Positive: the single-object form other Datasets already ship.
r = run(csv);
check("object distribution with contentUrl+encodingFormat passes", r.status === 0, r.out);
// Positive: no distribution at all stays allowed (unchanged rule).
r = run(undefined);
check("absent distribution passes", r.status === 0, r.out);

// Negative: each missing field, in list form, must still fail loud.
r = run([{ "@type": "DataDownload", encodingFormat: "text/csv" }]);
check("list entry missing contentUrl fails", r.status !== 0 && r.out.includes("/en/methodology/: Dataset distribution missing contentUrl/encodingFormat"), r.out);
r = run([{ "@type": "DataDownload", contentUrl: "https://radarprice.org/data/local-gap.csv" }]);
check("list entry missing encodingFormat fails", r.status !== 0 && r.out.includes("Dataset distribution missing contentUrl/encodingFormat"), r.out);
// Negative: a bad second entry must not hide behind a good first one.
r = run([csv, { "@type": "DataDownload", encodingFormat: "application/json" }]);
check("second list entry missing contentUrl fails", r.status !== 0 && r.out.includes("Dataset distribution missing contentUrl/encodingFormat"), r.out);
// Negative: empty list and bad object form keep failing.
r = run([]);
check("empty distribution list fails", r.status !== 0, r.out);
r = run({ "@type": "DataDownload", encodingFormat: "text/csv" });
check("object distribution missing contentUrl fails", r.status !== 0 && r.out.includes("Dataset distribution missing contentUrl/encodingFormat"), r.out);

console.log(fails ? `check-schema-distribution: ${fails} FAIL` : "check-schema-distribution: all OK");
process.exit(fails ? 1 : 0);
