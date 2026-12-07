# AI Crawler Policy — Radar Price

**Status:** adopted 2026-12-07 (Phase 8, §8.7). **Posture: allow-all, on purpose.**
Radar Price is a price-discovery product; being read, indexed and cited by AI
search and answer engines is the distribution strategy, not a risk to it. This
document is the explicit policy the Phase 0 audit found missing (gap 4.6): the
posture previously existed only implicitly as `Allow: /` lines in robots.txt.

## 1. The policy, by use class

| Use class | Policy | Named agents (robots.txt, both hosts) |
|---|---|---|
| Search retrieval (indexing for AI search answers) | **Allow** | OAI-SearchBot · Claude-SearchBot · PerplexityBot · Applebot · Googlebot / Bingbot (classic indexes that feed AI Overviews / AI Mode / Copilot) |
| User-triggered retrieval (fetch at a user's request) | **Allow** | ChatGPT-User · Claude-User · Perplexity-User |
| Model training | **Allow** | GPTBot · ClaudeBot · CCBot · Google-Extended · Applebot-Extended · Meta-ExternalAgent |

Every named agent carries an explicit `Allow: /` group in robots.txt on both
hosts (verified live 2026-12-07), on top of the wildcard allow. There is no
`Disallow` for any AI agent anywhere in the file, and GEO Optimizer's audit
independently reports `bot_blocks: []` on both hosts.

## 2. Published policy surfaces

- `robots.txt` (both hosts) — the machine-readable rules above.
- `/.well-known/ai.txt` (both hosts, shipped by Phase 8) — the same allow-all
  posture stated as an AI-permissions file, mirroring robots.txt.
- `llms.txt` (both hosts) — the site's own structure/content map for LLM
  consumers (optional surface per §8.6; maintained, never prioritised above
  crawlable HTML).
- This document — the human-readable policy of record.

If the posture ever changes (licensing, capacity), all four surfaces change in
the same PR; a divergence between them is a defect.

## 3. Crawler verification — IP ranges, never UA strings

A User-Agent string is a claim, not evidence; anyone can send `GPTBot`.
A crawler is treated as genuine only when its source IP falls inside the
operator's officially published ranges (or the reverse-DNS suffix the operator
documents). Official sources, all verified reachable 2026-12-07:

- **OpenAI** — `https://openai.com/gptbot.json` (GPTBot),
  `https://openai.com/searchbot.json` (OAI-SearchBot),
  `https://openai.com/chatgpt-user.json` (ChatGPT-User).
- **Google** — `https://developers.google.com/static/crawling/ipranges/`
  (`common-crawlers.json`, `special-case-crawlers.json`,
  `user-triggered-fetchers.json`, `user-agents.json`).
- **Anthropic / Perplexity / Microsoft / Meta / Apple** — ranges and
  verification suffixes as published in each operator's crawler documentation
  (ClaudeBot, PerplexityBot, Bingbot, Meta-ExternalAgent, Applebot); consult
  the operator's current page at verification time, because endpoints move
  (Google's moved from `/search/apis/` to `/static/crawling/`).

**Verification procedure:** pull candidate crawler hits from the host's
request logs → group by claimed agent → match source IPs against the official
ranges above → report the genuine/spoofed split per agent. Spoofed traffic is
a security signal, not an SEO one; it is handled by the host's normal abuse
controls, never by tightening the allow policy for genuine agents.

**Open remainder (owner-bound):** running this procedure needs request-log
access. The Cloudflare API token was deleted by the owner (API answers 401),
so log-level verification cannot run agent-side today. It is carried on the
§16 sign-off checklist alongside the §1.3 console items: either the owner
re-issues a read-only Analytics token via the vault, or runs the Cloudflare
dashboard's verified-bot view himself. The policy and procedure above are
complete without it; only the first live verification pass waits.

## 4. Capacity note

Allow-all is sustainable at current shape: pages are static, prices are baked
at build time, and the batched deploy cadence rebuilds both hosts on a
2.5-hour grid — crawler load lands on Cloudflare's cache, not on an origin
application. If AI-crawler volume ever threatens the free-tier build or
bandwidth budget, the lever is cache TTL and rate rules at the edge, not
robots.txt blocks (which would cost the citations this policy exists to win).
