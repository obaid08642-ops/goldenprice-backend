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
  // Sitemap must be an absolute URL; with no site configured a relative
  // "Sitemap: /sitemap.xml" is invalid and can be dropped/misread, so the
  // line is omitted rather than emitted broken.
  const sitemap = base ? `\nSitemap: ${base}/sitemap.xml\n` : "";
  return new Response(`User-agent: *\nAllow: /\n\n${rules}\n${sitemap}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
