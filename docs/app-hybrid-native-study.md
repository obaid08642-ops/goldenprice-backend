# Hybrid native screens study — home / gold / silver / top assets
## Decision requested: approve or reject BEFORE implementation. Nothing here is built.

## Short answer
Not easy/quick/low-token. A real native home+gold+silver is a
medium-large build (weeks, not days), because "native screen" means
rebuilding the page's data, charts, i18n/RTL, ads and states in a
second UI stack — Capacitor itself has no native UI toolkit.

## What "native screen inside Capacitor" actually means
Capacitor renders WebView UI; native screens require one of:
1. **Custom native plugin views** (SwiftUI/UIKit + Jetpack Compose
   fragments presented over/inside the Capacitor bridge). Full
   control, two implementations, bridge contract to maintain.
2. **Capacitor + React Native/Flutter module** embedded for core
   screens. One extra stack, still a second app inside the app;
   bundle size, startup, plugin conflicts (push/AdMob duplicated).
3. **Native shell, WebView long tail** (option B in
   app-native-feel.md): home/gold/silver/alerts native, everything
   else WebView. Same cost drivers as 1/2 for those screens.

## Per-screen scope (what must be rebuilt natively)
Home: ticker, asset grid/list, search, country/language switch,
watchlist, ads (AdMob native formats), pull-refresh, skeleton,
offline cache. Gold/silver: hero price, karat table, buy/sell +
مصنعية calculator, chart (native chart lib), history ranges,
alerts creation, share card, local terms per country, FAQ/editorial.
Cross-cutting: 97-language strings (reuse dictionaries via JSON
export — feasible), RTL, numeral systems, theme, accessibility,
analytics, consent, deep-link routing between native↔WebView,
state sync (watchlist/alerts/settings shared storage).

## Data/API reuse (the good news)
Snapshot CDN + /api/overview + chart/history endpoints already serve
everything; native screens need no new backend. Prices, karats and
conversions are computed server/client-side today — native code must
reimplement or call the same formulas (karat, local units, zakat).
Estimated reuse: data 90%, strings 80%, UI logic 0–20%.

## Effort / time / token estimate (one dev + AI, both platforms)
| Scope | Effort | Calendar | Agent tokens (rough) |
|---|---|---|---|
| Prototype: 1 native gold screen, en/ar, no ads | 1–2 wk | 1–2 wk | 0.5–1.5M |
| Home+gold+silver, en/ar + top-8 langs, ads, alerts, charts | 4–8 wk | 1–2 mo | 2–5M |
| + top-10 assets, all 97 langs, widgets, offline | 8–14 wk | 2–3.5 mo | 5–10M |
Plus owner device testing + store review each release; native bugs
cannot be fixed by web deploy (the current shell's biggest advantage).

## Maintenance & store review
Two UI stacks forever: every price/feature change ships twice;
native release trains (review 1–7 days, rejection risk on
ads/privacy/metadata); WebView long tail must keep deep-link/state
parity. Apple 4.2 (minimum functionality) risk DROPS with native
screens; Google Play data-safety/AdMob declarations unchanged.

## Recommendation
Do not start hybrid until app metrics (installs, retention, ratings,
crash-free %) prove the app channel deserves it. Native-feel WebView
(this slice) captures most perceived quality at ~5% of the cost.
If approved later: prototype gold-only en/ar first, measure, then
decide home/silver. Owner approval required before any hybrid code.
