// Robots crawler-list contract (audit 2026-12-23, visibility scan).
// Share-preview fetchers (facebookexternalhit, Twitterbot, LinkedInBot,
// Slackbot-LinkExpanding, Discordbot, TelegramBot, WhatsApp,
// Pinterestbot) and the Mojeek/Petal search crawlers were covered only
// by the "*" group, and Yeti (added 2026-12-23) was pinned by no guard.
// Naming a crawler keeps the explicit Allow — including
// Allow: /api/card/ for the og:image preview fetchers read — applying
// to it directly. Run: node web/scripts/robots-preview.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "robots.txt.ts");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const TOKENS = [
  "Yeti",
  "facebookexternalhit", "Twitterbot", "LinkedInBot", "Slackbot-LinkExpanding",
  "Discordbot", "TelegramBot", "WhatsApp", "Pinterestbot",
  "MojeekBot", "PetalBot",
  // Card fetchers the share-card function recognises by UA
  // (2026-12-23): robots must name them too.
  "Redditbot", "SkypeUriPreview", "vkShare", "Embedly", "Iframely",
];
for (const ua of TOKENS)
  check(`crawler list names ${ua}`, src.includes(`"${ua}"`));

check("no duplicate crawler tokens", (() => {
  const list = (src.match(/const CRAWLERS = \[([\s\S]*?)\];/)?.[1] ?? "")
    .replace(/\/\/.*$/gm, "");
  const tokens = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return tokens.length > 0 && new Set(tokens).size === tokens.length;
})());
check("og:image Allow /api/card/ kept", src.includes('"/api/card/"'));
check("machine-path Disallow set kept",
  ["/api/", "/v1/", "/embed/", "/boot/", "/i18n-data/"].every((d) => src.includes(`"${d}"`)));
check("Sitemap line kept", src.includes("Sitemap:"));

if (fails) { console.log(`robots-preview: ${fails} FAIL`); process.exit(1); }
console.log("robots-preview: OK");
