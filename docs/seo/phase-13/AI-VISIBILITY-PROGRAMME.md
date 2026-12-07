# Phase 13 — AI visibility measurement (§13.3) + the §8.1 panel extension

**Date:** 2026-12-07 · §13.3 requires a **repeatable prompt-testing
dataset** across **ChatGPT · Gemini · Perplexity · Claude · Copilot ·
Grok**, measuring **brand mentions · URL citations · citation
frequency · correctness of cited prices · competitor mentions ·
share of citations · referral visits · citation stability over
time**, with consistent prompts and testing dates, and the explicit
caution that one successful answer is not proof of stable visibility.

The instrument is the weekly panel (`gp-growth/AI-VISIBILITY-PANEL.md`,
cron `radar-price-ai-visibility-panel`, Mondays ~09:52 Riyadh —
verified enabled; body updated this phase to match the extension).
Phase 8 (§8.1) had closed the five original engines agent-side and
named the extension — **AI Mode, Claude, Grok** — as Phase 13's carry
(gap 4.4). This phase executes it.

## 1. The extension (executed 2026-12-07)

| Change | Detail |
|---|---|
| **Claude added** | Runs every prompt that runs ChatGPT (11 prompts). Retrieval character recorded in the panel doc: own search partners, conservative citation behaviour |
| **Grok added** | Same 11 prompts. X + web retrieval, fast on news-shaped queries |
| **Google AI Mode added** | English prompts 1–7 only (EN/US-first surface); a run where it is not offered logs "not offered", never a silent skip |
| **Grid** | 65 → **101 rows/week** (15 fixed verbatim prompts × 5–8 surfaces) |
| **Price check field** | §13.3's "correctness of cited prices" was previously only free-text in the panel's Notes. Now a structured per-row verdict: **correct / stale / wrong / no price**, against our live price at run time, with the source of a non-ours number named in Notes |
| **Share of citations** | New weekly per-engine metric: rows citing us ÷ rows citing any source — our slice of the citation pool that actually formed |
| **Citation stability** | New weekly per-engine metric: of last week's cited cells, the fraction still cited — the operational form of the plan's "one answer is not proof" rule. First computable at the second real reading |
| **Referral visits** | Defined as a monthly GA4 read (panel §7): sessions from AI-surface referrers, reported alongside the panel, never merged into citation rate |

The plan's measure list maps 1:1: brand mentions = the panel's
*Named?* field (prompts 6/12) · URL citations = *Cited?* + *Our URL
cited* · citation frequency = the weekly citation rate · correctness
= Price check · competitor mentions = *Competitors cited* (≤3, in
order) · share = share of citations · referral visits = panel §7 ·
stability = citation stability.

## 2. Official AI visibility reports

§13.3 says to use official reports where available. Position today:
no engine offers us an official publisher-side citation report for
these surfaces; the closest official surface is Search Console's
performance data for Google (owner console, aggregate — it does not
break out AI Mode/AIO citations per prompt). The panel therefore
remains the instrument of record; if an official per-engine report
launches, it is adopted alongside, and the panel's fixed set is the
cross-check. Recorded so the absence is a decision, not an oversight.

## 3. The date-gated remainder — named, not fabricated

**The first real reading is due 2026-12-10 and has not happened.**
Nothing in this phase records a citation result: the panel file's
baseline table is pre-seeded for 2026-12-10, the cron's pre-gate run
records observables under the documented "not yet measurable"
expectation (the site was <48 h old at the panel's design; a
pre-baseline zero measures the launch, not the GEO work — panel §5).
The series starts at the 2026-12-10 reading, per engine, with the
extended grid and the new fields from its first row.

**Carry state:** gap 4.4 closes when the 2026-12-10 reading lands in
the panel file (cron-driven, owner-visible in the worker chat). The
§16 checklist inherits: (i) confirm the first reading ran on the
extended grid; (ii) first stability figure at the second reading;
(iii) first referral-visits line at the first monthly read.
