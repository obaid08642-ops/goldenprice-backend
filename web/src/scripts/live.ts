// Browser side: live prices, unit switch, chart, converter, calculators, search, geo suggestion.
// The page is already complete HTML without this script (first paint = build-time data).
import { ASSETS, perUnit, TROY_OZ_G } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { registerDict, t, assetLabel } from "../i18n/ui";
import { countryName, fmt, pct } from "../lib/format";
import { absStamp, renderBars, renderCurrencies, renderHero, renderHomeCatRest, renderMarkets, renderMarketsAll, renderRates, renderLocalGram, renderBeforeYouBuy, renderSide, renderStats, renderTicker, renderUsed, renderWatchlist, renderWeights, local, type Ctx, renderBrief, videoEligibleFor } from "../lib/render";
import { assetHref } from "../lib/paths-core";
import { cleanWatchlist, encodeWatchlist, decodeWatchlist, mergeWatchlist } from "../lib/watchlist-sync";
import { calcMaking, defaultMakingPerGram, karatGramPrice, makingBoundsPerGram } from "../lib/making-calc";
import { track, trackOnce } from "./analytics";
import { haptic, optimistic, skeletonRows, skeletonTiles } from "./ux-motion";
// The chart renderer (./chart — Lightweight Charts, ~190 KB of this page's
// bundle) loads on first use instead of with the page: the hero price is
// the LCP element and must not wait on chart code to download or parse
// (§1.9). First use is the first paintChart() call, which the boot gate
// below already places after LCP; until then the reserved chart box stays
// empty — the same state a no-JS visitor sees.
let chartModulePromise: Promise<typeof import("./chart")> | null = null;
function loadChartModule() { return (chartModulePromise ??= import("./chart").catch((e) => { chartModulePromise = null; throw e; })); } // 0300: a failed chunk load must not poison every later paintChart for the session
import { plausibleStamp, sanitizeItemChangeSpark, sanitizeItemDates, sanitizeItemPrices, sanitizeItemStamps, sanitizeItemStats, sanitizeRates, type Data } from "../lib/api"; // 0530: the poll sanitizers getData() applies at build (see loadOnce); 0720: stamp plausibility too
import { createSnapshotFetcher } from "../lib/snapshot-client"; // Phase 4: snapshot CDN poll switch (off until boot.snapshot set)

// 0126: #623 unified <main id="main"> in every consumer; the staged
// copy still read the pre-#623 id "page" (no such id exists), which
// would throw at page.addEventListener and kill catmore/chart/search/poll.
const page = document.getElementById("main");
if (page) {
  const boot = JSON.parse(page.dataset.boot || "{}");
  // Search/geo/compare data lives in one cached file per language (/boot/<lang>.json),
  // not inlined into every page. Loaded lazily, and preloaded when the browser is idle.
  let staticsP: Promise<any> | null = null;
  let staticsCache: any = null;
  // 0300: read fetches get the same budget discipline as the 0255 form
  // POSTs (15 s, the polling-load budget). A hung one-shot GET used to
  // poison its cached promise for the whole session: loadStatic never
  // settled (search/share/compare dead, share losing its user-activation
  // window) and ensureFull's fullLoading never cleared (chart dead).
  const readSignal = () => { const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 15000); return { signal: ctl.signal, done: () => clearTimeout(tm) }; };
  // (named readJson, not fetchJson: the poll loader below already owns
  // that name with its 25 s + no-cache semantics — a duplicate const in
  // this scope would kill the whole script.)
  // 2026-12-19 chart outage: the backend was hibernating and answered
  // 503 (empty body) while waking; one attempt + silent catch left the
  // chart box empty with no retry until the poll backoff (x2 to 5 min)
  // happened to land after the wake. Retry spanning a cold wake and
  // treat non-OK as failure (a 503 JSON error body used to parse as
  // data and fail downstream shape checks instead).
  const readJson = async (u: string, init?: RequestInit) => {
    let lastErr: unknown;
    for (const d of [0, 4000, 12000]) {
      if (d) await new Promise((res) => setTimeout(res, d));
      const rs = readSignal();
      try {
        const x = await fetch(u, { ...init, signal: rs.signal });
        if (!x.ok) throw new Error(`HTTP ${x.status}`);
        return await x.json();
      } catch (e) { lastErr = e; } finally { rs.done(); }
    }
    throw lastErr;
  };
  // A failed statics load returns the empty shape for THIS caller but
  // clears the cached promise, so the next search/share retries instead
  // of inheriting one transient failure (idle preload included) forever.
  const loadStatic = () => (staticsP ??= (async () => {
    try { return (staticsCache = await readJson(boot.statics)); }
    catch { staticsP = null; return (staticsCache = { assets: [], countries: [], currencies: [] }); }
  })());
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => loadStatic(), { timeout: 3000 }); else setTimeout(loadStatic, 2500);
  const country = COUNTRIES.find((x) => x.code === boot.cc)!;
  const asset = ASSETS.find((x) => x.slug === boot.slug)!;
  let unit: string = boot.unit;
  let days = 1; // default range is 1D (owner requirement); synced to the markup .on button at init below
  let data: Data | null = null;
  let updatedAt = 0;
  const $ = (id: string) => document.getElementById(id);
  const ctx = (): Ctx => ({ lang: boot.lang, country, asset, unit, data: data!, retail: boot.retail, fuel: boot.fuel ?? null, gp: boot.gp ?? null, heroHref: boot.heroHref, h1: boot.h1, basis: boot.basis ?? null, gasTier: boot.gasTier ?? [] });
  const num = (id: string) => { const v = parseFloat(($(id) as HTMLInputElement)?.value || "0"); return Number.isFinite(v) && v > 0 ? v : 0; }; // 0300: every num() input is min="0" in markup, but typed -10 / 1e999 bypassed it (negative zakat/melt, Infinity results); making-calc already pos()-clamps
  // 0255: search matching folds diacritics like the header country
  // dropdown (Base.astro norm) — "dolar" must find "dólar" and unvowelled
  // Arabic a vowelled name; plain toLowerCase missed both.
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  // 0255: form POSTs get a 20 s budget like the read fetches; a hung
  // connection must surface the error message and release the
  // double-submit guard instead of leaving "…" forever.
  const postSignal = () => { const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000); return { signal: ctl.signal, done: () => clearTimeout(tm) }; };
  // 0305: alert targets were the last number inputs with no min and no
  // client validation — a typed -5 / 0 created a nonsense alert and
  // 1e999 sent target:null (JSON.stringify(Infinity)); the push form
  // even asked for notification permission before anyone looked at
  // the value. A price target must be finite and positive (the
  // factor-divided canonical value too, so a poisoned factor cannot
  // smuggle 0/Infinity past the raw check).
  const validTarget = (raw: string, factor: number): number | null => {
    const t = Number(raw) / factor;
    return Number.isFinite(t) && t > 0 ? t : null;
  };

  // ---- geo suggestion (never a forced redirect, so search engines and users keep the page they asked for) ----
  // Hoisted to the top of init and fed by the parse-time prefetch in
  // AssetPage.astro (window.__rpGeoTrace) so the bottom card appears
  // promptly. The target row is computed from the bundled
  // catalogue with the exact expressions the /boot/<lang>.json generator
  // uses (countryName + the langsFor rule), so the banner no longer waits on
  // the statics download either; text and target hrefs are unchanged.
  // Owner 2026-12-24: no in-flow reserve/info band. Every
  // no-suggestion outcome keeps the fixed bottom card hidden;
  // only a proven country mismatch shows it (out of flow, no CLS).
  const geoHide = () => {
    const g = $("geo"); if (!g) return;
    g.classList.remove("show", "info"); g.classList.add("gone");
  };
  (async () => {
    try {
      // 0310: storage access itself can throw (blocked site data); the
      // AssetPage prefetch already degrades to this fallback, but this
      // unguarded read then killed the banner outright. Blocked storage
      // means no stored preference — the yes/no handlers already guard
      // their writes, so the suggestion can still show and navigate.
      // Owner report 2026-12-26: a stored pref / dismissal suppressed the
      // card forever from EVERY country, so travelling (or a VPN switch)
      // never re-offered the IP country. The decision now needs the trace
      // country first: dismissal is scoped to the (page, IP) pair it was
      // refused for, and pref only suppresses when the saved explicit
      // choice IS the IP country. Legacy geo-dismissed="1" carries no
      // country, so it re-asks once and is overwritten scoped on dismiss.
      let dismissed = "", prefCc = "";
      try { dismissed = localStorage.getItem("geo-dismissed") || ""; } catch { /* blocked: no preference */ }
      try { prefCc = (/^\/[a-z-]+\/([a-z]{2})\//.exec(JSON.parse(localStorage.getItem("pref") || "null")?.path || "")?.[1] || "").toUpperCase(); } catch { /* malformed pref: ignore */ }
      // Same 1.5 s budget as the root router's trace fetch: a stalled trace
      // endpoint must not leave this hanging forever. The prefetched promise
      // cannot be aborted, so it is raced against the budget instead; the
      // fallback path keeps the original abort-controlled fetch (local dev,
      // prefetch blocked).
      // Consumption round 2: consent already resolved the IP country
      // into sessionStorage rp_region this session — reuse it instead
      // of a second /cdn-cgi/trace fetch per page.
      let cachedLoc = "";
      try { const r = sessionStorage.getItem("rp_region"); if (r && /^[A-Z]{2}$/.test(r)) cachedLoc = r; } catch { /* storage blocked */ }
      const early = cachedLoc ? Promise.resolve(`loc=${cachedLoc}`) : (window as any).__rpGeoTrace as Promise<string> | undefined;
      const txt = early
        ? await Promise.race([early, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("geo trace timeout")), 1500))])
        : await (async () => {
            const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 1500);
            try { return await fetch("/cdn-cgi/trace", { signal: ctl.signal }).then((r) => r.text()); } finally { clearTimeout(tm); }
          })();
      const loc = /loc=([A-Z]{2})/.exec(txt)?.[1];
      const found = COUNTRIES.find((x) => x.code === loc);
      if (!found || found.code === boot.cc) { geoHide(); return; }
      if (prefCc === found.code) { geoHide(); return; }
      try { const d = JSON.parse(dismissed); if (d && d.loc === found.code && d.cc === boot.cc) { geoHide(); return; } } catch { /* legacy "1": re-ask once, scoped below */ }
      const target = { code: found.code, name: countryName(boot.lang, found.code), cur: found.cur, lang: langsFor(found).includes(boot.lang) ? boot.lang : langsFor(found)[0] };
      // 0134: unhide before setting the role=status text (the 0126/0130
      // status-order class — this banner was the last path setting text
      // inside a display:none container, so it may never announce).
      $("geo")!.classList.remove("off", "info", "gone"); $("geo")!.classList.add("show");
      $("geo-text")!.textContent = boot.ui.geo_ask.replace("{country}", target.name).replace("{cur}", target.cur);
      $("geo-yes")!.textContent = boot.ui.geo_yes; $("geo-no")!.textContent = boot.ui.geo_no;
      // Keep the visitor on the same page in the target country ONLY when that
      // page is actually generated there; otherwise land on the country's home.
      // (Country pages exist for priced core assets; lite countries only for
      // the precious metals — gold included, it has its own page now; tail
      // assets live on /{lang}/p/{slug}/. The home view matches no branch, so
      // a home visitor simply lands on the target country's home.)
      const tc = COUNTRIES.find((x) => x.code === target.code);
      let targetHref = `/${target.lang}/${target.code.toLowerCase()}/`;
      if (boot.view === "rates") targetHref += "rates/";
      else if (boot.view === "calc") targetHref += "calculators/";
      else if (boot.view === "compare") { if (!tc?.lite) targetHref += "compare/"; }
      else if (boot.view === "asset") {
        const cur = ASSETS.find((x) => x.slug === boot.slug);
        if (cur?.tail) targetHref = `/${target.lang}/p/${cur.slug}/`;
        else if (cur && (cur.slug === "gold" || !tc?.lite || ["silver", "platinum", "palladium"].includes(cur.slug))) targetHref += `${cur.slug}/`;
      }
      $("geo-yes")!.onclick = () => { try { localStorage.setItem("pref", JSON.stringify({ path: targetHref })); } catch { /* storage blocked: cookie + navigation must still happen (0134) */ } try { document.cookie = "pref=" + encodeURIComponent(targetHref) + "; Path=/; Max-Age=31536000; SameSite=Lax; Secure"; } catch {} location.href = targetHref; }; // 0126: pref-cookie mirror restored (staged copy had dropped the main-line mirror; root-function gate depends on it)
      // Owner 2026-12-25: the X is a full refusal, identical to No.
      // Scoped 2026-12-26 to this (page, IP) pair: refused here forever,
      // but a different IP country is a new question, not a repeat nag.
      const geoDismiss = () => { try { localStorage.setItem("geo-dismissed", JSON.stringify({ cc: boot.cc, loc: found.code })); } catch { /* storage blocked: still dismiss (0134) */ } $("geo")!.classList.remove("show", "info"); $("geo")!.classList.add("gone"); };
      $("geo-no")!.onclick = geoDismiss;
      const geoX = $("geo-x"); if (geoX) geoX.onclick = geoDismiss;
    } catch { /* not on Cloudflare (local dev): no suggestion, card stays hidden */ geoHide(); }
  })();

  async function loadDicts() {
    // Dictionaries ride in the /boot/<lang>.json payload (field `dict`);
    // the separate /i18n-data/<lang>.json files were retired to free
    // dist file-count headroom (20,000-file Pages cap, 2026-12-10).
    // Parallel, and the page language reuses loadStatic()'s single fetch
    // (it was downloaded + parsed twice: once here, once at idle).
    // Perf 2026-12-19: every one of the 97 dictionaries carries the full
    // ui/assets/kw key set (verified, no missing/empty), so the English
    // fallback payload (~110 KB second /boot fetch on every non-English
    // page) is only fetched when the page language's own dict fails.
    try {
      const j = await loadStatic();
      if (j?.dict?.ui) { registerDict(boot.lang, j.dict); return; }
      throw new Error("dict missing");
    } catch {
      if (boot.lang === "en") return; // keep server-rendered text
      try { const j = await readJson(`/boot/en.json`); if (j?.dict?.ui) registerDict("en", j.dict); } catch { /* keep server-rendered text */ }
    }
  }

  // PageSpeed 2026-12-17: below-the-fold sections were re-rendered with
  // innerHTML on every poll (15-30 s) even while far off-screen — pure
  // parse/layout cost on the main thread (INP/TBT) for pixels nobody sees.
  // paintSection defers those sections until they approach the viewport
  // (600 px rootMargin, same margin the ad loader uses), then renders with
  // the LATEST ctx() at trigger time, so a deferred section is never stale
  // when it becomes visible and a unit switch is honoured on approach.
  // Hero/weights/side/stats/ticker stay immediate (above the fold / sticky).
  // No IntersectionObserver (old webview) => render immediately, as before.
  const deferredPaint = new Map<string, () => void>();
  let paintIO: IntersectionObserver | null = null;
  function paintSection(id: string, render: () => void) {
    const el = $(id);
    if (!el) return;
    if (!("IntersectionObserver" in window)) { render(); return; }
    const r = el.getBoundingClientRect();
    if (r.bottom > -600 && r.top < window.innerHeight + 600) {
      deferredPaint.delete(id);
      render();
      return;
    }
    deferredPaint.set(id, render);
    paintIO ??= new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const fn = deferredPaint.get(e.target.id);
        if (fn) { deferredPaint.delete(e.target.id); fn(); }
        paintIO!.unobserve(e.target);
      }
    }, { rootMargin: "600px" });
    paintIO.observe(el);
  }

  // 0315: unchanged-section skip. paint() runs when ANY symbol moved;
  // sections whose rendered HTML is byte-identical to what is on screen
  // (weights/stats/markets on a tick that moved another asset) were
  // still re-parsed via innerHTML, dropping focus/selection inside
  // them. Same compare-then-write the status table got in 0310.
  const setHtml = (el: HTMLElement | null, html: string) => {
    if (el && el.innerHTML !== html) el.innerHTML = html;
  };

  function paint() {
    if (!data) return;
    const c = ctx();
    { const tk = $("ticker")!; const fresh = new DOMParser().parseFromString(renderTicker(c), "text/html");
      const oldI = tk.querySelectorAll(".tk-i"), newI = fresh.querySelectorAll(".tk-i");
      if (oldI.length && oldI.length === newI.length) oldI.forEach((el, i) => { if (el.innerHTML !== newI[i].innerHTML) el.innerHTML = newI[i].innerHTML; }); // 0310: unchanged ticker items were re-parsed every poll
      else tk.innerHTML = renderTicker(c); }
    if (boot.view === "asset" || boot.view === "home") {
      setHtml($("hero"), renderHero(c));
      // Fullscreen chart overlay: the big live price that stays readable
      // while the chart is expanded (CSS shows it only in fullscreen).
      const fp = $("fs-price");
      if (fp) {
        const p = local(c, asset, unit), chg = data.items[asset.sym]?.changePct;
        setHtml(fp, p != null ? `<span class="n">${fmt(boot.lang, p)} <small>${country.cur}</small></span>${chg != null ? `<span class="n ${chg >= 0 ? "up" : "dn"}">${chg >= 0 ? "▲" : "▼"} ${pct(boot.lang, chg)}</span>` : ""}` : "");
      }
      if ($("weights")) setHtml($("weights"), renderWeights(c));
      if ($("side")) setHtml($("side"), renderSide(c));
      if ($("stats")) setHtml($("stats"), renderStats(c));
      paintSection("currencies", () => setHtml($("currencies"), renderCurrencies(ctx())));
      paintSection("markets", () => setHtml($("markets"), renderMarkets(ctx())));
      paintSection("bars", () => setHtml($("bars"), renderBars(ctx())));
      paintSection("used", () => setHtml($("used"), renderUsed(ctx())));
      // Target the wrapper, not the inner <section id="localgram"> that
      // renderLocalGram returns: since the wrapper was renamed to
      // localgram-wrap (duplicate-id fix), painting into #localgram nested
      // a second section#localgram inside the first on every poll.
      paintSection("localgram-wrap", () => setHtml($("localgram-wrap"), renderLocalGram(ctx())));
      paintSection("beforebuy-wrap", () => setHtml($("beforebuy-wrap"), renderBeforeYouBuy(ctx())));
    }
    // brief + its video slot defer together: fillVslot re-embeds the widget
    // that re-rendering brief wipes, so they must stay in the same step.
    paintSection("brief", () => { $("brief")!.innerHTML = renderBrief(ctx()); fillVslot(); });
    fillVslot(); // idempotent; a .vslot outside brief must not wait for brief
    paintSection("markets-all", () => setHtml($("markets-all"), renderMarketsAll(ctx())));
    paintSection("rates-table", () => { setHtml($("rates-table"), renderRates(ctx())); convert(); });
    if ($("calc") || $("makingcalc")) calc();
    if (boot.view === "compare") loadStatic().then(() => compare());
    renderWlStrip();
  // Watchlist sync-ready (Phase 7): portable code export/import, merge-only.
  (() => {
    const sec = $("watchlist"); if (!sec || $("wl-sync")) return;
    const ar = boot.lang === "ar";
    const row = document.createElement("div"); row.id = "wl-sync"; row.className = "chipsrow";
    const mk = (label: string) => { const b = document.createElement("button"); b.type = "button"; b.className = "chip2"; b.textContent = label; row.appendChild(b); return b; };
    mk(ar ? "نسخ كود المزامنة" : "Copy sync code").addEventListener("click", async (e) => {
      try { await navigator.clipboard.writeText(encodeWatchlist(wlRead())); (e.target as HTMLElement).textContent = "✓"; } catch {}
    });
    mk(ar ? "استيراد كود" : "Import code").addEventListener("click", () => {
      const code = prompt(ar ? "الصق كود مزامنة قائمة المتابعة" : "Paste watchlist sync code");
      const incoming = code ? decodeWatchlist(code) : null;
      if (!incoming) return;
      if (wlWrite(mergeWatchlist(wlRead(), incoming))) { renderWlStrip(); haptic("success"); }
    });
    sec.appendChild(row);
  })();
    // Lane C #2: the baked answer card + first FAQ answer carry the same
    // singlePrice as the hero, so they must move with it — a live hero
    // beside a build-time answer is two prices on one page. AssetPage
    // ships the a1 template (boot.ui.a1Tpl, {p} placeholder) only where
    // its price IS local(asset, boot.unit); administered local-fuel
    // answers keep their dated baked text instead.
    if (boot.ui.a1Tpl) {
      const p = local(c, asset, boot.unit);
      if (p != null) {
        const txt = boot.ui.a1Tpl.replace("{p}", fmt(boot.lang, p));
        page!.querySelectorAll("[data-live-a1]").forEach((el) => { if (el.textContent !== txt) el.textContent = txt; });
      }
    }
    stampChip();
  }

  // ---- freshness stamp (F2, lane C #3): the hero chip carries the
  // ABSOLUTE stamp of THIS asset's price (items[sym].t, else the payload
  // assembly time) — "Updated 2026-12-17 12:03 UTC", never a relative age
  // and never the bare label. The bare label read as "now" even when the
  // price had genuinely not moved for minutes (backend refresh is slower
  // than the poll cadence), which looked like a stalled page. The server
  // render already ships this stamp; stampChip re-asserts it after each
  // paint (with the live dot) and updates it only when the stamp itself
  // moves, so the 1 s ticker does no DOM work in between.
  const stampMs = () => {
    const it: any = data?.items?.[asset.sym];
    return typeof it?.t === "number" && it.t ? it.t : updatedAt;
  };
  let chipEl: HTMLElement | null | undefined; // 0315: cached — the 1 s ticker re-queried it (and the poll bar) every second
  function stampChip() {
    // isConnected guard: the chip lives inside #hero, whose innerHTML a
    // changed paint replaces — a detached cache entry must re-query.
    const chip = chipEl?.isConnected ? chipEl : (chipEl = page!.querySelector<HTMLElement>("[data-updated]"));
    const ms = stampMs();
    if (!chip || !ms || chip.dataset.stamp === String(ms)) return;
    chip.dataset.stamp = String(ms);
    const tpl = boot.ui.updatedTpl;
    const txt = tpl ? tpl.replace("{t}", absStamp(ms)) : `${boot.ui.updated} ${absStamp(ms)}`;
    chip.textContent = "";
    const dot = document.createElement("i");
    dot.className = "livedot";
    dot.setAttribute("aria-hidden", "true");
    chip.append(dot, document.createTextNode(txt));
  }

  // ---- poll cadence by asset class (cadence plan B, 2026-12-10) ----
  // Intervals per class below. The interval
  // is a ceiling on staleness, never a promise of new data: the backend
  // refreshes gold/silver/crypto every 210 s (BTC/ETH stream at 15 s),
  // catalog feeds every 15 min, industrial scrapes every 3 h and FX
  // hourly — and the hero flash/dot below fire ONLY when a poll returns a
  // genuinely different price. Unchanged polls revalidate to a 304
  // (strong ETag) and skip the repaint entirely, so the fast cadence
  // costs headers, not bandwidth (Render meters bytes, not requests).
  // Cadence plan B poll intervals: precious/energy/crypto-alt 20 s,
  // BTC/ETH 15 s (streamed), industrial/stock/index 30 s, FX pairs 2 min,
  // coal 5 min, agri 15 min, rates/calc 60 min (source table is daily).
  const POLL_MS = boot.view === "rates" || boot.view === "calc" ? 3_600_000
    : boot.view !== "asset" ? 30_000 // home / markets / compare ticker
    : asset.slug === "bitcoin" || asset.slug === "ethereum" ? 15_000
    : asset.slug === "coal" ? 300_000
    : asset.kind === "precious" || asset.kind === "energy" || asset.kind === "crypto" ? 20_000
    : asset.kind === "industrial" || asset.kind === "stock" || asset.kind === "index" ? 30_000
    : asset.kind === "forex" ? 120_000
    : 900_000; // agri + monthly tail
  let pollDelay = POLL_MS; // grows on consecutive failures (backoff below)

  // ---- poll progress (F6): a thin bar under the hero fills across the
  // poll interval and resets whenever a poll completes. It visualises the
  // refresh cycle only; it never touches the displayed values. Pauses while
  // the tab is hidden.
  let pollElapsed = 0;
  let pollFillEl: HTMLElement | null | undefined; // 0315: cached for the 1 s ticker (see stampChip)
  const paintPollBar = () => {
    const fill = pollFillEl?.isConnected ? pollFillEl : (pollFillEl = document.querySelector<HTMLElement>("#pollbar i"));
    if (fill) fill.style.width = `${Math.min(100, (pollElapsed / pollDelay) * 100)}%`;
  };

  // ---- watchlist (F3): localStorage rp_watch = array of symbols. The star
  // lives on the asset hero; the home strip renders tiles from live data.
  const wlRead = (): string[] => {
    // cleanWatchlist: dedupe + cap 100 + symbol shape (a duplicated or
    // bloated stored list rendered duplicate tiles every paint).
    try { return cleanWatchlist(JSON.parse(localStorage.getItem("rp_watch") || "[]")); } catch { return []; }
  };
  const wlWrite = (list: string[]): boolean => { try { localStorage.setItem("rp_watch", JSON.stringify(list)); return wlRead().join() === list.join(); } catch { return false; } };
  function renderWlStrip() {
    const sec = $("watchlist");
    if (!sec) return;
    const list = wlRead();
    sec.hidden = list.length === 0;
    if (!list.length) return;
    // The visitor HAS saved assets, so the empty-state line must never show —
    // tiles fill in as soon as the first poll lands.
    ($("wl-empty") as HTMLElement).hidden = true;
    if (!data) { const tiles = $("wl-tiles"); if (tiles && !tiles.children.length) tiles.innerHTML = skeletonTiles(Math.min(list.length, 6)); return; }
    setHtml($("wl-tiles"), renderWatchlist(ctx(), list)); // 0315: unchanged tiles not re-parsed per paint
  }
  const star = $("wl-star") as HTMLButtonElement | null;
  if (star && boot.view === "asset") {
    const syncStarTo = (list: string[]) => {
      const on = list.includes(asset.sym);
      star.classList.toggle("on", on);
      star.setAttribute("aria-pressed", String(on));
      const label = on ? star.dataset.remove : star.dataset.add;
      if (label) { star.setAttribute("aria-label", label); star.title = label; }
    };
    const syncStar = () => syncStarTo(wlRead());
    star.hidden = false;
    syncStar();
    star.addEventListener("click", () => {
      const before = wlRead();
      const list = [...before];
      const i = list.indexOf(asset.sym);
      if (i >= 0) list.splice(i, 1); else list.push(asset.sym);
      // Optimistic: star/strip flip instantly; if the storage write
      // does not verify (private mode / quota), roll the UI back so
      // it never claims a favourite that was not saved.
      void optimistic(
        () => { syncStarTo(list); renderWlStrip(); },
        async () => { if (!wlWrite(list)) throw new Error("watchlist write failed"); },
        () => { syncStarTo(before); renderWlStrip(); haptic("error"); },
      ).then(() => haptic(i >= 0 ? "tap" : "success")).catch(() => {});
      track(i >= 0 ? "watchlist_remove" : "watchlist_add", { asset: asset.sym });
    });
  }
  renderWlStrip();

  // Share button (asset pages): shares the card route's share endpoint
  // for this page — /api/card/<cc>/<slug> on this page's own host,
  // carrying the visitor's LIVE context built at click time: the page
  // language, the unit selected right now (the `unit` state the toggle
  // buttons maintain), the gold calculator's karat when the visitor
  // changed it away from its 21K markup default, and `back` = this
  // page's path. The Pages Function at that route splits the audience:
  // preview crawlers (WhatsApp, X, Telegram…) receive an OG document
  // whose og:image is the card PNG in exactly this context and whose
  // og:title names the selected unit, so the share renders as the
  // premium card; a human tap is 302'd to `back`, so recipients land on
  // this very page — never on a bare image or an intermediate document.
  // The share title is rebuilt from the dictionary title template with
  // the live unit, so the message text matches the card.
  // History: sharing the raw .png URL (the v2 behaviour) stranded
  // recipients on a bare image, and on a {"error":"too many requests"}
  // JSON once the shared-egress card limiter filled (owner report
  // 2026-12-08); sharing the page URL (pre-2026-12-06) lost the
  // sharer's unit context, because the page's og:image is the
  // default-unit card.
  const shareBtn = $("share-btn") as HTMLButtonElement | null;
  if (shareBtn && boot.view === "asset") {
    // Native sheet = no disclosure: aria-expanded/controls would promise
    // a row that never opens. Without it the button is the disclosure.
    if (navigator.share) { shareBtn.removeAttribute("aria-expanded"); shareBtn.removeAttribute("aria-controls"); }
    shareBtn.addEventListener("click", async () => {
      const q = new URLSearchParams({ lang: boot.lang });
      // Karat context (gold only — the only asset with karats): #gc-k is
      // the gold calculator's karat select, markup-defaulted to 21K, so
      // only a deliberate change counts as share context. A karat quote
      // is per-gram, so it pins the URL's unit too (the backend applies
      // the same rule).
      const kSel = $("gc-k") as HTMLSelectElement | null;
      const karat = asset.karats && kSel && kSel.value !== "21" ? kSel.value : null;
      q.set("unit", karat ? "gram" : unit);
      if (karat) q.set("karat", karat);
      q.set("back", location.pathname);
      const shareUrl = `${location.origin}/api/card/${boot.cc.toLowerCase()}/${asset.slug}?${q}`;
      let title = shareBtn.dataset.title || document.title;
      try {
        const tplKey = asset.tail ? "tail_title" : asset.kind === "index" ? "title_idx" : "title";
        const st = await loadStatic().catch(() => null);
        const cn = st?.countries?.find((x: any) => x.code === boot.cc)?.name ?? country.name;
        const uLabel = karat ? `${t(boot.lang, "u_gram")} · ${karat}K` : t(boot.lang, `u_${unit}`);
        const built = t(boot.lang, tplKey, { a: assetLabel(boot.lang, asset.slug, asset.name), country: cn, u: uLabel, cur: country.cur });
        if (built && built !== tplKey) title = built;
      } catch { /* dicts/statics unavailable: keep the build-time title */ }
      if (navigator.share) {
        try { await navigator.share({ title, text: title, url: shareUrl }); track("share", { method: "web_share", asset: asset.sym }); } catch { /* user dismissed */ }
        return;
      }
      // No native share sheet: the X/Telegram/Facebook intents live
      // behind this button as a disclosure (they were an always-visible
      // row duplicating it). Toggle ONLY: also auto-copying the link and
      // flashing a check on the label duplicated the action confusingly.
      const shareRow = $("share-row");
      if (shareRow) { shareRow.hidden = !shareRow.hidden; shareBtn.setAttribute("aria-expanded", String(!shareRow.hidden)); return; }
      try {
        await navigator.clipboard.writeText(shareUrl);
        track("share", { method: "clipboard", asset: asset.sym });
      } catch { /* clipboard unavailable */ }
    });
  }

  // ---- daily video: native player ONLY (owner fix 2026-12-11). The
  // Telegram post widget duplicated the full caption text on the page;
  // the site now plays the MP4 directly from our API with a premium
  // native <video> (poster + controls, no caption text anywhere). The
  // Telegram message itself is unchanged. No file on record = hidden.
  //
  // Audience gate (owner rule 2026-12-11): the episode is Arabic, so it
  // shows ONLY when the page language is Arabic OR the selected country
  // (boot.cc, the /{lang}/{cc}/ page country) is an Arab country. Any
  // other country/language: .vslot stays empty + hidden
  // (.vslot[hidden]{display:none} = no empty gap) and NOTHING is
  // fetched — not even /api/video/latest — so no bandwidth is spent.
  // The member-state list lives in render.ts (videoEligibleFor),
  // shared with the SSR placeholder so first paint reserves the box
  // on exactly the pages this gate lets through.
  const videoEligible = videoEligibleFor(boot.lang, boot.cc);
  // Country/language switching is a full navigation on this site (the
  // Base.astro dropdowns are plain anchors that record `pref` and
  // follow the href; the geo banner does the same), so the gate is
  // evaluated on load from this page's boot lang/cc and the next page
  // re-evaluates with its own. fillVslot() re-checks on every paint()
  // poll anyway, so a re-rendered brief block can never resurrect it.
  let videoFile: { src: string; poster?: string; publishedDate?: string } | null = null;
  let videoGone = false; // definitive no-video verdict: reserved box may collapse (off-viewport only)
  // Publish-date label (owner 2026-12-11): the episode's prices are
  // fixed as of its publish date and may have changed since, so the
  // player carries a small date chip under the frame. Wording reuses
  // the existing costs_asof dict key ("Data as of {date}" /
  // "البيانات بتاريخ {date}", present in all 97 dictionaries — no new
  // keys, no extra static files); the date itself is locale-formatted
  // with Intl in the page language, pinned to the Riyadh calendar day
  // the API returns as publishedDate. Missing/invalid date, or the
  // dictionary not loaded yet, hides the chip; fillVslot() runs on
  // every paint() poll, so it appears as soon as the dict lands.
  let videoDateFmt: Intl.DateTimeFormat | null | undefined; // 0150: built once, not per slot per paint() poll
  function videoDateLabel(): { text: string; iso: string } | null {
    const iso = videoFile?.publishedDate;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return null;
    const d = new Date(`${iso}T12:00:00Z`); // noon UTC: no zone shifts the day
    // 0605: shape + NaN alone let an impossible calendar day roll over
    // into a real one — "2026-02-31" parsed as 3 March and the chip
    // displayed that rolled date as the publish date while its
    // <time dateTime> carried the impossible day. Every other date
    // guard in the tree (mygold-math validDay, cities validCityDay,
    // the check-* scripts) requires a calendar-valid round-trip; this
    // was the lone shape-only one. A rolled/NaN date hides the chip,
    // the documented invalid-date behaviour above.
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    // 0740: calendar-valid alone still let an implausible publish day
    // onto the chip — "1914-01-15", "0001-01-01" and "9999-12-31" as
    // publishedDate, and the publishedAt/at fallback (NaN-only at
    // ingestion) deriving 1970-01-21 from a seconds-unit stamp, 1914
    // from a negative, 1970-01-01 from boolean true. Same plausibility
    // window as plausibleStamp (0720, mirrored 0735): the day must lie
    // in [2000-01-01, now+2d] — checked here at the sink so both the
    // publishedDate string and the derived fallback pass it. An
    // implausible day hides the chip, the documented invalid-date
    // behaviour; the video itself still plays.
    if (d.getTime() < Date.UTC(2000, 0, 1) || d.getTime() > Date.now() + 2 * 86_400_000) return null;
    let date: string;
    try {
      if (videoDateFmt === undefined) {
        try { videoDateFmt = new Intl.DateTimeFormat(boot.lang || "en", {
          timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric",
        }); } catch { videoDateFmt = null; }
      }
      if (!videoDateFmt) return null;
      date = videoDateFmt.format(d);
    } catch { return null; }
    const text = t(boot.lang, "costs_asof", { date });
    if (!text || text.includes("costs_asof") || text.includes("{date}")) return null;
    return { text, iso };
  }
  function fillVslot() {
    if (!videoEligible) {
      document.querySelectorAll<HTMLElement>(".vslot").forEach((slot) => { slot.hidden = true; slot.innerHTML = ""; });
      return;
    }
    if (!videoFile) {
      // CLS 2026-12-19: eligible pages reserve the exact player box from
      // first script run instead of unhiding a ~640px card (and squeezing
      // the .vidrow weights grid) whenever the API answered. The
      // placeholder mirrors the <video> geometry (.vph in global.css)
      // plus the date-chip row, so fill-in changes no layout. A
      // definitive no-video verdict collapses it only off-viewport.
      document.querySelectorAll<HTMLElement>(".vslot").forEach((slot) => {
        if (videoGone) {
          const r = slot.getBoundingClientRect();
          if (slot.hidden || r.top > window.innerHeight + 600) { slot.hidden = true; slot.innerHTML = ""; } // below viewport only: collapsing above it would shift visible content
          return;
        }
        if (!slot.querySelector("video") && !slot.querySelector(".vph")) {
          slot.innerHTML = '<div class="vph" aria-hidden="true"></div><p class="vdate" aria-hidden="true"><span class="vdate-ph">&nbsp;</span></p>';
        }
        slot.hidden = false;
      });
      return;
    }
    document.querySelectorAll<HTMLElement>(".vslot").forEach((slot) => {
      if (!slot.querySelector("video")) {
        slot.innerHTML = "";
        const v = document.createElement("video");
        v.controls = true;
        v.playsInline = true;
        // Poster + CSS aspect-ratio reserve the box; metadata range
        // requests only compete with price data until the user plays.
        v.preload = "none";
        v.src = videoFile!.src;
        if (videoFile!.poster) v.poster = videoFile!.poster;
        v.lang = "en"; v.setAttribute("aria-label", "Radar Price daily video"); // no dict key yet; lang keeps the English fallback pronounced correctly (cf. skip link)
        slot.appendChild(v);
      }
      // Date chip under the frame; refreshed on every fill so it
      // appears once the dictionary loads and never duplicates.
      let chip = slot.querySelector<HTMLElement>(".vdate");
      const label = videoDateLabel();
      if (label) {
        if (!chip) {
          chip = document.createElement("p");
          chip.className = "vdate";
          slot.appendChild(chip);
        }
        // 0150: fillVslot runs on every paint() poll — only touch the DOM
        // when the label actually changed, not replaceChildren every poll.
        if (chip.dataset.iso !== label.iso || chip.dataset.text !== label.text) {
          const time = document.createElement("time");
          time.dateTime = label.iso;
          time.textContent = label.text;
          chip.replaceChildren(time);
          chip.dataset.iso = label.iso;
          chip.dataset.text = label.text;
        }
        chip.hidden = false;
      } else if (chip) {
        chip.hidden = true;
        chip.textContent = "";
      }
      slot.hidden = false;
    });
  }
  fillVslot(); // reserve the eligible box now, not when the API answers
  (async () => {
    if (!videoEligible || !document.querySelector(".vslot")) return;
    try {
      const rs = readSignal();
      let j: any;
      try { const r = await fetch(`${boot.api}/api/video/latest`, { signal: rs.signal }); if (!r.ok) { videoGone = true; fillVslot(); return; } j = await r.json(); } finally { rs.done(); }
      if (!j?.videoUrl) { videoGone = true; fillVslot(); return; }
      // videoUrl is backend-relative in one mode, absolute https in
      // the other — only prefix the relative form. 0405: the old
      // prefix-anything-else form let a malformed/compromised payload
      // hijack the host ("@evil.example/v.mp4" becomes userinfo on
      // boot.api, so the browser loads the video/poster from evil)
      // and accepted plain-http absolutes. Only an https absolute
      // without userinfo, or a root-relative path (single slash —
      // "//" and "/\" are protocol-relative), survives; anything
      // else hides the slot, same https-only rule as partner/news
      // links (0134/0153).
      const absUrl = (u: unknown): string | null => {
        if (typeof u !== "string" || /[\s\\]/.test(u)) return null;
        if (/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(u)) return u;
        if (/^\/(?![/])/.test(u)) return `${boot.api}${u}`;
        // Bare relative path: insert the slash the old form omitted,
        // so "@evil.example/v.mp4" stays a path on boot.api instead
        // of becoming its userinfo. A scheme ("javascript:…") is
        // never a relative path.
        if (u && !u.startsWith("//") && !/^[a-z][a-z0-9+.-]*:/i.test(u)) return `${boot.api}/${u}`;
        return null;
      };
      const videoSrc = absUrl(j.videoUrl);
      if (!videoSrc) { videoGone = true; fillVslot(); return; }
      videoFile = {
        src: videoSrc,
        poster: absUrl(j.posterUrl) ?? undefined,
        // Riyadh publish date; fall back to deriving it from the ISO
        // instant for an older API response without publishedDate.
        publishedDate: typeof j.publishedDate === "string" ? j.publishedDate
          : (() => { try {
              const d = new Date(j.publishedAt || j.at);
              return Number.isNaN(d.getTime()) ? undefined
                : new Intl.DateTimeFormat("en-CA", {
                    timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
                  }).format(d);
            } catch { return undefined; } })(),
      };
      fillVslot();
    } catch { videoGone = true; fillVslot(); /* no video file: reserved box collapses off-viewport */ }
  })();

  let ratesAt = 0; // FX table refreshes hourly upstream; refetch at most every 5 min
  let liteAt = 0; // last full lite resync (delta polls in between)
  let chartAt = 0;
  // PageSpeed residual 2026-12-17 (0110): visibilitychange can fire tick()
  // while a scheduled poll is still in flight — coalesce overlapping
  // load() calls into one fetch+paint instead of duplicating both, and
  // bound each poll fetch so a hung connection cannot stall the scheduler
  // forever (25 s anti-hang cap, well above slow-mobile response times;
  // a timeout lands in the existing catch/backoff path unchanged).
  let loadInFlight: Promise<boolean> | null = null;
  function load(dicts?: Promise<void>): Promise<boolean> {
    loadInFlight ??= loadOnce(dicts).finally(() => { loadInFlight = null; });
    return loadInFlight;
  }
  const snapshot = createSnapshotFetcher({ url: boot.snapshot });
  const fetchJson = async (u: string) => {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 25_000);
    try { const x = await fetch(u, { cache: "no-cache", signal: ctl.signal }); if (!x.ok) throw new Error(`HTTP ${x.status}`); return await x.json(); }
    finally { clearTimeout(tm); }
  };
  async function loadOnce(dicts?: Promise<void>): Promise<boolean> {
    // F6: remember the hero price so a REAL change can flash after the paint.
    // The displayed value itself only ever changes here, from poll data.
    const prevPrice = data?.items?.[asset.sym]?.price;
    const prevUpdated = data?.updated;
    try {
      const lite = !!data; // first load full (perf/52w for stats), polls lite-merged
      const wantRates = !data || Date.now() - ratesAt > 300_000;
      // Delta polls (only moved symbols) with a full lite resync every
      // 5 min; `since` is the previous payload's change timestamp.
      const delta = lite && prevUpdated && Date.now() - liteAt < 300_000;
      if (lite && !delta) liteAt = Date.now();
      // Phase 4 client switch: when the owner has set the snapshot CDN
      // URL (boot.snapshot), poll the one bundled snapshot document
      // (all assets + rates, ETag/304) instead of the origin. Any
      // snapshot failure/invalid/stale falls back to the origin API
      // for this poll; with no URL configured this is exactly the
      // pre-Phase-4 origin behaviour. Chart/local/history stay origin.
      let o: any, r: any;
      if (snapshot.enabled) {
        try {
          const ctl = new AbortController();
          const tm = setTimeout(() => ctl.abort(), 25_000);
          try {
            const snap = await snapshot.fetchSnapshot(ctl.signal);
            o = snap.overview;
            r = wantRates ? snap.rates : null;
            if (!o?.items || (wantRates && !r?.rates && !data?.rates)) throw new Error("snapshot incomplete");
          } finally { clearTimeout(tm); }
        } catch {
          [o, r] = await Promise.all([
            fetchJson(`${boot.api}/api/overview${lite ? `?lite=1${delta ? `&since=${prevUpdated}` : ""}` : ""}`),
            wantRates ? fetchJson(`${boot.api}/api/rates`) : Promise.resolve(null),
          ]);
        }
      } else {
        [o, r] = await Promise.all([
          fetchJson(`${boot.api}/api/overview${lite ? `?lite=1${delta ? `&since=${prevUpdated}` : ""}` : ""}`),
          wantRates ? fetchJson(`${boot.api}/api/rates`) : Promise.resolve(null),
        ]);
      }
      // 0530: the live poll bypassed every build-time sanitizer in
      // getData() (0355 rate keys, 0400 dates, 0505 prices, 0515 stats,
      // 0525 change/spark) and painted the raw payload via innerHTML:
      // a malformed rate key interpolated raw into renderRates'
      // markup (currencyName falls back to the raw code), a non-array
      // spark threw inside spark() mid-paint, and zero/negative/string
      // prices, non-finite change/perf and bad extremes rendered or
      // sorted as if real — the exact defects the build path refuses.
      // Apply the same sanitizers here. Items are sanitized AFTER the
      // lite/delta merge, never on the raw delta: a delta entry that
      // omits spark must keep the merged sparkline, not the [] a
      // pre-merge sanitizeItemChangeSpark would stamp onto it. A
      // rates payload with no surviving code keeps the previous table
      // (and does not arm the hourly ratesAt gate, so it retries).
      const cleanRates = r?.rates ? sanitizeRates(r.rates) : null;
      const rates = cleanRates && Object.keys(cleanRates).length ? cleanRates : data?.rates;
      if (cleanRates && Object.keys(cleanRates).length) ratesAt = Date.now();
      if (o?.items && typeof o.items === "object" && rates) {
        const items = lite
          ? { ...data!.items, ...Object.fromEntries(Object.entries(o.items).map(([sym, it]: [string, any]) => [sym, { ...data!.items[sym], ...it }])) }
          : o.items;
        sanitizeItemPrices(items); sanitizeItemStats(items); sanitizeItemChangeSpark(items); sanitizeItemDates(items); sanitizeItemStamps(items); // 0720: t/validated plausible or null, as at build
        const upd = plausibleStamp(o.updated); // 0530: a string/Infinity stamp rode into the delta `since=` query; 0720: finite-only also let a seconds-unit (1970) or far-future stamp delta from junk — implausible is undefined, so the next poll resyncs
        const prevItems = data?.items, prevRates = data?.rates;
        data = { items, rates, live: true, updated: upd }; updatedAt = upd || updatedAt || Date.now(); // age honesty: a stamp-less payload keeps the last honest stamp, never re-dates prices as "now" (Phase 4 snapshot staleness included)
        // An unchanged poll (the common case at 15-20 s; the backend
        // refreshes slower than the cadence) skips repaint + chart. But
        // `updated` alone must not gate the repaint (lane C #3): a payload
        // whose prices moved while its assembly stamp did not would merge
        // into `data` yet never paint, leaving the hero stale until the
        // stamp happened to move — the page looked frozen. Any moved
        // price/change or a fresh rates table also counts as changed.
        if (dicts) await dicts; // dictionaries gate only the paint, never the fetch (chain fix below)
        const changed = upd !== prevUpdated || rates !== prevRates
          || Object.entries(items).some(([sym, it]: [string, any]) => prevItems?.[sym]?.price !== it?.price || prevItems?.[sym]?.changePct !== it?.changePct);
        if (changed || !prevUpdated) {
          paint();
          if (Date.now() - chartAt > 60_000) { chartAt = Date.now(); drawChart(); }
        }
        // App-shell splash (Base.astro #rp-splash): the first live paint is on
        // screen — signal the overlay to fade out. Fires once per page load.
        if (!(window as any).__rpBooted) { (window as any).__rpBooted = true; window.dispatchEvent(new Event("rp:boot")); }
        const newPrice = data.items?.[asset.sym]?.price;
        if (typeof prevPrice === "number" && typeof newPrice === "number" && newPrice !== prevPrice) {
          const el = page!.querySelector("[data-price]") as HTMLElement | null;
          if (el) {
            el.classList.add(newPrice > prevPrice ? "flash-up" : "flash-dn", "bump");
            setTimeout(() => el.classList.remove("bump"), 260);
            setTimeout(() => el.classList.remove("flash-up", "flash-dn"), 1000);
          }
          // Live dot pulses only here — a real price change, never on a
          // timer. No invented ticks.
          const dot = page!.querySelector(".livedot") as HTMLElement | null;
          if (dot) { dot.classList.remove("pulse"); void dot.offsetWidth; dot.classList.add("pulse"); }
        }
        pollElapsed = 0; paintPollBar();
        return true;
      }
    } catch { /* keep the server-rendered numbers; never blank a chart that
      already drew — on a flaky mobile connection the first poll often fails
      while the chart is the one thing already on screen. And never collapse
      the undrawn chart box either: its height is reserved at first paint,
      and removing it after a failed poll shifted the whole page (§1.9). */ }
    pollElapsed = 0; paintPollBar();
    return false;
  }

  // ---- converter (rates page) ----
  function convert() {
    const out = $("cv-out");
    if (!out) return;
    const fromEl = $("cv-from") as HTMLSelectElement, toEl = $("cv-to") as HTMLSelectElement;
    const from = fromEl.value, to = toEl.value, amt = num("cv-amount");
    // Live rates when loaded; otherwise the build-time rates carried on the options.
    const rf = data?.rates[from] ?? parseFloat(fromEl.selectedOptions[0]?.dataset.rate || "");
    const rt = data?.rates[to] ?? parseFloat(toEl.selectedOptions[0]?.dataset.rate || "");
    if (!rf || !rt) return;
    const v = (amt / rf) * rt;
    out.textContent = boot.ui.conv_result.replace("{amount}", fmt(boot.lang, amt, Number.isInteger(amt) ? 0 : 2)).replace("{from}", from).replace("{value}", fmt(boot.lang, v)).replace("{to}", to);
  }
  // ---- making-charge calculator (المصنعية) on gold country pages ----
  // The card is server-rendered once and never re-rendered by paint(), so
  // visitor input survives the 60 s poll. Polls only refresh the spot-derived
  // gram-price prefill (and a pct-range slider's bounds) while the visitor
  // has not edited those fields; a board prefill is dated and stays put.
  // Changing karat resets both prefills for the new karat.
  let mkPriceDirty = false, mkMakingDirty = false, mkSpot24: number | null = null;
  function makingCalc(sourceId?: string) {
    const card = $("makingcalc");
    if (!card) return;
    let d: any;
    try { d = JSON.parse(card.dataset.mk || "{}"); } catch { return; }
    const kEl = $("mk-k") as HTMLSelectElement | null;
    const pEl = $("mk-p") as HTMLInputElement | null;
    const mEl = $("mk-m") as HTMLInputElement | null;
    if (!kEl || !pEl || !mEl) return;
    if (sourceId === "mk-k") { mkPriceDirty = false; mkMakingDirty = false; }
    if (sourceId === "mk-p") mkPriceDirty = true;
    if (sourceId === "mk-m") mkMakingDirty = true;
    const rEl = $("mk-r") as HTMLInputElement | null;
    if (sourceId === "mk-r" && rEl) { mkMakingDirty = true; mEl.value = rEl.value; }
    const goldUsd = data?.items.GOLD?.price;
    const rate = data?.rates[country.cur];
    if (goldUsd != null && rate) mkSpot24 = (goldUsd / TROY_OZ_G) * rate;
    const spot24 = mkSpot24 ?? d.spot24;
    const k = parseFloat(kEl.value) || 21;
    const boardPrice = d.board?.[String(k)];
    if (!mkPriceDirty) {
      const price = boardPrice ?? karatGramPrice(spot24, k);
      pEl.value = String(Math.round(price * 10000) / 10000);
      const src = $("mk-src");
      if (src) src.textContent = boardPrice != null ? d.srcBoard : d.srcSpot;
    }
    const gramPrice = parseFloat(pEl.value) || 0;
    const bounds = makingBoundsPerGram(d.range, gramPrice, d.fx ?? NaN) // 0900: missing fx is not parity 1;
    if (rEl && bounds) {
      rEl.min = String(bounds.min); rEl.max = String(bounds.max);
      rEl.step = String(Math.max((bounds.max - bounds.min) / 100, 0.01));
    }
    if (!mkMakingDirty) {
      const def = defaultMakingPerGram({ range: d.range, gramPrice, fx: d.fx ?? NaN, factorPct: d.factorPct });
      mEl.value = String(Math.round(def * 10000) / 10000);
    }
    if (rEl && sourceId !== "mk-r") rEl.value = mEl.value;
    const vatOn = ($("mk-vat") as HTMLInputElement | null)?.checked ?? false;
    const out = calcMaking({
      weightG: num("mk-w"), gramPrice, makingPerGram: parseFloat(mEl.value) || 0,
      vatPct: d.vatPct, vatOnMakingOnly: d.vatOnMakingOnly, vatOn,
    });
    const set = (id: string, v: number) => { const el = $(id); if (el) el.textContent = `${fmt(boot.lang, v)} ${country.cur}`; };
    set("mk-metal", out.metal); set("mk-making", out.making);
    set("mk-vatamt", out.vat); set("mk-total", out.total);
  }
  // ---- calculators ----
  function calc(sourceId?: string) {
    makingCalc(sourceId);
    const box = $("calc");
    if (!box) return;
    const b = num("roi-b"), q = num("roi-q"), n = num("roi-n");
    if ($("roi-p")) { $("roi-p")!.textContent = fmt(boot.lang, (n - b) * q); $("roi-r")!.textContent = b ? `${fmt(boot.lang, ((n - b) / b) * 100)}%` : "—"; }
    if ($("un-out")) {
      // Units converter (P2-a): weight and volume groups convert inside
      // their own dimension only — option factors are grams within Weight
      // and litres within Volume (barrel = 158.987294928 L, US gallon =
      // 3.785411784 L, the mcp-tools GLOBAL_UNITS constants). A cross-
      // dimension pair has no honest conversion, so it shows "—" like the
      // ROI row does for a zero base.
      const fEl = $("un-f") as HTMLSelectElement, tEl = $("un-t") as HTMLSelectElement;
      const fd = fEl.selectedOptions[0]?.dataset.dim ?? "w", td = tEl.selectedOptions[0]?.dataset.dim ?? "w";
      $("un-out")!.textContent = fd === td ? fmt(boot.lang, (num("un-v") * parseFloat(fEl.value)) / parseFloat(tEl.value)) : "—";
    }
    // Fall back to the build-time values rendered on #calc when the live API has
    // not answered yet, so the gold/zakat calculators work from first paint.
    const rawRate = data?.rates[country.cur] ?? parseFloat(box.dataset.rate || "");
    const rate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : null; // 0835: missing/corrupt rate must not default to invented parity (1); rate-priced outputs clear, tax/VAT below are rate-independent
    if (rate == null) for (const id of ["gc-out", "zk-ng", "zk-ns", "zk-out", "sc-melt", "sc-out"]) { const el = $(id); if (el) el.textContent = ""; }
    const gold = data?.items.GOLD?.price ?? (parseFloat(box.dataset.gold || "") || null);
    const silver = data?.items.SILVER?.price ?? (parseFloat(box.dataset.silver || "") || null);
    if (gold == null && silver == null) return;
    const unitsG: Record<string, number> = { gram: 1, ounce: TROY_OZ_G, kilo: 1000, tola: 11.6638 };
    if (gold != null && rate != null) {
      const grams = num("gc-w") * (unitsG[($("gc-u") as HTMLSelectElement).value] ?? 1);
      const k = parseFloat(($("gc-k") as HTMLSelectElement).value);
      $("gc-out")!.textContent = `${fmt(boot.lang, (gold / TROY_OZ_G) * rate * grams * (k / 24))} ${country.cur}`;
      $("zk-ng")!.textContent = `${fmt(boot.lang, (gold / TROY_OZ_G) * rate * 85)} ${country.cur}`;
    }
    if (silver != null && rate != null) $("zk-ns")!.textContent = `${fmt(boot.lang, (silver / TROY_OZ_G) * rate * 595)} ${country.cur}`;
    if (gold != null && silver != null && rate != null) {
      // Purity-corrected: the visitor's grams are at the karat / fineness
      // they picked (zk-gk, zk-sk), while the nisab — 85 g of gold, 595 g of
      // silver — is defined on PURE metal. Convert to pure-equivalent grams
      // first, then value those at the live pure price.
      const gk = parseFloat(($("zk-gk") as HTMLSelectElement | null)?.value || "24");
      const sk = parseFloat(($("zk-sk") as HTMLSelectElement | null)?.value || "999");
      const pureG = num("zk-g") * (gk / 24), pureS = num("zk-s") * (sk / 1000);
      const gv = (gold / TROY_OZ_G) * rate * pureG, sv = (silver / TROY_OZ_G) * rate * pureS;
      const nisabG = (gold / TROY_OZ_G) * rate * 85, nisabS = (silver / TROY_OZ_G) * rate * 595;
      const total = gv + sv;
      // nisab is the lower of the two thresholds (silver) when mixing; gold only uses the gold threshold
      const nisab = pureG > 0 && pureS === 0 ? nisabG : pureS > 0 && pureG === 0 ? nisabS : Math.min(nisabG, nisabS);
      $("zk-out")!.textContent = total >= nisab && total > 0 ? `${fmt(boot.lang, total * 0.025)} ${country.cur}` : boot.ui.zakat_below;
    }
    // ---- scrap metal: melt value from weight x purity, minus the dealer's discount ----
    if ($("sc-out")) {
      const [metal, pur] = (($("sc-p") as HTMLSelectElement).value || "g:0.875").split(":");
      const price = metal === "s" ? silver : gold;
      if (price != null && rate != null) {
        const grams = num("sc-w") * (unitsG[($("sc-u") as HTMLSelectElement).value] ?? 1);
        const melt = (price / TROY_OZ_G) * rate * grams * parseFloat(pur);
        const disc = Math.min(90, Math.max(0, num("sc-d")));
        $("sc-melt")!.textContent = `${fmt(boot.lang, melt)} ${country.cur}`;
        $("sc-out")!.textContent = `${fmt(boot.lang, melt * (1 - disc / 100))} ${country.cur}`;
      }
    }
    // ---- buy/sell + making (Phase 7): metal via calcMaking, sell = metal
    // minus the visitor-entered used discount; nothing assumed. ----
    if ($("bs-buy") && gold != null && rate != null) {
      const k = parseFloat(($("bs-k") as HTMLSelectElement).value);
      const gramPrice = karatGramPrice((gold / TROY_OZ_G) * rate, k);
      const bd = calcMaking({ weightG: num("bs-w"), gramPrice, makingPerGram: num("bs-m") });
      const disc = Math.min(90, Math.max(0, num("bs-d")));
      $("bs-metal")!.textContent = `${fmt(boot.lang, bd.metal)} ${country.cur}`;
      $("bs-buy")!.textContent = `${fmt(boot.lang, bd.total)} ${country.cur}`;
      $("bs-sell")!.textContent = `${fmt(boot.lang, bd.metal * (1 - disc / 100))} ${country.cur}`;
    }
    // ---- tax & duty: researched per-country gold taxes on the melt value ----
    const txBox = $("tax");
    if (txBox && gold != null) {
      try {
        const td = JSON.parse(txBox.dataset.tax || "{}");
        const sel = td[($("tx-c") as HTMLSelectElement).value];
        if (sel) {
          const rC = data?.rates[sel.cur] ?? sel.rate;
          const grams = num("tx-w") * (unitsG[($("tx-u") as HTMLSelectElement).value] ?? 1);
          const k = parseFloat(($("tx-k") as HTMLSelectElement).value);
          const base = (gold / TROY_OZ_G) * rC * grams * (k / 24);
          const dutyAmt = sel.duty != null ? (base * sel.duty) / 100 : null;
          const isBullion = ($("tx-t") as HTMLSelectElement).value === "bullion";
          const vatPct = isBullion ? sel.vb : sel.vj;
          // 0925: a null duty/VAT is unevidenced, not an evidenced 0%
          // (check-retail: "number 0-40 or null"; a country enters this
          // calculator with ANY one component researched). VAT charged
          // on base+duty therefore needs the duty too — with duty
          // unknown its amount is unknown, not base-only — and the
          // total below is only printed when BOTH components are
          // evidenced; a partial total silently priced the unknown
          // component at 0, identical to a researched 0%. Known rows
          // still show; making-only VAT does not depend on duty.
          const vatAmt = vatPct != null ? (!isBullion && sel.vm ? (sel.mk != null ? ((base * sel.mk) / 100) * vatPct / 100 : null) : dutyAmt != null ? ((base + dutyAmt) * vatPct) / 100 : null) : null;
          $("tx-base")!.textContent = `${fmt(boot.lang, base)} ${sel.cur}`;
          $("tx-duty-row")!.style.display = dutyAmt == null ? "none" : "";
          $("tx-vat-row")!.style.display = vatAmt == null ? "none" : "";
          if (dutyAmt != null) $("tx-duty")!.textContent = `${fmt(boot.lang, dutyAmt)} ${sel.cur} (${fmt(boot.lang, sel.duty)}%)`;
          if (vatAmt != null) $("tx-vat")!.textContent = `${fmt(boot.lang, vatAmt)} ${sel.cur} (${fmt(boot.lang, vatPct)}%)`;
          const noData = dutyAmt == null && vatAmt == null;
          $("tx-nodata")!.hidden = !noData;
          $("tx-out")!.textContent = dutyAmt == null || vatAmt == null ? "—" : `${fmt(boot.lang, base + dutyAmt + vatAmt)} ${sel.cur}`;
        }
      } catch { /* keep the server-rendered state */ }
    }
    // ---- VAT converter: one amount + a visitor-supplied rate, shown both
    // ways (net / VAT / gross). Currency-agnostic arithmetic; the page's
    // country currency is appended like every other calculator here. The
    // rate input is prefilled from the page country's researched VAT where
    // we have it, but the visitor's own rate always wins. ----
    if ($("vt-out")) {
      const amt = num("vt-a"), r = Math.min(100, Math.max(0, num("vt-r")));
      const incl = (($("vt-m") as HTMLSelectElement | null)?.value || "excl") === "incl";
      const gross = incl ? amt : amt * (1 + r / 100);
      const net = incl ? amt / (1 + r / 100) : amt;
      $("vt-net")!.textContent = `${fmt(boot.lang, net)} ${country.cur}`;
      $("vt-vat")!.textContent = `${fmt(boot.lang, gross - net)} ${country.cur}`;
      $("vt-out")!.textContent = `${fmt(boot.lang, gross)} ${country.cur}`;
    }
  }

  // ---- chart ----
  let plain = false; // plain = ratio chart (no currency label)
  let chartDrawn = false; // a chart is on screen: transient fetch failures must not blank it
  type Pt = { x: number; v: number; o?: number; h?: number; l?: number };
  // 0535: chart/tick/history values were accepted on `typeof number`
  // alone, so a zero/negative/NaN/Infinity close or OHLC leg from
  // /api/chart or /api/ticks rendered as a real price: a false plunge
  // in the series and bucket extremes, a negative history/karat row,
  // an "Infinity%"/fabricated -100% day change, and a negative compare
  // ratio. Every catalog kind is a positive quote (0505, api.ts), so
  // series values get the same finite-positive rule at ingestion;
  // chart.ts shape() only dropped non-finite points, never <= 0.
  const posNum = (v: any): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  // 0555: the value got the 0535 rule but the row's own date/ts did not —
  // a malformed stamp made x NaN (or epoch 0 for null) and still passed
  // ingestion. At either end of the tick list that poisons
  // aggregateCandles' span, so bucket width is NaN and every tick folds
  // into one NaN-x candle: the whole 1D series collapses and shape()
  // drops the survivor. An all-bad payload also overwrote the good
  // fullRows/tickPts already on screen (rows.length was the only gate).
  // Same finite-date rule loadHistory has had since 0255, plus > 0 so a
  // null stamp's epoch 0 cannot pose as a real point (every window here
  // is at most 3650 days back). Bad stamp = bad row, dropped whole.
  // 0610: finite + > 0 still let an impossible ISO calendar day roll
  // over into a real one — "2026-02-31" parsed as 3 March and passed
  // every chart/tick/compare filter as a point on a day the payload
  // never named (the 0605 video-chip class, at the series sink; the
  // history table below was weaker still, finite-only, so a null/false
  // date became a displayed 1 Jan 1970 row and the previous-close
  // lookup fabricated the next row's day change from it). An ISO
  // YYYY-MM-DD date part must now be calendar-valid (days-in-month,
  // leap years included — checked on the components, so a timezone
  // offset cannot shift the verdict); numeric epochs and non-ISO
  // instants keep the finite + > 0 rule unchanged, and loadHistory
  // uses this same predicate instead of its finite-only one.
  const posTime = (v: any): boolean => { const x = new Date(v).getTime(); if (!Number.isFinite(x) || x <= 0) return false; const m = typeof v === "string" ? /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v.trim()) : null; if (!m) return true; const dim = [31, (+m[1] % 4 === 0 && (+m[1] % 100 !== 0 || +m[1] % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][+m[2] - 1]; return dim != null && +m[3] >= 1 && +m[3] <= dim; };
  let series: Pt[] = [];
  // Canonical (unconverted) rows behind the current view, kept so unit and
  // chart-type toggles re-derive the series without refetching: the FULL
  // daily history for ranges over 1D (every range is a window onto it, so
  // zooming out of a range reveals the surrounding days), raw intraday
  // ticks for 1D.
  let dayRows: Pt[] = [];
  let tickPts: { x: number; v: number }[] = [];
  // 1D window anchor: the first tick's timestamp, set by applySeries when
  // it builds the mixed tick+daily series (0 on every other range). The
  // chart opens on the day; the prepended daily history is what zoom-out
  // escalates into.
  let dayViewStart = 0;
  let cvFn: (v: any) => number | undefined = () => undefined;
  let chartMode: string = (() => { try { return localStorage.getItem("chart-mode") === "candles" ? "candles" : "area"; } catch { return "area"; } })();

  // Aggregate real intraday ticks into honest OHLC candles: the bucket width
  // targets ~36 candles across the tick span (15-120 min buckets). Open is the
  // first tick in the bucket, close the last, high/low the extremes - nothing
  // is interpolated or invented.
  function aggregateCandles(pts: { x: number; v: number }[]) {
    const span = pts[pts.length - 1].x - pts[0].x;
    const bucket = Math.max(15 * 60_000, Math.min(120 * 60_000, Math.round(span / 36 / (15 * 60_000)) * (15 * 60_000)));
    const out = new Map<number, Required<Pt>>();
    for (const p of pts) {
      const k = Math.floor(p.x / bucket) * bucket;
      const b = out.get(k);
      if (!b) out.set(k, { x: k, o: p.v, h: p.v, l: p.v, v: p.v });
      else { b.h = Math.max(b.h, p.v); b.l = Math.min(b.l, p.v); b.v = p.v; }
    }
    return [...out.values()].sort((a, b) => a.x - b.x);
  }

  // Long ranges: fold daily rows into calendar buckets (ISO weeks for 5Y,
  // calendar months for ALL) so hundreds of daily rows do not squeeze into
  // unreadable slivers. A bucket carries only real values — open is the first
  // row's open (its close when the source is close-only), high/low are the
  // real extremes across the bucket (a close-only row contributes its close,
  // which is a real traded price inside the bucket), close is the last row's
  // close. Nothing is interpolated or invented.
  function bucketize(rows: Pt[], mode: "week" | "month"): Pt[] {
    const keyOf = (x: number) => {
      const d = new Date(x);
      if (mode === "month") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
      const sinceMonday = (d.getUTCDay() + 6) % 7;
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday);
    };
    const map = new Map<number, { x: number; v: number; o: number; h: number; l: number; has: boolean }>();
    for (const r of rows) {
      const k = keyOf(r.x), b = map.get(k);
      if (!b) map.set(k, { x: r.x, v: r.v, o: r.o ?? r.v, h: r.h ?? r.v, l: r.l ?? r.v, has: r.o != null && r.h != null && r.l != null });
      else {
        b.h = Math.max(b.h, r.h ?? r.v);
        b.l = Math.min(b.l, r.l ?? r.v);
        b.v = r.v;
        b.has = b.has || (r.o != null && r.h != null && r.l != null);
      }
    }
    return [...map.values()].sort((a, b) => a.x - b.x).map((b) => (b.has ? { x: b.x, v: b.v, o: b.o, h: b.h, l: b.l } : { x: b.x, v: b.v }));
  }

  function applySeries() {
    if (days === 1 && tickPts.length) {
      // Lane C #2: the chart's last point must agree with the hero. The
      // ticks endpoint can lag the overview poll, so append the hero's
      // own price at its own stamp (items[sym].t) when that stamp is
      // newer than the last tick — a real observed price, not an
      // interpolated one. Daily ranges keep pure daily closes.
      const it: any = data?.items?.[asset.sym];
      const livePt = typeof it?.price === "number" && typeof it?.t === "number" && it.t > tickPts[tickPts.length - 1].x
        ? [{ x: it.t, v: it.price }] : [];
      const rawTicks = livePt.length ? [...tickPts, ...livePt] : tickPts;
      const ticks = chartMode === "candles"
        ? aggregateCandles(rawTicks).map((c) => ({ x: c.x, v: cvFn(c.v)!, o: cvFn(c.o), h: cvFn(c.h), l: cvFn(c.l) }))
        : rawTicks.map((p) => ({ x: p.x, v: cvFn(p.v)! }));
      // Zooming OUT of the 1D view must escalate like every other range
      // (day -> days -> weeks -> months -> all). The wider ranges can do
      // it because their series IS the full daily history with only the
      // visible window set to the range; the 1D series used to hold the
      // day's ticks alone, so zoom-out hit the edge of the loaded data
      // and stopped. Prepend the daily rows that end before the tick day
      // starts — complete prior days only, so the two datasets never
      // overlap and nothing is fabricated — and anchor the window on the
      // first tick (paintChart passes dayViewStart), so the initial view
      // is the day exactly as before while the history sits one zoom-out
      // away. Candles mode takes only rows carrying real OHLC: a
      // close-only day has no honest candle body to draw, and keeping
      // every prepended point OHLC-complete is what chart.ts's candle
      // gate expects.
      const dayStart = Math.floor(tickPts[0].x / 86_400_000) * 86_400_000;
      const prior = dayRows
        .filter((r) => r.x < dayStart && (chartMode !== "candles" || (r.o != null && r.h != null && r.l != null)))
        .map((r) => ({ x: r.x, v: cvFn(r.v)!, o: cvFn(r.o), h: cvFn(r.h), l: cvFn(r.l) }));
      dayViewStart = tickPts[0].x;
      series = [...prior, ...ticks];
    } else {
      dayViewStart = 0;
      // 5Y/ALL: aggregate to weekly/monthly buckets when that actually
      // thins the series (already-sparse sources pass through untouched).
      const bucketed = days >= 1825 ? bucketize(dayRows, days >= 3650 ? "month" : "week") : dayRows;
      const rows = bucketed.length >= 8 && bucketed.length < dayRows.length ? bucketed : dayRows;
      series = rows.map((r) => ({ x: r.x, v: cvFn(r.v)!, o: cvFn(r.o), h: cvFn(r.h), l: cvFn(r.l) }));
    }
  }

  // ---- the symbol's full daily history, fetched once and kept: ranges are
  // windows onto this one dataset, never separate loads, so wheel-zoom out
  // of the 1W window flows into the surrounding months (TradingView
  // behaviour) instead of empty space. The endpoint thins to at most 1500
  // REAL rows (sampled rows keep their real OHLC) and answers with a 300 s
  // cache header, so the refetch cadence below costs a few requests/hour.
  let fullRows: Pt[] = [];
  let fullAt = 0;
  let fullLoading: Promise<void> | null = null;
  function ensureFull(): Promise<void> {
    if (fullRows.length && Date.now() - fullAt < 240_000) return Promise.resolve();
    if (fullLoading) return fullLoading;
    fullLoading = (async () => {
      try {
        const j = await readJson(`${boot.api}/api/chart/${asset.sym}?days=3650&points=1500`);
        const rows = [...new Map((j.data || []).filter((d: any) => posNum(d.value) && posTime(d.date)).map((d: any) => ({ x: new Date(d.date).getTime(), v: d.value, o: posNum(d.open) ? d.open : undefined, h: posNum(d.high) ? d.high : undefined, l: posNum(d.low) ? d.low : undefined })).sort((a: Pt, b: Pt) => a.x - b.x).map((r: Pt) => [r.x, r] as [number, Pt])).values()]; // 1045: duplicate instants dedupe at ingestion (Map last-wins after the stable sort, the 1010 loadHistory / 1035 compare convention and the same winner chart.ts shape() picked downstream) — twins used to survive into dayRows, so bucketize took a bucket's open from the superseded first twin and its high/low extremes from both, drawing a weekly/monthly candle no real row supports; a duplicate-free payload is unchanged. 0535: bad OHLC leg -> close-only row, never a poisoned bucket extreme; 0555: bad date -> row dropped; 0600: order was assumed, never enforced — bucketize takes open from the first row it sees in a bucket and close from the last, so a descending/shuffled payload swapped every weekly/monthly candle's open and close (chart.ts shape() sorting masked it for the area line only). Sort ascending at ingestion; an already-ordered payload is unchanged (stable sort)
        if (rows.length) { fullRows = rows; fullAt = Date.now(); }
      } catch { /* keep whatever history is already loaded */ }
      fullLoading = null;
    })();
    return fullLoading;
  }

  let drawSeq = 0; // P0: stale-draw guard — a slow earlier range/poll must not paint over the range now selected
  async function drawChart() {
    const seq = ++drawSeq;
    const wantDays = days;
    const box = $("chart");
    if (!box || !data) return;
    if (boot.view === "compare") return compare();
    const rawRate = hasFxLocal() ? data.rates[country.cur] : 1;
    if (hasFxLocal() && !(Number.isFinite(rawRate) && rawRate > 0)) return; // 0835: no real page-currency rate — keep the reserved/previous chart instead of plotting USD values labelled as local currency at invented parity
    const rate = rawRate;
    cvFn = (v: any) => (typeof v === "number" ? (hasFxLocal() ? perUnit(asset, v, unit) * rate : v) : undefined);
    if (days === 1) {
      // The daily history loads alongside the ticks (same cached fetch
      // the other ranges use): applySeries prepends it to the 1D series
      // so wheel-zoom out of the day escalates into days/weeks/months
      // instead of stopping at the edge of the tick window. If it is
      // unavailable the 1D view simply keeps its previous ticks-only
      // behaviour — no placeholder data is ever drawn.
      void chartNear().then(() => loadChartModule()).catch(() => {}); // CLS/perf 2026-12-19: ~190KB chart chunk only once the chart nears the viewport (600px), beside the data fetches
      const [, j] = await Promise.all([ensureFull(), readJson(`${boot.api}/api/ticks/${asset.sym}?hours=24`).catch(() => null)]);
      if (seq !== drawSeq || days !== wantDays) return; // superseded while fetching: never touch shared series state
      dayRows = fullRows;
      try {
        if (!j) throw new Error("ticks unavailable");
        const pts = [...new Map((j.data || []).filter((d: any) => posNum(d.value) && posTime(d.ts)).map((d: any) => ({ x: new Date(d.ts).getTime(), v: d.value })).sort((a: { x: number }, b: { x: number }) => a.x - b.x).map((p: { x: number; v: number }) => [p.x, p] as [number, { x: number; v: number }])).values()]; // 1055: duplicate instants dedupe at ingestion (Map last-wins after the stable sort, the 1010 loadHistory / 1035 compare / 1045 ensureFull convention and the same winner chart.ts shape() picked downstream) — twins used to survive into tickPts, so aggregateCandles took a bucket open/high/low from the superseded twin, drawing a 1D candle no real tick supports, and twins alone passed the tickPts.length < 2 fallback gate; a duplicate-free payload is unchanged. 0535; 0555: bad ts -> tick dropped, never a NaN bucket width; 0600: aggregateCandles reads the span off the two END ticks and open/close off encounter order, and applySeries anchors the 1D window on tickPts[0] — a descending payload made the span negative (bucket width floored at 15 min, ~3x the candles) and swapped each bucket's open/close
        if (pts.length) tickPts = pts; // a failed/empty poll keeps the ticks already on screen
      } catch { /* keep previous ticks */ }
      const tickSpanH = tickPts.length > 1 ? (tickPts[tickPts.length-1].x - tickPts[0].x) / 3600000 : 0;
      const tickAgeH = tickPts.length ? (Date.now() - tickPts[tickPts.length-1].x) / 3600000 : 999;
      if (tickPts.length < 12 || tickSpanH < 6 || tickAgeH > 2) {
        // No intraday ticks exist for this symbol yet (DB off, or the symbol
        // is newly tracked): fall back to the 1M daily view - real data, and
        // the range buttons are re-marked so the UI never claims a 1D chart
        // it cannot honestly draw.
        days = 30;
        $("ranges")?.querySelectorAll("button").forEach((x) => { const on = (x as HTMLElement).dataset.days === "30"; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
        return drawChart();
      }
    } else {
      await ensureFull();
      if (seq !== drawSeq || days !== wantDays) return;
      dayRows = fullRows;
      tickPts = [];
    }
    applySeries();
    await paintChart(box);
  }
  const hasFxLocal = () => asset.kind !== "index" && asset.kind !== "forex";
  // The renderer itself lives in ./chart (Lightweight Charts). This bridge
  // hands it the derived series plus everything it needs to localize: the
  // page language, the currency label (empty on the ratio chart) and the
  // site's own number formatter.
  // First chart-module load waits until #chart is within 600px of the
  // viewport (same margin as deferred sections/ads); once loaded, polls
  // and range switches never re-gate. No IO => load immediately.
  let chartNearP: Promise<void> | null = null;
  function chartNear(): Promise<void> {
    if (chartModulePromise) return Promise.resolve();
    chartNearP ??= new Promise((res) => {
      const box = $("chart");
      if (!box || !("IntersectionObserver" in window)) { res(); return; }
      const r = box.getBoundingClientRect();
      if (r.bottom > -600 && r.top < window.innerHeight + 600) { res(); return; }
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); res(); } }, { rootMargin: "600px" });
      io.observe(box);
    });
    return chartNearP;
  }
  async function paintChart(box: HTMLElement, force = false) {
    const snap = { series, days, dayViewStart, chartMode, plain };
    let mod: typeof import("./chart");
    try { await chartNear(); mod = await loadChartModule(); }
    catch { return; } // chart code unreachable (offline): the reserved pane stays; prices are unaffected
    if (snap.series.length < 2) { mod.hideChart(box); return; }
    chartDrawn = true;
    mod.showChart(box, {
      points: snap.series,
      mode: snap.chartMode === "candles" ? "candles" : "area",
      forceMode: force,
      plain: snap.plain,
      intraday: snap.days === 1,
      lang: boot.lang,
      unitLabel: !snap.plain && hasFxLocal() ? country.cur : "",
      format: (v: number) => fmt(boot.lang, v),
      // A range switch is a new dataset identity (re-window); a poll, unit
      // switch or type toggle on the same range keeps the identity, so the
      // visitor's zoom — which may sit anywhere in the full history — and
      // the chosen chart type both survive it.
      viewKey: `${snap.plain ? "cmp" : "a"}:${snap.days}`,
      visibleDays: !snap.plain && snap.days > 1 && snap.days < 3650 ? snap.days : undefined,
      // 1D only (set by applySeries; 0 elsewhere, and the compare path
      // never calls applySeries): open the window on the first tick —
      // the daily history prepended before it is what zoom-out reveals.
      windowStartMs: snap.dayViewStart || undefined,
    });
  }

  // ---- compare two assets: ratio over time ----
  let cmpSeq = 0; // 0300: stale-response guard — a slow earlier pair must not overwrite the pair the selects now show
  async function compare() {
    const seq = ++cmpSeq;
    const box = $("chart");
    if (!box || !data) return;
    const sa = (staticsCache?.assets ?? []).find((x: any) => x.slug === ($("cmp-a") as HTMLSelectElement).value), sb = (staticsCache?.assets ?? []).find((x: any) => x.slug === ($("cmp-b") as HTMLSelectElement).value);
    if (!sa || !sb) return;
    const pa = data.items[sa.sym]?.price, pb = data.items[sb.sym]?.price;
    $("cmp-now")!.textContent = pa && pb ? fmt(boot.lang, pa / pb) : "—";
    try {
      const [ja, jb] = await Promise.all([sa.sym, sb.sym].map((s) => readJson(`${boot.api}/api/chart/${s}?days=${days}&points=300`)));
      if (seq !== cmpSeq) return;
      const mb = new Map<number, number>((jb.data || []).filter((d: any) => posNum(d.value) && posTime(d.date)).map((d: any) => [new Date(d.date).getTime(), d.value])); // 0535: a zero/negative denominator made an Infinity/negative ratio; 1035: keyed by instant, not raw date text — "2026-12-15" vs "2026-12-15T00:00:00.000Z" (or an offset shape) are the same moment but never met as strings, dropping a real ratio point; posTime on the denominator too, so a calendar-invalid denominator ("2026-02-31" rolls to 3 Mar) cannot match the rolled-over day it never named
      series = [...new Map((ja.data || []).filter((d: any) => posNum(d.value) && posTime(d.date) && mb.has(new Date(d.date).getTime())).map((d: any) => { const x = new Date(d.date).getTime(); return [x, { x, v: d.value / mb.get(x)! }] as [number, Pt]; })).values()]; // 0555: a malformed date matching on both sides still made an NaN-x ratio point; 1035: duplicate numerator instants dedupe here (Map last-wins, the same winner chart.ts shape() picked downstream) instead of surviving as twin points shape() hid by payload order
    } catch { if (seq !== cmpSeq) return; series = []; }
    plain = true; await paintChart(box);
  }

  // ---- price alert ----
  let alertSending = false; // 0255: double-submit guard (0134 class — developers/legal had it, this form did not; a double tap created duplicate alerts)
  $("alert-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (alertSending) return;
    alertSending = true;
    const f = e.target as HTMLFormElement, msg = $("alert-msg")!;
    f.setAttribute("aria-busy", "true");
    const fd = Object.fromEntries(new FormData(f)) as Record<string, string>;
    msg.className = "msg"; msg.textContent = "…";
    let ps: ReturnType<typeof postSignal> | undefined; // started at the POST below, not before the load() retry
    try {
      if (validTarget(fd.target, 1) == null) throw new Error("bad target"); // 0305: reject -5/0/1e999 before any fetch
      if (!data) await load(); // a slow first load should not fail the alert; retry once
      if (!data) throw new Error("no data");
      const c = ctx(), loc = local(c, asset, unit), usd = data.items[asset.sym]?.price;
      const factor = loc && usd ? loc / usd : hasFxLocal() ? NaN : 1; // display price per canonical price; 1025: a missing local figure (page-currency rate absent from the poll table, native rate absent, or price sanitized to null) defaulted the factor to invented parity 1, so the typed local-currency target was stored as the canonical USD target (250000 EGP kept as 250000 USD/oz — an above alert that can never fire, a below alert already true); NaN makes validTarget reject it with the existing error instead. Index/forex keep factor 1 definitionally: local() returns the canonical price itself there
      const target = validTarget(fd.target, factor);
      if (target == null) throw new Error("bad target");
      ps = postSignal();
      const r = await fetch(`${boot.api}/api/alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ps.signal, body: JSON.stringify({ email: fd.email, sym: asset.sym, dir: fd.dir, target, label: `${fd.target} ${hasFxLocal() ? country.cur : ""}`.trim(), lang: boot.lang, website: fd.website }) });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || "failed");
      track("alert_create", { method: "email", asset: asset.sym });
      msg.className = "msg ok"; msg.textContent = (document.querySelector("[data-alert-ok]") as HTMLElement)?.dataset.alertOk || "OK"; f.reset();
    } catch { msg.className = "msg err"; msg.textContent = (document.querySelector("[data-alert-err]") as HTMLElement)?.dataset.alertErr || "Error"; }
    finally { ps?.done(); alertSending = false; f.removeAttribute("aria-busy"); }
  });

  // ---- push price alerts: the bell next to the watchlist star. On the web
  // the control stays hidden until the backend reports a VAPID key (the
  // feature ships dark) and the browser supports PushManager; inside the
  // Capacitor app the same bell posts the native device token to
  // /api/push/native-alerts instead (no VAPID, no PushManager). Targets
  // use the exact math of the email form above: the visitor types the
  // displayed (local) price, we store target/factor so the backend
  // compares canonical prices.
  const pushSec = $("push-alert") as HTMLElement | null, bell = $("push-bell") as HTMLButtonElement | null;
  if (pushSec && bell && boot.view === "asset") {
    const pmsg = $("push-msg")!;
    const digestBox = $("push-digest") as HTMLInputElement | null;
    const ptxt = (name: string, fb: string) => (pushSec.dataset as Record<string, string>)[name] || fb;
    const vapidBytes = (s: string) => { const pad = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/")); const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; };
    const sha256Hex = async (text: string) => { const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join(""); };
    let vapid = "", psub: PushSubscription | null = null, psubHash = "";
    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
    let nativeHash = ""; // sha256 of the native token, once registered
    const renderMine = async () => {
      const box = $("push-mine"), list = $("push-list");
      const subHash = isNative ? nativeHash : psubHash;
      if (!box || !list || !subHash) return;
      if (!list.children.length) { box.hidden = false; list.innerHTML = skeletonRows(2); list.setAttribute("aria-busy", "true"); }
      try {
        const j = await readJson(`${boot.api}/api/push/${isNative ? "native-alerts" : "alerts"}?sub=${subHash}`);
        list.removeAttribute("aria-busy");
        if (digestBox && typeof j.digest === "boolean") digestBox.checked = j.digest;
        const rows = (j.alerts || []) as { id: number; sym: string; dir: string; target: number; label?: string }[];
        box.hidden = !rows.length;
        // 0130: label/sym come back from the API (label is user-typed) —
        // escape before innerHTML, incl. quotes for the aria-label attr.
        const esc = (s: unknown) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
        list.innerHTML = rows.map((a) => `<li><span>${esc(a.sym)} · ${a.dir === "below" ? "↓" : "↑"} ${esc(a.label || a.target)}</span><button class="btn ghost" type="button" data-del="${esc(a.id)}" aria-label="${esc(ptxt("pushDel", "Delete"))}: ${esc(a.sym)} ${a.dir === "below" ? "↓" : "↑"} ${esc(a.label || a.target)}">×</button></li>`).join("");
      } catch { /* the list is a nicety; saving still works without it */ }
    };
    const ensureSub = async (): Promise<PushSubscription | null> => {
      if (psub) return psub;
      if (!("Notification" in window)) { pmsg.className = "msg err"; pmsg.textContent = ptxt("pushUnsupported", "Unsupported"); return null; }
      const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (perm !== "granted") { pmsg.className = "msg err"; pmsg.textContent = ptxt("pushDenied", "Blocked"); return null; }
      const reg = await navigator.serviceWorker.ready;
      psub = await reg.pushManager.getSubscription();
      if (!psub) psub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes(vapid) });
      psubHash = await sha256Hex(psub.endpoint);
      await readJson(`${boot.api}/api/push/subscribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: psub.toJSON(), lang: boot.lang, cc: boot.cc }) }).catch(() => {}); // 0300: hung subscribe locked the 0255 push guard forever (its timeout starts after ensureSub)
      return psub;
    };
    (async () => {
      try {
        if (isNative) {
          // App shell: the bell is the native-alert entry point. The daily
          // digest is a web-push subscription feature, so its row hides.
          bell.hidden = false;
          const digestRow = digestBox?.closest(".push-digest") as HTMLElement | null;
          if (digestRow) digestRow.hidden = true;
          const { initPush, lastNativeToken } = await import("./push");
          await initPush(boot.api, boot.lang, boot.cc).catch(() => {});
          const t = lastNativeToken();
          if (t) { nativeHash = await sha256Hex(t.token); bell.classList.add("on"); }
          return;
        }
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
        if (Notification.permission === "denied") return;
        const rs = readSignal();
        let j: any;
        try { const r = await fetch(`${boot.api}/api/push/key`, { signal: rs.signal }); if (r.status !== 200) return; j = await r.json(); } finally { rs.done(); } // no VAPID key configured: stay dark
        if (!j.key) return;
        vapid = j.key; bell.hidden = false;
        const reg = await navigator.serviceWorker.ready;
        psub = await reg.pushManager.getSubscription();
        if (psub) { psubHash = await sha256Hex(psub.endpoint); bell.classList.add("on"); }
      } catch { /* push is optional; never break the page for it */ }
    })();
    bell.addEventListener("click", async () => {
      pushSec.hidden = !pushSec.hidden;
      bell.setAttribute("aria-expanded", String(!pushSec.hidden)); // 0130: bell declares aria-expanded/controls in AssetPage
      // The bell lights its sky accent while the panel is open, and stays
      // lit once this browser holds a subscription.
      if (!pushSec.hidden) bell.classList.add("on"); else if (!psub) bell.classList.remove("on");
      if (pushSec.hidden) return;
      pushSec.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); // post-#964: JS smooth scroll ignored reduced-motion
      pushSec.querySelector<HTMLElement>("input,select,button")?.focus({ preventScroll: true });
      try {
        if (!data) await load();
        const loc = data ? local(ctx(), asset, unit) : null, inp = $("push-target") as HTMLInputElement | null;
        if (inp && loc && !inp.value) inp.value = String(Math.round(loc * 100) / 100);
      } catch { /* leave the target empty */ }
      if (psubHash || nativeHash) renderMine();
    });
    let pushSending = false; // 0255: double-submit guard (0134 class; a double tap ran ensureSub + duplicate push alerts)
    $("push-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (pushSending) return;
      pushSending = true;
      const f = e.target as HTMLFormElement, fd = Object.fromEntries(new FormData(f)) as Record<string, string>;
      f.setAttribute("aria-busy", "true");
      pmsg.className = "msg"; pmsg.textContent = "…";
      let ps: ReturnType<typeof postSignal> | undefined; // started at the POST below — ensureSub may wait on the permission prompt
      try {
        // 0305: validate before ensureSub — never spend the browser's
        // one notification-permission prompt on a -5/0/1e999 target.
        if (validTarget(fd.target, 1) == null) throw new Error("bad target");
        const s = isNative ? null : await ensureSub(); if (!isNative && !s) return; // ensureSub already explained in the msg area
        if (!data) await load();
        if (!data) throw new Error("no data");
        const c = ctx(), loc = local(c, asset, unit), usd = data.items[asset.sym]?.price;
        const factor = loc && usd ? loc / usd : hasFxLocal() ? NaN : 1; // 1025: same invented-parity factor as the email form above — a push target typed in local currency was stored canonical when the local figure was missing; NaN rejects via validTarget, index/forex keep definitional 1
        const target = validTarget(fd.target, factor);
        if (target == null) throw new Error("bad target");
        const label = `${fd.target} ${hasFxLocal() ? country.cur : ""}`.trim();
        // Optimistic row: the new alert appears instantly (pending),
        // renderMine() replaces it with server truth on success, and
        // the catch below removes it if the save fails.
        const mineBox = $("push-mine"), mineList = $("push-list");
        let pendingRow: HTMLElement | null = null;
        if (mineBox && mineList) {
          mineBox.hidden = false;
          pendingRow = document.createElement("li");
          pendingRow.className = "rp-pending";
          pendingRow.textContent = `${asset.sym} · ${fd.dir === "below" ? "↓" : "↑"} ${label}`;
          mineList.prepend(pendingRow);
        }
        let j: any;
        if (isNative) {
          // Creating the alert is the explicit opt-in: nativeAlertToken
          // enables the alerts type (preserving other settings choices),
          // asks the system permission, and returns the device token.
          const { nativeAlertToken } = await import("./push");
          const t = await nativeAlertToken(boot.api, boot.lang, boot.cc);
          if (!t) { pmsg.className = "msg err"; pmsg.textContent = ptxt("pushDenied", "Blocked"); return; }
          ps = postSignal();
          const r = await fetch(`${boot.api}/api/push/native-alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ps.signal, body: JSON.stringify({ token: t.token, platform: t.platform, tokenKind: t.tokenKind, ...(t.previousToken ? { previousToken: t.previousToken } : {}), sym: asset.sym, dir: fd.dir, target, label, currency: country.cur, lang: boot.lang, cc: boot.cc }) });
          j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error || "failed");
          nativeHash = typeof j.sub === "string" ? j.sub : await sha256Hex(t.token);
          track("alert_create", { method: "native-push", asset: asset.sym });
        } else {
          ps = postSignal();
          const r = await fetch(`${boot.api}/api/push/alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ps.signal, body: JSON.stringify({ endpoint: s!.endpoint, keys: s!.toJSON().keys, sym: asset.sym, dir: fd.dir, target, label, currency: country.cur, lang: boot.lang }) });
          j = await r.json();
          if (!r.ok || !j.ok) throw new Error(j.error || "failed");
          track("alert_create", { method: "push", asset: asset.sym });
        }
        pmsg.className = "msg ok"; pmsg.textContent = ptxt("pushSaved", "OK");
        bell.classList.add("on");
        haptic("success");
        renderMine();
      } catch { document.querySelector("#push-list .rp-pending")?.remove(); haptic("error"); pmsg.className = "msg err"; pmsg.textContent = ptxt("pushErr", "Error"); }
      finally { ps?.done(); pushSending = false; f.removeAttribute("aria-busy"); }
    });
    digestBox?.addEventListener("change", async () => {
      if (isNative) return; // digest is web-push only; its row is hidden in the app
      const want = digestBox.checked;
      try {
        const s = await ensureSub(); if (!s) { digestBox.checked = false; return; } // ensureSub already explained in the msg area
        const rs = readSignal();
        let j: any, ok = false;
        try { const r = await fetch(`${boot.api}/api/push/digest`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: rs.signal, body: JSON.stringify({ sub: psubHash, on: want }) }); ok = r.ok; j = await r.json(); } finally { rs.done(); }
        if (!ok || !j.ok) throw new Error(j.error || "failed");
        pmsg.className = "msg ok"; pmsg.textContent = ptxt("pushSaved", "OK");
      } catch { digestBox.checked = !want; pmsg.className = "msg err"; pmsg.textContent = ptxt("pushErr", "Error"); }
    });
    $("push-list")?.addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest("[data-del]") as HTMLElement | null;
      const subHash = isNative ? nativeHash : psubHash;
      if (!b || !subHash) return;
      // 0540: the alert id comes back from the API (renderMine stamps it
      // into data-del; esc() there only neutralises & < " for the
      // attribute) and was interpolated raw into this DELETE path — a
      // malformed/compromised id like "../../keys/7" (or the backslash
      // form, which the URL parser also treats as separators) escaped
      // /api/push/alerts/ entirely and aimed the DELETE at another API
      // route, and "1?sub=…"/"1#…" injected query/fragment ahead of the
      // real sub. Encode it as one path segment (developers-page parity
      // for API-bound values); a bare "."/".." id is refused outright
      // because even %2E%2E is a dot segment to the URL parser, and an
      // empty id would DELETE the collection URL.
      const delId = b.dataset.del || "";
      if (!delId || delId === "." || delId === "..") return;
      const row = b.closest("li") as HTMLElement | null;
      if (row) row.hidden = true; // optimistic: gone instantly
      haptic("tap");
      try { await readJson(`${boot.api}/api/push/${isNative ? "native-alerts" : "alerts"}/${encodeURIComponent(delId)}?sub=${subHash}`, { method: "DELETE" }); }
      catch { if (row) row.hidden = false; haptic("error"); } // rollback
      renderMine();
    });
  }

  // ---- controls ----
  // Toggle groups rendered server-side (chart ranges / chart type) carry
  // their selected state only as the .on class; mirror it into
  // aria-pressed on init (clicks keep it in sync below). The unit seg is
  // rendered by render.ts with aria-pressed already.
  document.querySelectorAll("#ranges button, #ctypes button").forEach((x) => x.setAttribute("aria-pressed", String(x.classList.contains("on"))));
  page.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    // 2027-01-01: chart-expand must work before first draw (it was wired
    // only inside ensureChart, so a slow/failed chart left a dead button).
    if (b.id === "chart-expand" && !b.dataset.rpFsWired) { try { const mod = await loadChartModule(); mod.wireChartFullscreen(); if (b.dataset.rpFsWired) b.click(); } catch { /* offline: pane stays */ } }
    if (b.dataset.unit) { unit = b.dataset.unit; paint(); drawChart(); track("unit_switch", { unit: b.dataset.unit, asset: asset.sym }); }
    if (b.dataset.days) { days = +b.dataset.days; $("ranges")!.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); drawChart(); track("chart_range", { range_days: +b.dataset.days, asset: asset.sym }); }
    if (b.classList.contains("catmore")) {
      const sec = b.closest(".catsec");
      const open = sec?.classList.toggle("open");
      if (open && sec && b.dataset.kind && !sec.classList.contains("loaded")) {
        // First open: the server renders only the first 8 tiles per kind, so
        // build the rest now from the live data already on the device — same
        // markup, zero extra requests. If the data never arrived, leave the
        // section unmarked so the next open retries.
        if (!data) await load();
        if (data) { sec.querySelector(".tiles")?.insertAdjacentHTML("beforeend", renderHomeCatRest(ctx(), b.dataset.kind)); sec.classList.add("loaded"); }
      }
      sec?.querySelectorAll(".hx").forEach((x) => { (x as HTMLElement).hidden = !open; });
      b.setAttribute("aria-expanded", String(!!open));
      b.querySelector(".cm-a")?.toggleAttribute("hidden", !!open);
      b.querySelector(".cm-b")?.toggleAttribute("hidden", !open);
    }
    if (b.dataset.ctype) { chartMode = b.dataset.ctype; try { localStorage.setItem("chart-mode", chartMode); } catch {} $("ctypes")?.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); const box = $("chart"); if (box) { applySeries(); paintChart(box, true); } track("chart_type", { chart_type: b.dataset.ctype, asset: asset.sym }); }
  });
  page.addEventListener("change", (e) => { if (((e.target as HTMLElement).id || "").startsWith("cmp-")) { compare(); track("compare_use", { asset: asset.sym }); } });
  page.addEventListener("input", (e) => {
    const id = (e.target as HTMLElement).id;
    if (id.startsWith("cv-")) { convert(); trackOnce("converter", "converter_use", { asset: asset.sym }); }
    if (id.startsWith("gc-") || id.startsWith("zk-") || id.startsWith("roi-") || id.startsWith("un-") || id.startsWith("sc-") || id.startsWith("tx-") || id.startsWith("vt-") || id.startsWith("mk-")) {
      calc(id);
      const prefix = id.slice(0, id.indexOf("-"));
      const tool = ({ gc: "gold_calculator", zk: "zakat_calculator", roi: "roi_calculator", un: "unit_converter", sc: "silver_calculator", tx: "tax_calculator", vt: "vat_calculator", mk: "making_calculator" } as Record<string, string>)[prefix] || prefix;
      trackOnce(`calc:${prefix}`, "calculator_use", { calculator: tool, asset: asset.sym });
    }
    // 0300: no cmp- branch here — a <select> fires input AND change, so
    // compare() ran twice per pick (double chart fetches + a self-race);
    // the change handler above is the canonical one.
  });
  // Internal-search no-JS (2026-12-24): the form is a real GET to the
  // country home (?q=...); resolveSearch is the single matcher used by
  // both the JS submit handler and a ?q= landing (no-JS submit, OpenSearch
  // descriptor, WebSite SearchAction), so all three land identically.
  const resolveSearch = async (raw: string) => {
    const q = raw.trim().toLowerCase();
    if (!q) return;
    track("search", { search_term: q });
    const st = await loadStatic();
    const nq = norm(q);
    const hit = (s: unknown, both = false) => { const n = norm(String(s ?? "")); return !!n && (nq.includes(n) || (both && n.includes(nq))); }; // 0255: diacritic-folded (norm above); empty names never match (q.includes("") was always true)
    const a = st.assets.find((x: any) => hit(x.name, true) || hit(x.en));
    const c = st.countries.find((x: any) => hit(x.name) || hit(x.cur));
    if (a?.tail) { location.href = `/${boot.lang}/p/${a.slug}/`; return; }
    // Route through the same page-existence check the tiles use (assetHref):
    // a core asset with no page in the target country (e.g. an unpriced asset
    // in a lite country) lands on that country's home page, not a 404.
    // The statics asset list is the build snapshot's priced set, so its
    // non-tail slugs are exactly the pricedCore list assetHref expects.
    const tLang = c ? c.lang : boot.lang;
    const tCode = c ? c.code : boot.cc;
    const tc = COUNTRIES.find((x) => x.code === tCode);
    const asset = a ? ASSETS.find((x) => x.slug === a.slug) : undefined;
    const priced = st.assets.filter((x: any) => !x.tail).map((x: any) => x.slug);
    location.href = (asset && tc ? assetHref(tLang, tc, asset, priced, boot.gasTier ?? []) : null) ?? `/${tLang}/${tCode.toLowerCase()}/`;
  };
  $("search")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void resolveSearch(($("q") as HTMLInputElement).value);
  });
  // ?q= landing: prefill the box (term stays visible if resolution falls
  // back to this same country home, which strips q — no loop) and resolve.
  const qParam = new URLSearchParams(location.search).get("q");
  if (qParam && qParam.trim()) {
    const qi = $("q") as HTMLInputElement | null;
    if (qi) qi.value = qParam;
    void resolveSearch(qParam);
  }

  // ---- geo suggestion lives at the top of init (see the hoisted block after
  // the helpers above): it is LCP-critical on long-sentence languages, so it
  // must not queue behind the rest of init or behind the statics download. ----

  let histWired = false;
  async function loadHistory() {
    const sec = $("hist"), body = $("hist-body"), more = $("hist-more") as HTMLButtonElement | null;
    // CLS 2026-12-19: the sections ship as visible skeleton reserves
    // (AssetPage); a definitive no-data verdict collapses them only
    // while below the viewport — collapsing in/above view would pull
    // visible content up. Polls until the reader scrolls back above
    // them, same deferral as the ad/video collapse.
    const collapseHist = () => {
      const secs = [sec, $("khist")].filter(Boolean) as HTMLElement[];
      const tryHide = () => {
        let pending = false;
        for (const el of secs) {
          if (el.hidden) continue;
          if (el.getBoundingClientRect().top > window.innerHeight + 600) el.hidden = true;
          else pending = true;
        }
        return pending;
      };
      if (tryHide()) { const iv = setInterval(() => { if (!tryHide()) clearInterval(iv); }, 1000); }
    };
    if (!sec || !body || !data) { collapseHist(); return; }
    const rawRate = hasFxLocal() ? data.rates[country.cur] : 1;
    if (hasFxLocal() && !(Number.isFinite(rawRate) && rawRate > 0)) { collapseHist(); return; } // 0835: history/karat tables must not print USD closes as local currency at invented parity; section stays hidden/previous
    const rate = rawRate;
    try {
      // 31 days are fetched so the table can show 10 rows and expand to 30
      // (the 31st close is the previous close the oldest row's change needs).
      // Expanding re-uses this one response — no extra request is made.
      const j = await readJson(`${boot.api}/api/chart/${asset.sym}?days=31&points=31`);
      const rows = [...new Map((j.data || []).filter((d: any) => posNum(d.value) && posTime(d.date)).sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime()).map((d: any) => [new Date(d.date).getTime(), d])).values()]; // 0255: one malformed date made Intl throw and hid both history tables; 0535: a non-positive/non-finite close rendered as a real history/karat price and a fabricated day change; 0600: slice(-30).reverse() + previous-row lookup assume ascending order — a descending payload listed oldest first and inverted every day-change sign; 0610: finite-only let null/false/0 pose as 1 Jan 1970 (displayed row + fabricated next-row change) and an impossible day roll over — same posTime as the chart ingestion; 1010: duplicate-date rows survived filter+sort, so the table printed two closes for one day and the later duplicate's day change was computed against its same-day twin (a fabricated move), duplicates also pushed real days out of slice(-30) and repeated in the karat table — dedupe by timestamp at ingestion, last row wins, the same Map semantics chart.ts shape() already applies to the series sink; a duplicate-free payload is unchanged
      if (rows.length < 2) { collapseHist(); return; }
      const cvv = (v: number) => (hasFxLocal() ? perUnit(asset, v, unit) * rate : v);
      const last = rows.slice(-30).reverse();
      const histDateFmt = new Intl.DateTimeFormat(boot.lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); // 0150: one formatter for both history tables; 0255: d.date is a YYYY-MM-DD calendar day (UTC midnight parsed) — without timeZone:"UTC" every visitor west of UTC saw the previous day (chart axis already pins UTC)
      const histRows = last.map((d: any, i: number) => {
        const idx = rows.indexOf(d);
        const prev = idx > 0 ? rows[idx - 1].value : null;
        const chg = prev ? ((d.value - prev) / prev) * 100 : null;
        return `<tr${i >= 10 ? " hidden" : ""}><th scope="row">${histDateFmt.format(new Date(d.date))}</th><td class="n">${fmt(boot.lang, cvv(d.value))}</td><td class="n ${chg != null && chg < 0 ? "dn" : "up"}">${chg != null ? (chg >= 0 ? "+" : "") + chg.toFixed(2) + "%" : "—"}</td></tr>`;
      });
      body.innerHTML = histRows.join("");
      sec.hidden = false;
      // Gold page only: the per-karat previous-days table reuses this same
      // dated response (no extra request). Gram price per karat = the local
      // close per troy ounce / 31.1035 × k/24, from the real dated closes.
      const kb = $("khist-body"), ksec = $("khist");
      if (kb && ksec) {
        kb.innerHTML = rows.slice(-7).reverse().map((d: any) => {
          const oz = hasFxLocal() ? perUnit(asset, d.value, "ounce") * rate : d.value;
          const g24 = oz / 31.1035;
          const cells = [24, 22, 21, 18].map((k) => `<td class="n">${fmt(boot.lang, g24 * (k / 24))}</td>`).join("");
          return `<tr><th scope="row">${histDateFmt.format(new Date(d.date))}</th>${cells}</tr>`;
        }).join("");
        ksec.hidden = false;
      }
      if (more) {
        // The control only exists when there is more to show.
        more.hidden = last.length <= 10;
        more.disabled = more.hidden; // SSR ships it disabled (skeleton reserve); live rows make it real
        if (!histWired) {
          histWired = true;
          more.addEventListener("click", () => {
            const open = more.getAttribute("aria-expanded") !== "true";
            body.querySelectorAll("tr").forEach((tr, i) => { if (i >= 10) tr.toggleAttribute("hidden", !open); });
            more.setAttribute("aria-expanded", String(open));
            more.textContent = open ? more.dataset.less! : more.dataset.more!;
          });
        }
      }
    } catch { collapseHist(); /* history is an enhancement; the page stands without it */ }
  }
  const onRange = document.querySelector("#ranges button.on") as HTMLElement | null;
  if (onRange?.dataset.days) days = +onRange.dataset.days;
  $("ctypes")?.querySelectorAll("button").forEach((x) => { const on = (x as HTMLElement).dataset.ctype === chartMode; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); });
  convert(); calc();
  // Boot refresh gate (§1.9): the first live load waits until the page's
  // largest paint has settled, so the fetch + repaint + chart cycle never
  // competes with the hero price's first paint — the Phase 1 baseline
  // measured that element's render delay at 1.4–2.9 s with the ungated
  // boot. The server-rendered values are on screen meanwhile (they are
  // the LCP), the repaint itself is layout-neutral (verified by trace:
  // the first paint() changes no geometry), and the 60 s poll cadence
  // starts with the first load exactly as before. Fallbacks cap the wait
  // on browsers without the LCP API: window load + 400 ms, 2.5 s absolute.
  let bootStarted = false;
  const startBoot = () => {
    if (bootStarted) return;
    bootStarted = true;
    load(loadDicts()).then(() => loadHistory()); // PageSpeed 2026-12-19 network chain (1,762 ms): boot dicts -> overview/rates -> ticks ran strictly serially; dicts now load in parallel with overview/rates and gate only paint() inside loadOnce
    // Poll scheduler: timeout chain (not setInterval) so a slow response
    // never overlaps the next poll; hidden tabs do not poll at all and
    // catch up immediately on return; consecutive failures back off
    // ×2 up to 5 min, resetting on the first success.
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let preDataFails = 0; // consumption round 2: pre-data retry ladder (see tick)
    // Scale (2026-12-21): the schedule was exact — every client that
    // landed together (push alert, market open, backend wake) polled in
    // lockstep forever, and the deterministic x2 backoff / flat 10 s
    // pre-data retry re-synchronised the whole fleet on the same retry
    // instants during an outage. Jitter each wait by +-15% (capped at
    // +-30 s so hourly/agri cadences stay honest) around the nominal
    // pollDelay: the mean cadence and the backoff ladder are unchanged,
    // the fleet's phase spreads within one cycle and stays spread
    // (re-jittered every schedule). pollDelay itself stays nominal, so
    // the progress bar and backoff doubling read the same values.
    const schedule = () => { clearTimeout(pollTimer); const j = Math.min(pollDelay * 0.15, 30_000); pollTimer = setTimeout(tick, pollDelay + (Math.random() * 2 - 1) * j); };
    const tick = async () => {
      // 0123: hidden tabs do not reschedule — the visibilitychange handler
      // below ticks immediately on return, so a hidden wakeup every
      // pollDelay bought nothing.
      if (document.hidden) return;
      const ok = await load();
      // Until the first payload lands (chart undrawn, hero build-time)
      // retry at a flat 10 s spanning a backend cold wake (~1 min)
      // instead of backing off x2 to 5 min. Consumption round 2: the
      // flat 10 s used to run FOREVER during an outage — every open
      // tab hammering a 504ing origin 360x/hour. After 6 flat retries
      // it now backs off 20/40/60 s (cap), still recovering within a
      // minute of the origin returning.
      if (ok) { pollDelay = POLL_MS; preDataFails = 0; }
      else if (!data) { preDataFails++; pollDelay = preDataFails <= 6 ? 10_000 : Math.min(10_000 * 2 ** (preDataFails - 6), 60_000); }
      else pollDelay = Math.min(pollDelay * 2, 300_000);
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { pollDelay = POLL_MS; stampChip(); paintPollBar(); tick(); } });
  };
  try {
    let lcpTimer: ReturnType<typeof setTimeout> | undefined;
    const po = new PerformanceObserver((list) => {
      if (!list.getEntries().length) return;
      clearTimeout(lcpTimer);
      lcpTimer = setTimeout(() => { po.disconnect(); startBoot(); }, 250);
    });
    po.observe({ type: "largest-contentful-paint", buffered: true });
  } catch { /* no LCP API — the timers below still gate the boot */ }
  window.addEventListener("load", () => setTimeout(startBoot, 400));
  setTimeout(startBoot, 2500);
  // PageSpeed 2026-12-17: pause the marquee ticker animation while it is
  // off-screen (code-audit 2.11). Transform-only, but a permanently running
  // compositor animation still costs battery/paint on weak phones once the
  // user has scrolled past it. Hover/focus pause and reduced-motion rules
  // in CSS are untouched; no IO => animation runs exactly as before.
  const tkEl = document.getElementById("ticker");
  if (tkEl && "IntersectionObserver" in window) {
    new IntersectionObserver((es) => {
      for (const e of es) tkEl.classList.toggle("tk-off", !e.isIntersecting);
    }).observe(tkEl);
  }
  // 1 s ticker: freshness-stamp ageing (F2) + poll progress bar (F6). Frozen
  // while the tab is hidden so neither display overstates elapsed time.
  // 0123: the interval is actually cleared while hidden (previously it kept
  // waking every second just to early-return) and restarted on return;
  // pollElapsed semantics are unchanged (visible seconds only).
  let secTimer: ReturnType<typeof setInterval> | undefined;
  const secStart = () => { if (secTimer === undefined && !document.hidden) secTimer = setInterval(() => { if (document.hidden) return; pollElapsed += 1000; paintPollBar(); stampChip(); }, 1000); };
  document.addEventListener("visibilitychange", () => { if (document.hidden) { clearInterval(secTimer); secTimer = undefined; } else secStart(); });
  secStart();
  // Store-app push registration (no-op in browsers). CLS/perf
  // 2026-12-19: this lived OUTSIDE if(page) while referencing boot
  // (scoped inside it) — every page threw an unhandled rejection in
  // the idle callback and push never registered. Now inside scope,
  // and the chunk is not even imported outside the Capacitor shell.
  if ((window as any).Capacitor) {
    const __rpPush = () => { import("./push").then(({ initPush }) => initPush(boot.api, boot.lang, boot.cc)).catch(() => {}); };
    if ("requestIdleCallback" in window) requestIdleCallback(__rpPush, { timeout: 10000 }); else setTimeout(__rpPush, 5000);
  }
}
