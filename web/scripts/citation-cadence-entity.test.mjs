// Citation cadence + entity contract (audit 2026-12-24).
// Live proof: world gold page direct answer said "every 20 seconds"
// (a1 cadence rewrite) while its FAQ (a3) and llms.txt said 30s; the
// poller in live.ts checks precious/energy/crypto-alt every 20s and
// BTC/ETH every 15s. FAQ, Dataset description and both llms files must
// state 20s for fast markets. Organization publisher/creator must carry
// one apex @id instead of per-host language-root URLs.
// Run: node web/scripts/citation-cadence-entity.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, "..", p), "utf8");
const asset = read("src/components/AssetPage.astro");
const llms = read("src/pages/llms.txt.ts");
const llmsFull = read("src/pages/llms-full.txt.ts");
let fails = 0;
const check = (name, ok) => { console.log(`${ok ? "OK  " : "FAIL"} ${name}`); if (!ok) fails++; };
check("llms.txt fast cadence 20s", llms.includes("crypto prices every 20 seconds") && !llms.includes("every 30 seconds"));
check("llms-full.txt fast cadence 20s", llmsFull.includes("crypto prices every 20 seconds") && !llmsFull.includes("every 30 seconds"));
check("a3 rewrite first 30 -> 20", asset.includes('const a3Cadence = t(lang, "a3").replace("30", "20");'));
check("FAQ uses a3Cadence", asset.includes('[t(lang, "q3"), a3Cadence]'));
check("Dataset description uses a3Cadence", asset.includes("${a3Cadence}`"));
check("no raw a3 left in AssetPage", !asset.includes('t(lang, "a3")') || asset.split('t(lang, "a3")').length === 2);
check("org @id apex x4 (publisher+author+reviewedBy+creator)", asset.split('"@id": "https://radarprice.org/#organization"').length === 5 && asset.includes("publisher:") && asset.includes("author:") && asset.includes("reviewedBy:"));
check("org url apex, not lang root", !asset.includes('name: "Radar Price", url: absLangUrl(lang, "/")'));
// Functional: first-30 rewrite on real dictionary shapes.
const rw = (s) => s.replace("30", "20");
check("en a3", rw("every 30 seconds on fast markets. Bitcoin update every 15 seconds.") === "every 20 seconds on fast markets. Bitcoin update every 15 seconds.");
check("zh a3 attached digits", rw("每30秒检查。Bitcoin每15秒更新。") === "每20秒检查。Bitcoin每15秒更新。");
if (fails) { console.error(`citation-cadence-entity: ${fails} FAIL`); process.exit(1); }
console.log("citation-cadence-entity OK");
