// Citation answer-block contract (2026-12-24).
// Coins and currencies pages carried their computed figures scattered
// through tables/card grids with no single quotable paragraph under the
// H1, no speakable markup pointing at one, and Organization nodes with
// no @id (entity fragmentation). Robots named no crawler for the major
// non-US model makers (DeepSeek/Qwen/Kimi/ChatGLM/Yi), Exa, Bedrock,
// Cohere's training crawler or AI2 Dolma — they were covered only by
// "*". This pins: the direct-answer blocks (computed, gated, EN/AR
// only), speakable + publisher/creator @id, internal gold/methodology
// links, and the added robots tokens with no duplicates.
// Run: node web/scripts/citation-answer-blocks.test.mjs [webRoot]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] || join(here, "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const coins = read("src/pages/[lang]/[country]/coins.astro");
const curr = read("src/pages/[lang]/currencies.astro");
const robots = read("src/pages/robots.txt.ts");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

// Coins: computed answer (gram, melt spread, change, 52-week position),
// gated on real values, EN/AR only, source line, internal links.
for (const pin of [
  'id="direct-answer"', "answerText", "pos52", "fromHigh52",
  "goldIt.perf?.d30", "goldIt.perf?.y1", "goldIt.changePct",
  "pureCoins[0].pure / smallCoin.pure",
  "نطاق 52 أسبوعًا", "52-week range",
  "المصدر: قاعدة بيانات رادار الأسعار", "Source: Radar Price database",
  'url(lang, country.code, "gold")', "/methodology/",
  "SpeakableSpecification", '"#direct-answer"',
  '"@id": "https://radarprice.org/#organization"',
])
  check(`coins pins ${pin}`, coins.includes(pin));
check("coins answer gated on finite gram + >1 coin",
  coins.includes("Number.isFinite(gramVal) && pureCoins.length > 1"));
check("coins publisher carries no url field (canonical-origin pin)",
  !/publisher: \{[^}]*url:/.test(coins));

// Currencies: computed crosses through USD, reciprocal, gated legs.
for (const pin of [
  'id="direct-answer"', "answerText", "eurCross", "gbpCross", "jpyCross",
  "1 / localRate", "rows.length",
  "المصدر: قاعدة بيانات رادار الأسعار", "Source: Radar Price database",
  "/gold/", "/crypto/", "/methodology/",
  "SpeakableSpecification", '"#direct-answer"',
  '"@id": "https://radarprice.org/#organization"',
])
  check(`currencies pins ${pin}`, curr.includes(pin));
check("currencies answer gated on a real local rate",
  curr.includes("localRate != null ? (arC"));

// Robots: documented tokens added, list still duplicate-free, and no
// invented Grok token (xAI publishes none).
const TOKENS = [
  "DeepSeekBot", "QwenBot", "KimiBot", "MoonshotBot", "ChatGLM-Spider",
  "YiBot", "ExaSearchBot", "bedrockbot", "cohere-training-data-crawler",
  "Ai2Bot-Dolma",
];
for (const ua of TOKENS)
  check(`robots names ${ua}`, robots.includes(`"${ua}"`));
check("robots has no invented Grok token",
  !robots.includes('"GrokBot"') && !robots.includes('"Grok"'));
check("no duplicate crawler tokens", (() => {
  const list = (robots.match(/const CRAWLERS = \[([\s\S]*?)\];/)?.[1] ?? "")
    .replace(/\/\/.*$/gm, "");
  const tokens = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return tokens.length > 0 && new Set(tokens).size === tokens.length;
})());

if (fails) { console.log(`citation-answer-blocks: ${fails} FAIL`); process.exit(1); }
console.log("citation-answer-blocks: OK");
