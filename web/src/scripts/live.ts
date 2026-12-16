// Browser side: live prices, unit switch, chart, converter, calculators, search, geo suggestion.
// The page is already complete HTML without this script (first paint = build-time data).
import { ASSETS, perUnit, TROY_OZ_G } from "../data/assets";
import { COUNTRIES, langsFor } from "../data/countries";
import { registerDict, t, assetLabel } from "../i18n/ui";
import { countryName, fmt, pct } from "../lib/format";
import { renderBars, renderCurrencies, renderHero, renderHomeCatRest, renderMarkets, renderMarketsAll, renderRates, renderLocalGram, renderBeforeYouBuy, renderSide, renderStats, renderTicker, renderUsed, renderWatchlist, renderWeights, local, type Ctx, renderBrief } from "../lib/render";
import { assetHref } from "../lib/paths-core";
import { calcMaking, defaultMakingPerGram, karatGramPrice, makingBoundsPerGram } from "../lib/making-calc";
import { track, trackOnce } from "./analytics";
// The chart renderer (./chart — Lightweight Charts, ~190 KB of this page's
// bundle) loads on first use instead of with the page: the hero price is
// the LCP element and must not wait on chart code to download or parse
// (§1.9). First use is the first paintChart() call, which the boot gate
// below already places after LCP; until then the reserved chart box stays
// empty — the same state a no-JS visitor sees.
let chartModulePromise: Promise<typeof import("./chart")> | null = null;
function loadChartModule() { return (chartModulePromise ??= import("./chart")); }
import type { Data } from "../lib/api";

const page = document.getElementById("page");
if (page) {
  const boot = JSON.parse(page.dataset.boot || "{}");
  // Search/geo/compare data lives in one cached file per language (/boot/<lang>.json),
  // not inlined into every page. Loaded lazily, and preloaded when the browser is idle.
  let staticsP: Promise<any> | null = null;
  let staticsCache: any = null;
  const loadStatic = () => (staticsP ??= fetch(boot.statics).then((r) => r.json()).then((j) => (staticsCache = j)).catch(() => (staticsCache = { assets: [], countries: [], currencies: [] })));
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => loadStatic(), { timeout: 3000 }); else setTimeout(loadStatic, 2500);
  const country = COUNTRIES.find((x) => x.code === boot.cc)!;
  const asset = ASSETS.find((x) => x.slug === boot.slug)!;
  let unit: string = boot.unit;
  let days = 1; // default range is 1D (owner requirement); synced to the markup .on button at init below
  let data: Data | null = null;
  let updatedAt = 0;
  const $ = (id: string) => document.getElementById(id);
  const ctx = (): Ctx => ({ lang: boot.lang, country, asset, unit, data: data!, retail: boot.retail, fuel: boot.fuel ?? null, gp: boot.gp ?? null, heroHref: boot.heroHref, basis: boot.basis ?? null, gasTier: boot.gasTier ?? [] });
  const num = (id: string) => parseFloat(($(id) as HTMLInputElement)?.value || "0") || 0;

  // ---- geo suggestion (never a forced redirect, so search engines and users keep the page they asked for) ----
  // Hoisted to the top of init and fed by the parse-time prefetch in
  // AssetPage.astro (window.__rpGeoTrace): this banner is the largest painted
  // element on long-sentence languages (e.g. ka), so every sequential wait
  // before showing it used to land directly in LCP (3.0 s on /ka/ge/gold/
  // while sibling pages passed). The target row is computed from the bundled
  // catalogue with the exact expressions the /boot/<lang>.json generator
  // uses (countryName + the langsFor rule), so the banner no longer waits on
  // the statics download either; text and target hrefs are unchanged.
  (async () => {
    try {
      if (localStorage.getItem("geo-dismissed") || localStorage.getItem("pref")) return;
      // Same 1.5 s budget as the root router's trace fetch: a stalled trace
      // endpoint must not leave this hanging forever. The prefetched promise
      // cannot be aborted, so it is raced against the budget instead; the
      // fallback path keeps the original abort-controlled fetch (local dev,
      // prefetch blocked).
      const early = (window as any).__rpGeoTrace as Promise<string> | undefined;
      const txt = early
        ? await Promise.race([early, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("geo trace timeout")), 1500))])
        : await (async () => {
            const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 1500);
            try { return await fetch("/cdn-cgi/trace", { signal: ctl.signal }).then((r) => r.text()); } finally { clearTimeout(tm); }
          })();
      const loc = /loc=([A-Z]{2})/.exec(txt)?.[1];
      const found = COUNTRIES.find((x) => x.code === loc);
      if (!found || found.code === boot.cc) return;
      const target = { code: found.code, name: countryName(boot.lang, found.code), cur: found.cur, lang: langsFor(found).includes(boot.lang) ? boot.lang : langsFor(found)[0] };
      $("geo-text")!.textContent = boot.ui.geo_ask.replace("{country}", target.name).replace("{cur}", target.cur);
      $("geo-yes")!.textContent = boot.ui.geo_yes; $("geo-no")!.textContent = boot.ui.geo_no;
      $("geo")!.classList.add("show");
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
      $("geo-yes")!.onclick = () => { localStorage.setItem("pref", JSON.stringify({ path: targetHref })); try { document.cookie = "pref=" + encodeURIComponent(targetHref) + "; Path=/; Max-Age=31536000; SameSite=Lax; Secure"; } catch {} location.href = targetHref; };
      $("geo-no")!.onclick = () => { localStorage.setItem("geo-dismissed", "1"); $("geo")!.classList.remove("show"); };
    } catch { /* not on Cloudflare (local dev): no suggestion */ }
  })();

  async function loadDicts() {
    // Dictionaries ride in the /boot/<lang>.json payload (field `dict`);
    // the separate /i18n-data/<lang>.json files were retired to free
    // dist file-count headroom (20,000-file Pages cap, 2026-12-10).
    // Parallel, and the page language reuses loadStatic()'s single fetch
    // (it was downloaded + parsed twice: once here, once at idle).
    await Promise.all([...new Set(["en", boot.lang])].map(async (l) => {
      try {
        const j = l === boot.lang ? await loadStatic() : await fetch(`/boot/${l}.json`).then((r) => r.json());
        if (j?.dict?.ui) registerDict(l, j.dict);
      } catch { /* keep server-rendered text */ }
    }));
  }

  function paint() {
    if (!data) return;
    const c = ctx();
    { const tk = $("ticker")!; const fresh = new DOMParser().parseFromString(renderTicker(c), "text/html");
      const oldI = tk.querySelectorAll(".tk-i"), newI = fresh.querySelectorAll(".tk-i");
      if (oldI.length && oldI.length === newI.length) oldI.forEach((el, i) => { el.innerHTML = newI[i].innerHTML; });
      else tk.innerHTML = renderTicker(c); }
    if (boot.view === "asset" || boot.view === "home") {
      $("hero")!.innerHTML = renderHero(c);
      // Fullscreen chart overlay: the big live price that stays readable
      // while the chart is expanded (CSS shows it only in fullscreen).
      const fp = $("fs-price");
      if (fp) {
        const p = local(c, asset, unit), chg = data.items[asset.sym]?.changePct;
        fp.innerHTML = p != null ? `<span class="n">${fmt(boot.lang, p)} <small>${country.cur}</small></span>${chg != null ? `<span class="n ${chg >= 0 ? "up" : "dn"}">${chg >= 0 ? "▲" : "▼"} ${pct(boot.lang, chg)}</span>` : ""}` : "";
      }
      if ($("weights")) $("weights")!.innerHTML = renderWeights(c);
      if ($("side")) $("side")!.innerHTML = renderSide(c);
      if ($("stats")) $("stats")!.innerHTML = renderStats(c);
      if ($("currencies")) $("currencies")!.innerHTML = renderCurrencies(c);
      if ($("markets")) $("markets")!.innerHTML = renderMarkets(c);
      if ($("bars")) $("bars")!.innerHTML = renderBars(c);
      if ($("used")) $("used")!.innerHTML = renderUsed(c);
      if ($("localgram")) $("localgram")!.innerHTML = renderLocalGram(c);
      if ($("beforebuy-wrap")) $("beforebuy-wrap")!.innerHTML = renderBeforeYouBuy(c);
    }
    if ($("brief")) $("brief")!.innerHTML = renderBrief(c);
    fillVslot(); // paint() re-renders the brief block on every poll, wiping the injected widget: re-embed it
    if ($("markets-all")) $("markets-all")!.innerHTML = renderMarketsAll(c);
    if ($("rates-table")) { $("rates-table")!.innerHTML = renderRates(c); convert(); }
    if ($("calc") || $("makingcalc")) calc();
    if (boot.view === "compare") loadStatic().then(() => compare());
    renderWlStrip();
    stampChip();
  }

  // ---- freshness stamp (F2): the hero chip carries the plain "Updated"
  // label only. It used to show the price's elapsed age ("5m", "xh"),
  // re-rendered every second from THIS asset's timestamp in the overview
  // payload (items[sym].t) or the payload's assembly time; the owner
  // removed every elapsed-age rendering site-wide, so the stamp now just
  // re-asserts the plain label after each poll (the server render already
  // shows it — this keeps the chip stable across paints).
  const stampMs = () => {
    const it: any = data?.items?.[asset.sym];
    return typeof it?.t === "number" && it.t ? it.t : updatedAt;
  };
  function stampChip() {
    const chip = page!.querySelector("[data-updated]");
    if (chip && stampMs() && !chip.querySelector(".livedot")) {
      chip.textContent = "";
      const dot = document.createElement("i");
      dot.className = "livedot";
      dot.setAttribute("aria-hidden", "true");
      chip.append(dot, document.createTextNode(boot.ui.updated));
    }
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
  const paintPollBar = () => {
    const fill = document.querySelector("#pollbar i") as HTMLElement | null;
    if (fill) fill.style.width = `${Math.min(100, (pollElapsed / pollDelay) * 100)}%`;
  };

  // ---- watchlist (F3): localStorage rp_watch = array of symbols. The star
  // lives on the asset hero; the home strip renders tiles from live data.
  const wlRead = (): string[] => {
    try { const v = JSON.parse(localStorage.getItem("rp_watch") || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
  };
  const wlWrite = (list: string[]) => { try { localStorage.setItem("rp_watch", JSON.stringify(list)); } catch { /* private mode */ } };
  function renderWlStrip() {
    const sec = $("watchlist");
    if (!sec) return;
    const list = wlRead();
    sec.hidden = list.length === 0;
    if (!list.length) return;
    // The visitor HAS saved assets, so the empty-state line must never show —
    // tiles fill in as soon as the first poll lands.
    ($("wl-empty") as HTMLElement).hidden = true;
    if (!data) return;
    $("wl-tiles")!.innerHTML = renderWatchlist(ctx(), list);
  }
  const star = $("wl-star") as HTMLButtonElement | null;
  if (star && boot.view === "asset") {
    const syncStar = () => {
      const on = wlRead().includes(asset.sym);
      star.classList.toggle("on", on);
      star.setAttribute("aria-pressed", String(on));
      const label = on ? star.dataset.remove : star.dataset.add;
      if (label) { star.setAttribute("aria-label", label); star.title = label; }
    };
    star.hidden = false;
    syncStar();
    star.addEventListener("click", () => {
      const list = wlRead();
      const i = list.indexOf(asset.sym);
      if (i >= 0) list.splice(i, 1); else list.push(asset.sym);
      wlWrite(list);
      syncStar();
      renderWlStrip();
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
      try {
        await navigator.clipboard.writeText(shareUrl);
        track("share", { method: "clipboard", asset: asset.sym });
        const span = shareBtn.querySelector("span");
        if (span) { const old = span.textContent; span.textContent = "✓"; setTimeout(() => { span.textContent = old; }, 1600); }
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
  // The 22 Arab League member states, explicitly. ER (Eritrea) is
  // deliberately absent: it is an Arab League observer, not a member;
  // an Arabic-language ER page still shows the video via the lang rule.
  const ARAB_CC = new Set(["EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO", "IQ", "SY", "LB", "PS", "YE", "LY", "DZ", "MA", "TN", "SD", "MR", "SO", "DJ", "KM"]);
  const videoEligible =
    String(boot.lang || "").toLowerCase().split("-")[0] === "ar" ||
    ARAB_CC.has(String(boot.cc || "").toUpperCase());
  // Country/language switching is a full navigation on this site (the
  // Base.astro dropdowns are plain anchors that record `pref` and
  // follow the href; the geo banner does the same), so the gate is
  // evaluated on load from this page's boot lang/cc and the next page
  // re-evaluates with its own. fillVslot() re-checks on every paint()
  // poll anyway, so a re-rendered brief block can never resurrect it.
  let videoFile: { src: string; poster?: string; publishedDate?: string } | null = null;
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
  function videoDateLabel(): { text: string; iso: string } | null {
    const iso = videoFile?.publishedDate;
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const d = new Date(`${iso}T12:00:00Z`); // noon UTC: no zone shifts the day
    if (Number.isNaN(d.getTime())) return null;
    let date: string;
    try {
      date = new Intl.DateTimeFormat(boot.lang || "en", {
        timeZone: "Asia/Riyadh", day: "numeric", month: "long", year: "numeric",
      }).format(d);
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
    if (!videoFile) return;
    document.querySelectorAll<HTMLElement>(".vslot").forEach((slot) => {
      if (!slot.querySelector("video")) {
        slot.innerHTML = "";
        const v = document.createElement("video");
        v.controls = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.src = videoFile!.src;
        if (videoFile!.poster) v.poster = videoFile!.poster;
        v.setAttribute("aria-label", "Radar Price daily video");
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
        const time = document.createElement("time");
        time.dateTime = label.iso;
        time.textContent = label.text;
        chip.replaceChildren(time);
        chip.hidden = false;
      } else if (chip) {
        chip.hidden = true;
        chip.textContent = "";
      }
      slot.hidden = false;
    });
  }
  (async () => {
    if (!videoEligible || !document.querySelector(".vslot")) return;
    try {
      const r = await fetch(`${boot.api}/api/video/latest`);
      if (!r.ok) return;
      const j = await r.json();
      if (!j?.videoUrl) return;
      // videoUrl is backend-relative in KV mode, absolute (Cloudflare
      // R2 public URL) in R2 mode — only prefix the relative form.
      const absUrl = (u: string) => (/^https?:\/\//.test(u) ? u : `${boot.api}${u}`);
      videoFile = {
        src: absUrl(j.videoUrl),
        poster: j.posterUrl ? absUrl(j.posterUrl) : undefined,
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
    } catch { /* no video file: the slots stay hidden */ }
  })();

  let ratesAt = 0; // FX table refreshes hourly upstream; refetch at most every 5 min
  let liteAt = 0; // last full lite resync (delta polls in between)
  let chartAt = 0;
  async function load(): Promise<boolean> {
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
      const [o, r] = await Promise.all([
        fetch(`${boot.api}/api/overview${lite ? `?lite=1${delta ? `&since=${prevUpdated}` : ""}` : ""}`, { cache: "no-cache" }).then((x) => x.json()),
        wantRates ? fetch(`${boot.api}/api/rates`, { cache: "no-cache" }).then((x) => x.json()) : Promise.resolve(null),
      ]);
      if (r?.rates) ratesAt = Date.now();
      if (o?.items && (r?.rates || data?.rates)) {
        const items = lite
          ? { ...data!.items, ...Object.fromEntries(Object.entries(o.items).map(([sym, it]: [string, any]) => [sym, { ...data!.items[sym], ...it }])) }
          : o.items;
        data = { items, rates: r?.rates || data!.rates, live: true, updated: o.updated || undefined }; updatedAt = o.updated || Date.now();
        // Backend only moves `updated` when prices actually change; an
        // unchanged poll (the common case at 15 s) skips repaint + chart.
        const changed = o.updated !== prevUpdated;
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
    out.textContent = boot.ui.conv_result.replace("{amount}", fmt(boot.lang, amt)).replace("{from}", from).replace("{value}", fmt(boot.lang, v)).replace("{to}", to);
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
    const bounds = makingBoundsPerGram(d.range, gramPrice, d.fx ?? 1);
    if (rEl && bounds) {
      rEl.min = String(bounds.min); rEl.max = String(bounds.max);
      rEl.step = String(Math.max((bounds.max - bounds.min) / 100, 0.01));
    }
    if (!mkMakingDirty) {
      const def = defaultMakingPerGram({ range: d.range, gramPrice, fx: d.fx ?? 1, factorPct: d.factorPct });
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
    const rate = data?.rates[country.cur] ?? (parseFloat(box.dataset.rate || "") || 1);
    const gold = data?.items.GOLD?.price ?? (parseFloat(box.dataset.gold || "") || null);
    const silver = data?.items.SILVER?.price ?? (parseFloat(box.dataset.silver || "") || null);
    if (gold == null && silver == null) return;
    const unitsG: Record<string, number> = { gram: 1, ounce: TROY_OZ_G, kilo: 1000, tola: 11.6638 };
    if (gold != null) {
      const grams = num("gc-w") * (unitsG[($("gc-u") as HTMLSelectElement).value] ?? 1);
      const k = parseFloat(($("gc-k") as HTMLSelectElement).value);
      $("gc-out")!.textContent = `${fmt(boot.lang, (gold / TROY_OZ_G) * rate * grams * (k / 24))} ${country.cur}`;
      $("zk-ng")!.textContent = `${fmt(boot.lang, (gold / TROY_OZ_G) * rate * 85)} ${country.cur}`;
    }
    if (silver != null) $("zk-ns")!.textContent = `${fmt(boot.lang, (silver / TROY_OZ_G) * rate * 595)} ${country.cur}`;
    if (gold != null && silver != null) {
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
      if (price != null) {
        const grams = num("sc-w") * (unitsG[($("sc-u") as HTMLSelectElement).value] ?? 1);
        const melt = (price / TROY_OZ_G) * rate * grams * parseFloat(pur);
        const disc = Math.min(90, Math.max(0, num("sc-d")));
        $("sc-melt")!.textContent = `${fmt(boot.lang, melt)} ${country.cur}`;
        $("sc-out")!.textContent = `${fmt(boot.lang, melt * (1 - disc / 100))} ${country.cur}`;
      }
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
          const vatAmt = vatPct != null ? (!isBullion && sel.vm ? (sel.mk != null ? ((base * sel.mk) / 100) * vatPct / 100 : null) : ((base + (dutyAmt ?? 0)) * vatPct) / 100) : null;
          $("tx-base")!.textContent = `${fmt(boot.lang, base)} ${sel.cur}`;
          $("tx-duty-row")!.style.display = dutyAmt == null ? "none" : "";
          $("tx-vat-row")!.style.display = vatAmt == null ? "none" : "";
          if (dutyAmt != null) $("tx-duty")!.textContent = `${fmt(boot.lang, dutyAmt)} ${sel.cur} (${fmt(boot.lang, sel.duty)}%)`;
          if (vatAmt != null) $("tx-vat")!.textContent = `${fmt(boot.lang, vatAmt)} ${sel.cur} (${fmt(boot.lang, vatPct)}%)`;
          const noData = dutyAmt == null && vatAmt == null;
          $("tx-nodata")!.hidden = !noData;
          $("tx-out")!.textContent = noData ? "—" : `${fmt(boot.lang, base + (dutyAmt ?? 0) + (vatAmt ?? 0))} ${sel.cur}`;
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
      const ticks = chartMode === "candles"
        ? aggregateCandles(tickPts).map((c) => ({ x: c.x, v: cvFn(c.v)!, o: cvFn(c.o), h: cvFn(c.h), l: cvFn(c.l) }))
        : tickPts.map((p) => ({ x: p.x, v: cvFn(p.v)! }));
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
        const j = await fetch(`${boot.api}/api/chart/${asset.sym}?days=3650&points=1500`).then((x) => x.json());
        const rows = (j.data || []).filter((d: any) => typeof d.value === "number").map((d: any) => ({ x: new Date(d.date).getTime(), v: d.value, o: d.open, h: d.high, l: d.low }));
        if (rows.length) { fullRows = rows; fullAt = Date.now(); }
      } catch { /* keep whatever history is already loaded */ }
      fullLoading = null;
    })();
    return fullLoading;
  }

  async function drawChart() {
    const box = $("chart");
    if (!box || !data) return;
    if (boot.view === "compare") return compare();
    const rate = hasFxLocal() ? data.rates[country.cur] ?? 1 : 1;
    cvFn = (v: any) => (typeof v === "number" ? (hasFxLocal() ? perUnit(asset, v, unit) * rate : v) : undefined);
    if (days === 1) {
      // The daily history loads alongside the ticks (same cached fetch
      // the other ranges use): applySeries prepends it to the 1D series
      // so wheel-zoom out of the day escalates into days/weeks/months
      // instead of stopping at the edge of the tick window. If it is
      // unavailable the 1D view simply keeps its previous ticks-only
      // behaviour — no placeholder data is ever drawn.
      await ensureFull();
      dayRows = fullRows;
      try {
        const j = await fetch(`${boot.api}/api/ticks/${asset.sym}?hours=24`).then((x) => x.json());
        const pts = (j.data || []).filter((d: any) => typeof d.value === "number").map((d: any) => ({ x: new Date(d.ts).getTime(), v: d.value }));
        if (pts.length) tickPts = pts; // a failed/empty poll keeps the ticks already on screen
      } catch { /* keep previous ticks */ }
      if (tickPts.length < 2) {
        // No intraday ticks exist for this symbol yet (DB off, or the symbol
        // is newly tracked): fall back to the 1M daily view - real data, and
        // the range buttons are re-marked so the UI never claims a 1D chart
        // it cannot honestly draw.
        days = 30;
        $("ranges")?.querySelectorAll("button").forEach((x) => x.classList.toggle("on", (x as HTMLElement).dataset.days === "30"));
        return drawChart();
      }
    } else {
      await ensureFull();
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
  async function paintChart(box: HTMLElement, force = false) {
    let mod: typeof import("./chart");
    try { mod = await loadChartModule(); }
    catch { return; } // chart code unreachable (offline): the reserved pane stays; prices are unaffected
    if (series.length < 2) { mod.hideChart(box); return; }
    chartDrawn = true;
    mod.showChart(box, {
      points: series,
      mode: chartMode === "candles" ? "candles" : "area",
      forceMode: force,
      plain,
      intraday: days === 1,
      lang: boot.lang,
      unitLabel: !plain && hasFxLocal() ? country.cur : "",
      format: (v: number) => fmt(boot.lang, v),
      // A range switch is a new dataset identity (re-window); a poll, unit
      // switch or type toggle on the same range keeps the identity, so the
      // visitor's zoom — which may sit anywhere in the full history — and
      // the chosen chart type both survive it.
      viewKey: `${plain ? "cmp" : "a"}:${days}`,
      visibleDays: !plain && days > 1 && days < 3650 ? days : undefined,
      // 1D only (set by applySeries; 0 elsewhere, and the compare path
      // never calls applySeries): open the window on the first tick —
      // the daily history prepended before it is what zoom-out reveals.
      windowStartMs: dayViewStart || undefined,
    });
  }

  // ---- compare two assets: ratio over time ----
  async function compare() {
    const box = $("chart");
    if (!box || !data) return;
    const sa = (staticsCache?.assets ?? []).find((x: any) => x.slug === ($("cmp-a") as HTMLSelectElement).value), sb = (staticsCache?.assets ?? []).find((x: any) => x.slug === ($("cmp-b") as HTMLSelectElement).value);
    if (!sa || !sb) return;
    const pa = data.items[sa.sym]?.price, pb = data.items[sb.sym]?.price;
    $("cmp-now")!.textContent = pa && pb ? fmt(boot.lang, pa / pb) : "—";
    try {
      const [ja, jb] = await Promise.all([sa.sym, sb.sym].map((s) => fetch(`${boot.api}/api/chart/${s}?days=${days}&points=300`).then((x) => x.json())));
      const mb = new Map<string, number>((jb.data || []).map((d: any) => [d.date, d.value]));
      series = (ja.data || []).filter((d: any) => mb.has(d.date)).map((d: any) => ({ x: new Date(d.date).getTime(), v: d.value / mb.get(d.date)! }));
    } catch { series = []; }
    plain = true; await paintChart(box);
  }

  // ---- price alert ----
  $("alert-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, msg = $("alert-msg")!;
    const fd = Object.fromEntries(new FormData(f)) as Record<string, string>;
    msg.className = "msg"; msg.textContent = "…";
    try {
      if (!data) await load(); // a slow first load should not fail the alert; retry once
      if (!data) throw new Error("no data");
      const c = ctx(), loc = local(c, asset, unit), usd = data.items[asset.sym]?.price;
      const factor = loc && usd ? loc / usd : 1; // display price per canonical price
      const r = await fetch(`${boot.api}/api/alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: fd.email, sym: asset.sym, dir: fd.dir, target: Number(fd.target) / factor, label: `${fd.target} ${hasFxLocal() ? country.cur : ""}`.trim(), lang: boot.lang, website: fd.website }) });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || "failed");
      track("alert_create", { method: "email", asset: asset.sym });
      msg.className = "msg ok"; msg.textContent = (document.querySelector("[data-alert-ok]") as HTMLElement)?.dataset.alertOk || "OK"; f.reset();
    } catch { msg.className = "msg err"; msg.textContent = (document.querySelector("[data-alert-err]") as HTMLElement)?.dataset.alertErr || "Error"; }
  });

  // ---- web push price alerts: the bell next to the watchlist star. The whole
  // control stays hidden until the backend reports a VAPID key (the feature
  // ships dark) and the browser supports PushManager. Targets use the exact
  // math of the email form above: the visitor types the displayed (local)
  // price, we store target/factor so the backend compares canonical prices.
  const pushSec = $("push-alert") as HTMLElement | null, bell = $("push-bell") as HTMLButtonElement | null;
  if (pushSec && bell && boot.view === "asset") {
    const pmsg = $("push-msg")!;
    const digestBox = $("push-digest") as HTMLInputElement | null;
    const ptxt = (name: string, fb: string) => (pushSec.dataset as Record<string, string>)[name] || fb;
    const vapidBytes = (s: string) => { const pad = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/")); const out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out; };
    const sha256Hex = async (text: string) => { const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join(""); };
    let vapid = "", psub: PushSubscription | null = null, psubHash = "";
    const renderMine = async () => {
      const box = $("push-mine"), list = $("push-list");
      if (!box || !list || !psubHash) return;
      try {
        const r = await fetch(`${boot.api}/api/push/alerts?sub=${psubHash}`); const j = await r.json();
        if (digestBox && typeof j.digest === "boolean") digestBox.checked = j.digest;
        const rows = (j.alerts || []) as { id: number; sym: string; dir: string; target: number; label?: string }[];
        box.hidden = !rows.length;
        list.innerHTML = rows.map((a) => `<li><span>${a.sym} · ${a.dir === "below" ? "↓" : "↑"} ${a.label || a.target}</span><button class="btn ghost" type="button" data-del="${a.id}" aria-label="${ptxt("pushDel", "Delete")}">×</button></li>`).join("");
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
      await fetch(`${boot.api}/api/push/subscribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: psub.toJSON(), lang: boot.lang, cc: boot.cc }) }).catch(() => {});
      return psub;
    };
    (async () => {
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
        if (Notification.permission === "denied") return;
        const r = await fetch(`${boot.api}/api/push/key`);
        if (r.status !== 200) return; // no VAPID key configured: stay dark
        const j = await r.json(); if (!j.key) return;
        vapid = j.key; bell.hidden = false;
        const reg = await navigator.serviceWorker.ready;
        psub = await reg.pushManager.getSubscription();
        if (psub) { psubHash = await sha256Hex(psub.endpoint); bell.classList.add("on"); }
      } catch { /* push is optional; never break the page for it */ }
    })();
    bell.addEventListener("click", async () => {
      pushSec.hidden = !pushSec.hidden;
      // The bell lights its sky accent while the panel is open, and stays
      // lit once this browser holds a subscription.
      if (!pushSec.hidden) bell.classList.add("on"); else if (!psub) bell.classList.remove("on");
      if (pushSec.hidden) return;
      try {
        if (!data) await load();
        const loc = data ? local(ctx(), asset, unit) : null, inp = $("push-target") as HTMLInputElement | null;
        if (inp && loc && !inp.value) inp.value = String(Math.round(loc * 100) / 100);
      } catch { /* leave the target empty */ }
      if (psubHash) renderMine();
    });
    $("push-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target as HTMLFormElement, fd = Object.fromEntries(new FormData(f)) as Record<string, string>;
      pmsg.className = "msg"; pmsg.textContent = "…";
      try {
        const s = await ensureSub(); if (!s) return; // ensureSub already explained in the msg area
        if (!data) await load();
        if (!data) throw new Error("no data");
        const c = ctx(), loc = local(c, asset, unit), usd = data.items[asset.sym]?.price;
        const factor = loc && usd ? loc / usd : 1;
        const r = await fetch(`${boot.api}/api/push/alerts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: s.endpoint, keys: s.toJSON().keys, sym: asset.sym, dir: fd.dir, target: Number(fd.target) / factor, label: `${fd.target} ${hasFxLocal() ? country.cur : ""}`.trim(), currency: country.cur, lang: boot.lang }) });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || "failed");
        track("alert_create", { method: "push", asset: asset.sym });
        pmsg.className = "msg ok"; pmsg.textContent = ptxt("pushSaved", "OK");
        bell.classList.add("on");
        renderMine();
      } catch { pmsg.className = "msg err"; pmsg.textContent = ptxt("pushErr", "Error"); }
    });
    digestBox?.addEventListener("change", async () => {
      const want = digestBox.checked;
      try {
        const s = await ensureSub(); if (!s) { digestBox.checked = false; return; } // ensureSub already explained in the msg area
        const r = await fetch(`${boot.api}/api/push/digest`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sub: psubHash, on: want }) });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || "failed");
        pmsg.className = "msg ok"; pmsg.textContent = ptxt("pushSaved", "OK");
      } catch { digestBox.checked = !want; pmsg.className = "msg err"; pmsg.textContent = ptxt("pushErr", "Error"); }
    });
    $("push-list")?.addEventListener("click", async (e) => {
      const b = (e.target as HTMLElement).closest("[data-del]") as HTMLElement | null;
      if (!b || !psubHash) return;
      try { await fetch(`${boot.api}/api/push/alerts/${b.dataset.del}?sub=${psubHash}`, { method: "DELETE" }); } catch { /* ignore */ }
      renderMine();
    });
  }

  // ---- controls ----
  page.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (!b) return;
    if (b.dataset.unit) { unit = b.dataset.unit; paint(); drawChart(); track("unit_switch", { unit: b.dataset.unit, asset: asset.sym }); }
    if (b.dataset.days) { days = +b.dataset.days; $("ranges")!.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); drawChart(); track("chart_range", { range_days: +b.dataset.days, asset: asset.sym }); }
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
      b.querySelector(".cm-a")?.toggleAttribute("hidden", !!open);
      b.querySelector(".cm-b")?.toggleAttribute("hidden", !open);
    }
    if (b.dataset.ctype) { chartMode = b.dataset.ctype; try { localStorage.setItem("chart-mode", chartMode); } catch {} $("ctypes")?.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); const box = $("chart"); if (box) { applySeries(); paintChart(box, true); } track("chart_type", { chart_type: b.dataset.ctype, asset: asset.sym }); }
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
    if (id.startsWith("cmp-")) compare();
  });
  $("search")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = ($("q") as HTMLInputElement).value.trim().toLowerCase();
    if (!q) return;
    track("search", { search_term: q });
    const st = await loadStatic();
    const a = st.assets.find((x: any) => q.includes(x.name.toLowerCase()) || q.includes(x.en.toLowerCase()) || x.name.toLowerCase().includes(q));
    const c = st.countries.find((x: any) => q.includes(x.name.toLowerCase()) || q.includes(x.cur.toLowerCase()));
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
  });

  // ---- geo suggestion lives at the top of init (see the hoisted block after
  // the helpers above): it is LCP-critical on long-sentence languages, so it
  // must not queue behind the rest of init or behind the statics download. ----

  let histWired = false;
  async function loadHistory() {
    const sec = $("hist"), body = $("hist-body"), more = $("hist-more") as HTMLButtonElement | null;
    if (!sec || !body || !data) return;
    try {
      // 31 days are fetched so the table can show 10 rows and expand to 30
      // (the 31st close is the previous close the oldest row's change needs).
      // Expanding re-uses this one response — no extra request is made.
      const j = await fetch(`${boot.api}/api/chart/${asset.sym}?days=31&points=31`).then((x) => x.json());
      const rows = (j.data || []).filter((d: any) => typeof d.value === "number");
      if (rows.length < 2) return;
      const rate = hasFxLocal() ? data.rates[country.cur] ?? 1 : 1;
      const cvv = (v: number) => (hasFxLocal() ? perUnit(asset, v, unit) * rate : v);
      const last = rows.slice(-30).reverse();
      const histRows = last.map((d: any, i: number) => {
        const idx = rows.indexOf(d);
        const prev = idx > 0 ? rows[idx - 1].value : null;
        const chg = prev ? ((d.value - prev) / prev) * 100 : null;
        return `<tr${i >= 10 ? " hidden" : ""}><td>${new Date(d.date).toLocaleDateString(boot.lang, { day: "numeric", month: "short", year: "numeric" })}</td><td class="n">${fmt(boot.lang, cvv(d.value))}</td><td class="n ${chg != null && chg < 0 ? "dn" : "up"}">${chg != null ? (chg >= 0 ? "+" : "") + chg.toFixed(2) + "%" : "—"}</td></tr>`;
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
          return `<tr><td>${new Date(d.date).toLocaleDateString(boot.lang, { day: "numeric", month: "short", year: "numeric" })}</td>${cells}</tr>`;
        }).join("");
        ksec.hidden = false;
      }
      if (more) {
        // The control only exists when there is more to show.
        more.hidden = last.length <= 10;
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
    } catch { /* history is an enhancement; the page stands without it */ }
  }
  const onRange = document.querySelector("#ranges button.on") as HTMLElement | null;
  if (onRange?.dataset.days) days = +onRange.dataset.days;
  $("ctypes")?.querySelectorAll("button").forEach((x) => x.classList.toggle("on", (x as HTMLElement).dataset.ctype === chartMode || (chartMode === "area" && (x as HTMLElement).dataset.ctype === "area")));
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
    loadDicts().then(async () => { await load(); loadHistory(); });
    // Poll scheduler: timeout chain (not setInterval) so a slow response
    // never overlaps the next poll; hidden tabs do not poll at all and
    // catch up immediately on return; consecutive failures back off
    // ×2 up to 5 min, resetting on the first success.
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => { clearTimeout(pollTimer); pollTimer = setTimeout(tick, pollDelay); };
    const tick = async () => {
      if (document.hidden) { schedule(); return; }
      const ok = await load();
      pollDelay = ok ? POLL_MS : Math.min(pollDelay * 2, 300_000);
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { pollDelay = POLL_MS; tick(); } });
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
  // 1 s ticker: freshness-stamp ageing (F2) + poll progress bar (F6). Frozen
  // while the tab is hidden so neither display overstates elapsed time.
  setInterval(() => { if (!document.hidden) { pollElapsed += 1000; paintPollBar(); } stampChip(); }, 1000);
}

// Store-app push registration (no-op in browsers).
try { const { initPush } = await import("./push"); initPush(boot.api, boot.lang, boot.cc); } catch {}
