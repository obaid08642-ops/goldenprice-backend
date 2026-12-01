// One config list for every named crawler: search engines and AI/search-answer
// bots are all explicitly allowed (owner decision: default allow).
const CRAWLERS = [
  "Googlebot", "Bingbot", "Applebot", "YandexBot", "Baiduspider", "Naverbot",
  "Seznambot", "DuckDuckBot",
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "CCBot", "Applebot-Extended", "Meta-ExternalAgent",
];
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  const rules = CRAWLERS.map((ua) => `User-agent: ${ua}\nAllow: /`).join("\n");
  return new Response(`User-agent: *\nAllow: /\n\n${rules}\n\nSitemap: ${base}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain" } });
}
