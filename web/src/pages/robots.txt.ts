// One config list for every named crawler: search engines and AI/search-answer
// bots are all explicitly allowed (owner decision: default allow). Naming a
// crawler also protects it from any future blanket rule and from host-level
// crawler controls that key off the agent name (audit 2026-12-17, lane 2 §8:
// Bytespider, Amazonbot, cohere-ai, Diffbot and FacebookBot were covered only
// by the "*" group).
const CRAWLERS = [
  "Googlebot", "Bingbot", "Applebot", "YandexBot", "Baiduspider", "Naverbot", "Yeti",
  "Seznambot", "DuckDuckBot",
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "CCBot", "Applebot-Extended", "Meta-ExternalAgent",
  "Bytespider", "Amazonbot", "cohere-ai", "Diffbot", "FacebookBot",
  // Phase 4 indexing (2026-12-19): documented AI search/user-fetch/training
  // tokens that were covered only by "*" — naming them protects citation
  // fetchers (DuckAssistBot, MistralAI-Index/User, YouBot) the same way.
  "DuckAssistBot", "MistralAI-Index", "MistralAI-User", "MistralAI-Training", "YouBot", "AI2Bot",
  // Visibility pass 2026-12-20: documented fetch/index tokens still covered
  // only by "*": GoogleOther (Google non-search fetching), Meta's fetcher,
  // Bing's preview renderer and Brave's crawler.
  "GoogleOther", "Meta-ExternalFetcher", "BingPreview", "Bravebot",
  // AI-access pass 2026-12-21: operator-documented tokens still covered
  // only by "*" — OpenAI's ads crawler, Amazon's search/user fetchers,
  // Meta's web indexer, Google's agent/NotebookLM/Vertex fetchers and
  // Anthropic's agent token. Naming them keeps the explicit Allow (and
  // the machine-path Disallow repeat) applying to the fetchers AI
  // answers cite from, instead of relying on the "*" group alone.
  "OAI-AdsBot", "Amzn-SearchBot", "Amzn-User", "Meta-WebIndexer",
  "Google-Agent", "Google-GeminiNotebook", "Google-CloudVertexBot",
  "Claude-Agent",
  // Share-preview + remaining search pass 2026-12-23: the fetchers that
  // build the card when a price page is shared (facebookexternalhit is
  // Meta's documented preview token, distinct from FacebookBot above;
  // Twitterbot/Slackbot-LinkExpanding documented by X/Slack; LinkedInBot,
  // Discordbot, TelegramBot, WhatsApp, Pinterestbot reported in bot
  // lists) and two documented search crawlers (Mojeek, Huawei Petal)
  // were covered only by "*". Naming them keeps the explicit Allow —
  // including Allow: /api/card/ for the og:image they fetch — applying
  // to the preview fetch itself instead of relying on "*" alone.
  "facebookexternalhit", "Twitterbot", "LinkedInBot", "Slackbot-LinkExpanding",
  "Discordbot", "TelegramBot", "WhatsApp", "Pinterestbot",
  "MojeekBot", "PetalBot",
  // Card-fetcher pass 2026-12-23: the share-card function
  // (web/functions/api/card/[[path]].js) already recognises these
  // preview fetchers by UA and forwards them to the share document,
  // but robots named none of them — they were covered only by "*",
  // so the explicit Allow (including Allow: /api/card/ for the
  // og:image they fetch) did not apply to them directly, unlike
  // every other preview fetcher above. Tokens are the documented
  // UA names (Redditbot, SkypeUriPreview, vkShare, Embedly,
  // Iframely); Bluesky/Mastodon fetchers carry no single stable
  // token, so they stay on "*" deliberately.
  "Redditbot", "SkypeUriPreview", "vkShare", "Embedly", "Iframely",
  // Citation pass 2026-12-24: major model/search crawlers still covered
  // only by "*" — DeepSeek, Alibaba Qwen, Moonshot Kimi, Zhipu ChatGLM
  // and 01.AI Yi (the model makers whose answers cite price pages in
  // their home markets), Exa's search crawler (the retrieval layer
  // behind many AI answers), Amazon Bedrock's, Cohere's training
  // crawler (distinct from cohere-ai above) and AI2's Dolma crawler.
  // Tokens are the ones Google's own robots.txt named in its
  // __usage_ai-training group (read 2026-11-29), i.e. documented in a
  // primary robots file, not third-party bot lists. Grok is
  // deliberately absent: xAI publishes no crawler token, so a named
  // group for it would be invented — it stays on "*" like any
  // undocumented fetcher.
  "DeepSeekBot", "QwenBot", "KimiBot", "MoonshotBot", "ChatGLM-Spider",
  "YiBot", "ExaSearchBot", "bedrockbot", "cohere-training-data-crawler",
  "Ai2Bot-Dolma",
];
// Non-content machine paths only (audit 2026-12-17, lane 2 §7): JSON API
// proxies, the embed renderer and the per-language boot payloads. None of
// these prefixes can match a content page — every content URL starts with a
// language code (/{lang}/…) — so no price page is ever blocked here.
// Deliberately NOT disallowed: /mcp and /openapi.json (the AI/developer
// endpoints llms.txt advertises), /widget.js (the embeddable widget script)
// and /_astro/ (JS/CSS Google needs to render pages).
const DISALLOW = ["/api/", "/v1/", "/embed/", "/boot/", "/i18n-data/"];
// Visibility audit 2026-12-22: og:image for asset pages is /api/card/…,
// inside the disallowed /api/ prefix, so robots-respecting fetchers
// (FacebookBot, AI preview fetchers) could not fetch the share image the
// page itself advertises. Allow exactly that image prefix; the longer
// Allow wins over the /api/ Disallow in robots semantics.
const ALLOW = ["/api/card/"];
export function GET({ site }: { site?: URL }) {
  const base = (site?.toString() ?? "").replace(/\/$/, "");
  // Robots semantics: a crawler obeys only its most specific group, so the
  // Disallow lines must be repeated inside every named group — putting them
  // only under "*" would leave every named crawler free to crawl them.
  const group = (ua: string) =>
    [`User-agent: ${ua}`, "Allow: /", ...ALLOW.map((p) => `Allow: ${p}`), ...DISALLOW.map((p) => `Disallow: ${p}`)].join("\n");
  const rules = ["*", ...CRAWLERS].map(group).join("\n\n");
  // Sitemap must be an absolute URL; with no site configured a relative
  // "Sitemap: /sitemap.xml" is invalid and can be dropped/misread, so the
  // line is omitted rather than emitted broken.
  const sitemap = base ? `\n\nSitemap: ${base}/sitemap.xml\nSitemap: ${base}/news-sitemap.xml\n` : "\n";
  return new Response(`${rules}${sitemap}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
