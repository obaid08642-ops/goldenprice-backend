// test-telegram.mjs — fixture tests for telegram.js's pure helpers.
// Run from the repo root AFTER applying the patch:  node test-telegram.mjs
// No network, no token: only parser / formatter / brief-builder behaviour.
import assert from "node:assert";
import { buildWeeklyBrief } from "./brief.js";
import { telegramSecret, mapSiteLang, parseCommand, findAsset, formatPriceReply, buildBriefTexts, buildBriefCaption, buildVideoCaption, DEFAULT_VIDEO_HASHTAGS, DEFAULT_AI_DISCLOSURE, VIDEO_CAPTION_LIMIT, buildWeeklyTexts, buildWeeklyKeyboard, isWeeklyWindow, riyadhDayHour, sendChannelVideo, buildCategoryKeyboard, buildAssetKeyboard, parseMenuCallback, MENU_KINDS, MENU_PAGE_SIZE, parseAlertCommand, resolveAlertTarget, alertCrossed, TG_ALERT_LIMIT } from "./telegram.js";

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("PASS", name); };

// Fixture catalog shaped exactly like catalog.js entries.
const CATALOG = [
  { sym: "GOLD", slug: "gold", kind: "precious", code: "Au", name: "Gold", units: [{ key: "gram", f: 1 / 31.1035 }, { key: "ounce", f: 1 }], karats: [24, 22, 21, 18, 14, 12, 10] },
  { sym: "SILVER", slug: "silver", kind: "precious", code: "Ag", name: "Silver", units: [{ key: "gram", f: 1 / 31.1035 }, { key: "ounce", f: 1 }] },
  { sym: "COPPER", slug: "copper", kind: "industrial", code: "Cu", name: "Copper", units: [{ key: "ton", f: 1 }, { key: "kilo", f: 0.001 }] },
  { sym: "WTI", slug: "wti-oil", kind: "energy", code: "WTI", name: "WTI crude oil", units: [{ key: "barrel", f: 1 }] },
  { sym: "NATGAS", slug: "natural-gas", kind: "energy", code: "NG", name: "Natural gas", units: [{ key: "mmbtu", f: 1 }] },
  { sym: "BTC", slug: "bitcoin", kind: "crypto", code: "BTC", name: "Bitcoin", units: [{ key: "coin", f: 1 }], tail: true },
  { sym: "SPX", slug: "sp-500", kind: "index", code: "^GSPC", name: "S&P 500", units: [{ key: "point", f: 1 }], index: true },
];
const GOLD = CATALOG[0], BTC = CATALOG[5], SPX = CATALOG[6];
const RATES = { EGP: 50, SAR: 3.75, AED: 3.6725 };

// Menu fixture: the shipped kinds, with 15 extra crypto entries (16 total)
// so the asset pagination actually bites.
const MENU_CATALOG = [
  ...CATALOG,
  ...Array.from({ length: 15 }, (_, i) => ({ sym: `C${i}`, slug: `coin-${i}`, kind: "crypto", code: `C${i}`, name: `Coin ${i}`, units: [{ key: "coin", f: 1 }], tail: true })),
  { sym: "EURUSD", slug: "eur-usd", kind: "forex", code: "EUR/USD", name: "Euro / US Dollar", units: [{ key: "rate", f: 1 }], tail: true },
];

ok("telegramSecret is a deterministic 32-char hex", () => {
  const s = telegramSecret("123456:ABC-DEF");
  assert.match(s, /^[a-f0-9]{32}$/);
  assert.equal(s, telegramSecret("123456:ABC-DEF"));
  assert.notEqual(s, telegramSecret("654321:XYZ"));
});

ok("mapSiteLang maps Telegram codes onto site languages", () => {
  const langs = ["en", "ar", "es", "tr", "id", "hi", "pt"];
  assert.equal(mapSiteLang("en-US", langs), "en");
  assert.equal(mapSiteLang("ar-EG", langs), "ar");
  assert.equal(mapSiteLang("pt-br", langs), "pt");
  assert.equal(mapSiteLang("xx", langs), "en");
  assert.equal(mapSiteLang("", langs), "en");
  assert.equal(mapSiteLang(undefined, langs), "en");
});

ok("parseCommand handles commands, countries and bare names", () => {
  assert.deepEqual(parseCommand("/price copper eg"), { cmd: "price", query: "copper", cc: "EG" });
  assert.deepEqual(parseCommand("/gold sa"), { cmd: "price", query: "gold", cc: "SA" });
  assert.deepEqual(parseCommand("/silver"), { cmd: "price", query: "silver", cc: null });
  assert.deepEqual(parseCommand("/start"), { cmd: "start", query: "", cc: null });
  assert.deepEqual(parseCommand("/country Egypt"), { cmd: "country", query: "Egypt", cc: null });
  assert.deepEqual(parseCommand("bitcoin"), { cmd: "price", query: "bitcoin", cc: null });
  assert.equal(parseCommand("/price natural gas").query, "natural gas");
  assert.equal(parseCommand("/price gold egypt").cc, "EG");
  assert.equal(parseCommand("").cmd, "unknown");
});

ok("findAsset resolves symbol, slug, code and name", () => {
  assert.equal(findAsset("gold", CATALOG).sym, "GOLD");
  assert.equal(findAsset("BTC", CATALOG).sym, "BTC");
  assert.equal(findAsset("natural gas", CATALOG).sym, "NATGAS");
  assert.equal(findAsset("wti", CATALOG).sym, "WTI");
  assert.equal(findAsset("copper", CATALOG).sym, "COPPER");
  assert.equal(findAsset("zzzz", CATALOG), null);
  assert.equal(findAsset("", CATALOG), null);
});

ok("formatPriceReply: gold with a country shows local karat grams + ounce", () => {
  const r = formatPriceReply({ lang: "en", meta: GOLD, item: { price: 2654.3, unit: "oz", changePct: 0.84, stale: false }, rates: RATES, cc: "EG" });
  assert.ok(r, "reply expected");
  const gramEgp = (2654.3 / 31.1035) * 50; // ≈ 4266.6
  assert.ok(r.text.includes("EGP"), "currency in text");
  assert.ok(r.text.includes(gramEgp.toLocaleString("en-US", { maximumFractionDigits: 2 })), "24K gram price in text");
  assert.ok(r.text.includes("21K"), "21K line present");
  assert.ok(r.text.includes("▲ +0.84%"), "change shown");
  assert.equal(r.url, "https://radarprice.org/en/eg/gold/");
});

ok("formatPriceReply: gold without a country shows USD ounce + gram", () => {
  const r = formatPriceReply({ lang: "ar", meta: GOLD, item: { price: 2654.3, unit: "oz", changePct: null, stale: true }, rates: RATES, cc: null });
  assert.ok(r.text.includes("$"), "USD shown");
  assert.ok(!r.text.includes("%"), "no fabricated change when changePct is null");
  assert.ok(r.text.includes("⏳"), "stale note shown");
});

ok("formatPriceReply: crypto converts, index stays in points, missing price is null", () => {
  const b = formatPriceReply({ lang: "en", meta: BTC, item: { price: 97432.1, unit: "usd", changePct: 2.31, stale: false }, rates: RATES, cc: "EG" });
  assert.ok(b.text.includes("$97,432.1"), "USD price");
  assert.ok(b.text.includes("EGP"), "converted line present");
  assert.equal(b.url, "https://radarprice.org/en/p/bitcoin/");
  const i = formatPriceReply({ lang: "en", meta: SPX, item: { price: 6012.4, unit: "points", changePct: -0.5, stale: false }, rates: RATES, cc: "EG" });
  assert.ok(i.text.includes("points") && !i.text.includes("EGP"), "index not currency-converted");
  assert.equal(formatPriceReply({ lang: "en", meta: GOLD, item: { price: null, unit: "oz" }, rates: RATES, cc: "EG" }), null);
  assert.equal(formatPriceReply({ lang: "en", meta: GOLD, item: null, rates: RATES, cc: "EG" }), null);
});

ok("buildBriefTexts renders AR + EN and refuses missing prices", () => {
  const overview = { items: { GOLD: { price: 2654.3, changePct: 0.84 }, SILVER: { price: 31.25, changePct: -0.4 }, BTC: { price: 97432.1, changePct: 2.31 } } };
  const b = buildBriefTexts({ overview, rates: RATES, now: new Date("2026-12-04T05:00:00Z") });
  assert.ok(b && b.ar.includes("عيار 24") && b.ar.includes("مصر"), "AR bulletin has karat rows");
  assert.ok(b.en.includes("24K") && b.en.includes("Egypt"), "EN bulletin has karat rows");
  assert.ok(b.ar.includes("BTC"), "top mover line present");
  assert.ok(b.ar.includes("/ar/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief"), "AR brief link carries the UTM triple");
  assert.ok(b.en.includes("/en/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief"), "EN brief link carries the UTM triple");
  const noSilver = buildBriefTexts({ overview: { items: { GOLD: { price: 2654.3 }, SILVER: { price: null } } }, rates: RATES });
  assert.equal(noSilver, null);
});

ok("riyadhDayHour resolves the Riyadh calendar day and hour", () => {
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T06:30:00Z")), { day: "2026-12-07", hour: 9 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T04:59:00Z")), { day: "2026-12-07", hour: 7 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T09:00:00Z")), { day: "2026-12-07", hour: 12 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T21:30:00Z")), { day: "2026-12-08", hour: 0 });
});

// Weekly report fixtures: 7-day closes ending Friday 2026-12-11, anchored
// on Friday 2026-12-04. GOLD also carries a 10-day-old extreme close
// (2026-12-01) that must not become the anchor or enter the week range,
// and THIN has only recent closes, so it is excluded from the movers.
const WEEK_CATALOG = [
  ...CATALOG,
  { sym: "ETH", slug: "ethereum", kind: "crypto", code: "ETH", name: "Ethereum", units: [{ key: "coin", f: 1 }], tail: true },
  { sym: "THIN", slug: "thin", kind: "crypto", code: "THIN", name: "Thin Coin", units: [{ key: "coin", f: 1 }], tail: true },
];
const WEEK_BY_SYM = Object.fromEntries(WEEK_CATALOG.map((c) => [c.sym, c]));
const wk = (from, to, mid) => [
  { date: "2026-12-04", value: from },
  ...(mid ? [{ date: "2026-12-08", value: mid }] : []),
  { date: "2026-12-11", value: to },
];
const WEEK_HISTORY = {
  GOLD: [{ date: "2026-12-01", value: 9999 }, ...wk(2600, 2730, 2580)],
  SILVER: wk(30, 31.8),
  COPPER: wk(9000, 8820),
  WTI: wk(70, 66.5),
  NATGAS: wk(3, 3.6),
  BTC: wk(90000, 99000),
  ETH: wk(3000, 2700),
  SPX: wk(6000, 6120),
  THIN: [{ date: "2026-12-10", value: 10 }, { date: "2026-12-11", value: 20 }],
};
const weekDeps = (history = WEEK_HISTORY) => ({
  getOverview: async () => ({ updated: "2026-12-11T06:00:00Z", items: { GOLD: { price: 2730 }, SILVER: { price: 31.8 } } }),
  dailyHistory: async (sym) => history[sym] || [],
  catalog: WEEK_CATALOG, bySym: WEEK_BY_SYM,
});
const WEEKLY_FX = await buildWeeklyBrief(weekDeps());

ok("buildWeeklyBrief: 7-day movers top 3/3, gold week range + change", () => {
  assert.equal(WEEKLY_FX.moverCount, 8, "THIN excluded (no 6+ day anchor), 8 computable");
  assert.deepEqual(WEEKLY_FX.gainers.map((m) => m.sym), ["NATGAS", "BTC", "SILVER"]);
  assert.deepEqual(WEEKLY_FX.gainers.map((m) => m.changePct), [20, 10, 6]);
  assert.deepEqual(WEEKLY_FX.losers.map((m) => m.sym), ["ETH", "WTI", "COPPER"]);
  assert.deepEqual(WEEKLY_FX.losers.map((m) => m.changePct), [-10, -5, -2]);
  assert.equal(WEEKLY_FX.goldWeek.low, 2580, "range low is the in-window close, not the 10-day-old extreme");
  assert.equal(WEEKLY_FX.goldWeek.high, 2730);
  assert.equal(WEEKLY_FX.goldWeek.changePct, 5);
  assert.equal(WEEKLY_FX.goldWeek.fromDate, "2026-12-04");
  assert.equal(WEEKLY_FX.goldWeek.toDate, "2026-12-11");
  assert.equal(WEEKLY_FX.goldWeek.positionPct, 100);
  const silver = WEEKLY_FX.levels.find((l) => l.sym === "SILVER");
  assert.equal(silver.changePct, 6);
});

ok("buildWeeklyTexts renders AR+EN single message with karats, movers, UTM", () => {
  const overview = { items: { GOLD: { price: 2730 }, SILVER: { price: 31.8 } } };
  const w = buildWeeklyTexts({ overview, rates: RATES, weekly: WEEKLY_FX, now: new Date("2026-12-11T06:30:00Z") });
  assert.ok(w, "weekly texts expected");
  assert.ok(w.ar.includes("حصاد الأسبوع") && w.ar.includes("الأسبوع المنتهي"), "AR heading + week-ending date");
  assert.ok(w.en.includes("Week in review") && w.en.includes("Week ending"), "EN heading + week-ending date");
  assert.ok(w.ar.includes("عيارات نهاية الأسبوع") && w.en.includes("End-of-week karats"), "end-of-week karat label");
  for (const flag of ["🇪🇬", "🇸🇦", "🇦🇪"]) assert.ok(w.ar.includes(flag) && w.en.includes(flag), "EG/SA/AE karat rows present");
  assert.ok(w.ar.includes("عيار 24") && w.ar.includes("عيار 21") && w.ar.includes("عيار 18"), "AR 24/21/18 karats");
  assert.ok(w.en.includes("24K") && w.en.includes("21K") && w.en.includes("18K"), "EN 24/21/18 karats");
  assert.ok(w.ar.includes("نطاق الأسبوع") && w.ar.includes("2,580") && w.ar.includes("2,730"), "gold week range in AR");
  assert.ok(w.en.includes("Week range") && w.en.includes("2026-12-04") && w.en.includes("2026-12-11"), "gold week range + as-of dates in EN");
  assert.ok(w.ar.includes("أكبر صعود") && w.ar.includes("Natural gas") && w.ar.includes("▲ +20%"), "top gainer in AR");
  assert.ok(w.en.includes("Top losers") && w.en.includes("Ethereum") && w.en.includes("▼ -10%"), "top loser in EN");
  assert.ok(w.ar.includes("/ar/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=weekly-report"), "AR link carries weekly UTM");
  assert.ok(w.en.includes("/en/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=weekly-report"), "EN link carries weekly UTM");
  assert.ok(!w.combined.includes("daily-brief"), "no daily campaign tag anywhere");
  const iAr = w.combined.indexOf("حصاد الأسبوع"), iDiv = w.combined.indexOf("➖ ➖ ➖"), iEn = w.combined.indexOf("Week in review");
  assert.ok(iAr > -1 && iDiv > iAr && iEn > iDiv, "combined is AR, divider, EN in one message");
  const kb = JSON.stringify(buildWeeklyKeyboard());
  assert.ok(kb.includes("utm_campaign=weekly-report") && !kb.includes("daily-brief"), "buttons carry weekly UTM only");
  assert.ok(kb.includes("t.me/RadarPriceGoldBot?start=menu"), "bot menu button kept");
});

ok("buildWeeklyTexts refuses missing gold/silver and thin weeks", () => {
  const overview = { items: { GOLD: { price: 2730 }, SILVER: { price: 31.8 } } };
  assert.equal(buildWeeklyTexts({ overview: { items: { GOLD: { price: null }, SILVER: { price: 31.5 } } }, rates: RATES, weekly: WEEKLY_FX }), null, "missing gold price refuses");
  assert.equal(buildWeeklyTexts({ overview: { items: { GOLD: { price: 2730 }, SILVER: { price: null } } }, rates: RATES, weekly: WEEKLY_FX }), null, "missing silver price refuses");
  assert.equal(buildWeeklyTexts({ overview, rates: RATES, weekly: { ...WEEKLY_FX, moverCount: 4 } }), null, "fewer than 5 computable movers refuses");
  assert.equal(buildWeeklyTexts({ overview, rates: RATES, weekly: { ...WEEKLY_FX, goldWeek: null } }), null, "missing gold week range refuses");
  assert.equal(buildWeeklyTexts({ overview, rates: RATES, weekly: null }), null, "missing weekly facts refuse");
});

ok("isWeeklyWindow: Friday Riyadh 08:00-12:00 only", () => {
  assert.equal(isWeeklyWindow(new Date("2026-12-11T06:30:00Z")), true, "Friday 09:30 Riyadh");
  assert.equal(isWeeklyWindow(new Date("2026-12-11T05:00:00Z")), true, "Friday 08:00 Riyadh");
  assert.equal(isWeeklyWindow(new Date("2026-12-11T09:00:00Z")), false, "Friday 12:00 Riyadh is outside");
  assert.equal(isWeeklyWindow(new Date("2026-12-11T04:59:00Z")), false, "Friday 07:59 Riyadh is outside");
  assert.equal(isWeeklyWindow(new Date("2026-12-10T06:30:00Z")), false, "Thursday 09:30 Riyadh");
  assert.equal(isWeeklyWindow(new Date("2026-12-12T06:30:00Z")), false, "Saturday 09:30 Riyadh");
});

ok("buildBriefCaption composes AR + divider + EN (the fallback composition)", () => {
  const cap = buildBriefCaption({ ar: "AR-TEXT", en: "EN-TEXT" }, 0);
  assert.equal(cap, "AR-TEXT\n\n➖ ➖ ➖\n\nEN-TEXT");
});

ok("buildVideoCaption defaults: disclosure + hashtags at the end, footer intact", () => {
  const cap = buildVideoCaption("BRIEF-TEXT");
  assert.ok(cap.startsWith("BRIEF-TEXT\n\n"));
  assert.ok(cap.includes(DEFAULT_AI_DISCLOSURE));
  assert.ok(cap.endsWith(DEFAULT_VIDEO_HASHTAGS), "hashtags are the last line");
  // a long brief is trimmed, never the footer
  const long = buildVideoCaption("x".repeat(5000));
  assert.ok(long.length <= VIDEO_CAPTION_LIMIT);
  assert.ok(long.endsWith(DEFAULT_VIDEO_HASHTAGS));
  assert.ok(long.includes(DEFAULT_AI_DISCLOSURE));
});

ok("buildVideoCaption extras override defaults and can omit them", () => {
  const cap = buildVideoCaption("BRIEF", { captionExtra: "Extra line", hashtags: ["#Gold", "#Egypt"], aiDisclosure: "Custom disclosure" });
  assert.ok(cap.includes("Extra line"));
  assert.ok(cap.includes("Custom disclosure"));
  assert.ok(cap.endsWith("#Gold #Egypt"));
  assert.ok(!cap.includes(DEFAULT_AI_DISCLOSURE));
  const bare = buildVideoCaption("BRIEF", { hashtags: "", aiDisclosure: false });
  assert.equal(bare, "BRIEF");
  const noBrief = buildVideoCaption("", {});
  assert.ok(noBrief.endsWith(DEFAULT_VIDEO_HASHTAGS));
});

ok("caption trim never cuts a UTM link: photo + video captions keep both links whole", () => {
  // Realistic brief: AR+EN combined exceeds the 1024 photo cap once the
  // asset-count footer is added, and the EN UTM link sits at the very end —
  // a plain slice() used to publish "…/en/eg/gol" with no UTM at all.
  const overview = { items: { GOLD: { price: 2654.3, changePct: 0.84 }, SILVER: { price: 31.25, changePct: -0.4 }, BTC: { price: 97432.1, changePct: 2.31 } } };
  const b = buildBriefTexts({ overview, rates: RATES, now: new Date("2026-12-04T05:00:00Z") });
  const arUrl = "https://radarprice.org/ar/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief";
  const enUrl = "https://radarprice.org/en/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief";
  const photo = buildBriefCaption(b, 150);
  assert.ok(photo.length <= 1024, "photo caption within Telegram's cap");
  assert.ok(photo.includes(arUrl) && photo.includes(enUrl), "both UTM links survive the photo trim whole");
  assert.ok(!/radarprice\.org\/\S*$/.test(photo.split("\n\n📊")[0].trimEnd().replace(arUrl, "").replace(enUrl, "")), "no partial URL left behind");
  assert.ok(photo.endsWith("more assets on the site"), "asset-count footer intact");
  const video = buildVideoCaption(`${b.ar}\n\n➖ ➖ ➖\n\n${b.en}`);
  assert.ok(video.length <= VIDEO_CAPTION_LIMIT, "video caption within budget");
  assert.ok(video.includes(arUrl) && video.includes(enUrl), "both UTM links survive the video trim whole");
  assert.ok(video.endsWith(DEFAULT_VIDEO_HASHTAGS) && video.includes(DEFAULT_AI_DISCLOSURE), "disclosure + hashtags intact");
  // Weekly body through the same video path keeps its weekly-report tags.
  const weeklyBody = `حصاد الأسبوع\n\nhttps://radarprice.org/ar/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=weekly-report\n\n${"x".repeat(2000)}\n\nhttps://radarprice.org/en/eg/gold/?utm_source=telegram&utm_medium=social&utm_campaign=weekly-report`;
  const wv = buildVideoCaption(weeklyBody);
  assert.equal((wv.match(/utm_campaign=weekly-report/g) || []).length, 2, "both weekly UTM links survive");
  assert.ok(!wv.includes("daily-brief"), "no daily tag introduced");
});

ok("menu: category keyboard lists all 8 kinds + the costs site link", () => {
  const kb = buildCategoryKeyboard("en", "EG");
  const flat = kb.inline_keyboard.flat();
  assert.deepEqual(flat.filter((b) => b.callback_data).map((b) => b.callback_data), MENU_KINDS.map((k) => `c:${k}:0`));
  assert.equal(MENU_KINDS.length, 8);
  const costs = flat.find((b) => b.url);
  assert.ok(costs && costs.url === "https://radarprice.org/en/eg/costs/", "costs row links to the site costs page");
});

ok("menu: asset pages paginate at 12 with next/prev navigation", () => {
  const p0 = buildAssetKeyboard("en", MENU_CATALOG, "crypto", 0).inline_keyboard.flat();
  const a0 = p0.filter((b) => b.callback_data && b.callback_data.startsWith("a:"));
  assert.equal(a0.length, MENU_PAGE_SIZE);
  assert.ok(p0.some((b) => b.callback_data === "c:crypto:1"), "next-page button on page 1");
  assert.ok(!p0.some((b) => b.callback_data === "c:crypto:-1" || b.text === "◀"), "no prev button on page 1");
  const p1 = buildAssetKeyboard("en", MENU_CATALOG, "crypto", 1).inline_keyboard.flat();
  const a1 = p1.filter((b) => b.callback_data && b.callback_data.startsWith("a:"));
  assert.equal(a1.length, 4, "16 crypto entries - 12 on page 1 = 4 on page 2");
  assert.ok(p1.some((b) => b.callback_data === "c:crypto:0"), "prev-page button on page 2");
  assert.ok(p1.some((b) => b.callback_data === "m"), "back-to-categories button present");
});

ok("menu: every callback_data fits the 64-byte limit and parses back", () => {
  const kbs = [buildCategoryKeyboard("ar", "SA"), buildCategoryKeyboard("en", null)];
  for (const k of MENU_KINDS) for (let p = 0; p < 4; p++) kbs.push(buildAssetKeyboard("ar", MENU_CATALOG, k, p));
  for (const kb of kbs) for (const b of kb.inline_keyboard.flat()) {
    if (!b.callback_data) continue;
    assert.ok(Buffer.byteLength(b.callback_data, "utf8") <= 64, `callback too long: ${b.callback_data}`);
    assert.ok(parseMenuCallback(b.callback_data), `callback parses: ${b.callback_data}`);
  }
  assert.deepEqual(parseMenuCallback("m"), { type: "cats" });
  assert.deepEqual(parseMenuCallback("c:energy:2"), { type: "cat", kind: "energy", page: 2 });
  assert.deepEqual(parseMenuCallback("a:natural-gas"), { type: "asset", slug: "natural-gas" });
  assert.equal(parseMenuCallback("c:bogus:0"), null);
  assert.equal(parseMenuCallback(""), null);
  assert.equal(parseCommand("/menu").cmd, "menu");
  assert.equal(parseCommand("/start menu").query, "menu");
});


ok("parseCommand routes the alert commands with their raw tail", () => {
  assert.deepEqual(parseCommand("/alert gold above 3000"), { cmd: "alert", query: "gold above 3000", cc: null });
  assert.deepEqual(parseCommand("/alerts"), { cmd: "alerts", query: "", cc: null });
  assert.deepEqual(parseCommand("/unalert 3"), { cmd: "unalert", query: "3", cc: null });
  assert.equal(parseCommand("/alert gold above 3000").cmd, "alert");
});

ok("parseAlertCommand extracts asset, direction, amount and country", () => {
  assert.deepEqual(parseAlertCommand("gold above 3000"), { query: "gold", dir: "above", amount: 3000, cc: null });
  assert.deepEqual(parseAlertCommand("gold eg above 4,300"), { query: "gold", dir: "above", amount: 4300, cc: "EG" });
  assert.deepEqual(parseAlertCommand("silver below $31.50"), { query: "silver", dir: "below", amount: 31.5, cc: null });
  assert.deepEqual(parseAlertCommand("natural gas above 3.25"), { query: "natural gas", dir: "above", amount: 3.25, cc: null });
  // the amount is the LAST numeric token, so "sp 500" keeps its number
  assert.deepEqual(parseAlertCommand("sp 500 above 6000"), { query: "sp 500", dir: "above", amount: 6000, cc: null });
  // Arabic direction words + Arabic-Indic digits
  assert.deepEqual(parseAlertCommand("gold فوق ٣٠٠٠"), { query: "gold", dir: "above", amount: 3000, cc: null });
  assert.deepEqual(parseAlertCommand("gold تحت 2500"), { query: "gold", dir: "below", amount: 2500, cc: null });
  // missing pieces come back null (the caller answers with the usage text)
  assert.equal(parseAlertCommand("gold 3000").dir, null);
  assert.equal(parseAlertCommand("gold above").amount, null);
  assert.equal(parseAlertCommand("gold above 0").amount, null);
  assert.equal(parseAlertCommand("").amount, null);
});

ok("resolveAlertTarget stores canonical targets with user-facing labels", () => {
  // no country: precious = USD per ounce, the canonical overview price
  assert.deepEqual(resolveAlertTarget({ meta: GOLD, amount: 3000, cc: null, rates: RATES }), { target: 3000, label: "$3,000 / ounce" });
  // with a country: the amount is local per gram (the bot's own display) and
  // converts back to the canonical USD/ounce at the RATES rate
  const eg = resolveAlertTarget({ meta: GOLD, amount: 4266.6, cc: "EG", rates: RATES });
  assert.ok(Math.abs(eg.target - (4266.6 / 50) * 31.1035) < 1e-9, `EGP/gram converts to USD/oz, got ${eg.target}`);
  assert.equal(eg.label, "4,266.6 EGP/gram");
  // a currency missing from RATES falls back to the canonical reading
  assert.deepEqual(resolveAlertTarget({ meta: GOLD, amount: 3000, cc: "EG", rates: {} }), { target: 3000, label: "$3,000 / ounce" });
  // non-precious: plain canonical USD; indices stay in points
  assert.deepEqual(resolveAlertTarget({ meta: BTC, amount: 100000, cc: "EG", rates: RATES }), { target: 100000, label: "$100,000" });
  assert.deepEqual(resolveAlertTarget({ meta: SPX, amount: 6000, cc: null, rates: RATES }), { target: 6000, label: "6,000 points" });
  assert.equal(resolveAlertTarget({ meta: GOLD, amount: 0, cc: null, rates: RATES }), null);
  assert.equal(resolveAlertTarget({ meta: null, amount: 5, cc: null, rates: RATES }), null);
});

ok("alertCrossed: fires at the cross, never on a missing price, never early", () => {
  assert.equal(alertCrossed("above", 3000, 2999.99), false);
  assert.equal(alertCrossed("above", 3000, 3000), true);
  assert.equal(alertCrossed("above", 3000, 3000.01), true);
  assert.equal(alertCrossed("below", 30, 30.01), false);
  assert.equal(alertCrossed("below", 30, 30), true);
  assert.equal(alertCrossed("below", 30, 29.99), true);
  assert.equal(alertCrossed("above", 3000, null), false);
  assert.equal(alertCrossed("above", 3000, undefined), false);
  assert.equal(alertCrossed("above", 3000, NaN), false);
  assert.equal(alertCrossed("sideways", 3000, 3000), false);
  assert.equal(TG_ALERT_LIMIT, 10);
});

// sendChannelVideo is async: with no TELEGRAM_BOT_TOKEN in the test env it
// must resolve to the dark reason without touching the network.
{
  const r = await sendChannelVideo(Buffer.from("x"), "brief.mp4", "caption");
  assert.equal(r.ok, false);
  assert.match(r.reason, /TELEGRAM_BOT_TOKEN/);
  n++; console.log("PASS", "sendChannelVideo dark without token");
}

// Brief reliability — Riyadh window gate, Postgres (kv) dedupe and the ONE
// combined fallback message. telegram.js is re-imported under cache-busting
// queries after a module hook swaps its "node-fetch" import for a recording
// stub, so a mounted bot runs with a test token/channel and zero network.
// The stub fails the brief-card fetch on purpose, forcing the text fallback.
{
  const fsx = await import("node:fs");
  const { register } = await import("node:module");
  const stateFile = new URL("./telegram-state.json", import.meta.url);
  const stubSrc = [
    "export const calls = [];",
    "export default async function fetch(url, opts = {}) {",
    "  const u = String(url);",
    "  if (u.includes('/api/card/brief/today.png')) return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };",
    "  calls.push({ url: u, payload: JSON.parse(opts.body || '{}') });",
    "  return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }), arrayBuffer: async () => new ArrayBuffer(0) };",
    "}",
  ].join("\n");
  const stubUrl = "data:text/javascript," + encodeURIComponent(stubSrc);
  const stub = await import(stubUrl);
  const hookSrc = "export async function resolve(specifier, context, next) {\n" +
    "  if (specifier === \"node-fetch\") return { url: " + JSON.stringify(stubUrl) + ", shortCircuit: true };\n" +
    "  return next(specifier, context);\n" +
    "}\n";
  register("data:text/javascript," + encodeURIComponent(hookSrc));

  process.env.TELEGRAM_BOT_TOKEN = "123456:test-token";
  process.env.TELEGRAM_CHANNEL_ID = "@testchan";
  const briefPosts = () => stub.calls.filter((c) => c.url.includes("/sendMessage") || c.url.includes("/sendPhoto"));
  const kvStore = new Map();
  const kv = { kvGet: async (k) => (kvStore.has(k) ? kvStore.get(k) : null), kvSet: async (k, v) => { kvStore.set(k, v); } };
  const overviewFx = { items: { GOLD: { price: 2654.3, changePct: 0.84 }, SILVER: { price: 31.25, changePct: -0.4 } } };
  const depsFor = (nowIso) => ({
    app: { post: () => {} }, limited: () => false, clientIp: () => "127.0.0.1",
    getOverview: async () => overviewFx, getRates: () => ({ rates: RATES }), CATALOG,
    ...kv, now: () => new Date(nowIso),
  });
  const IN_WINDOW = "2026-12-07T06:30:00Z"; // 09:30 Asia/Riyadh
  const OUT_WINDOW = "2026-12-07T00:30:00Z"; // 03:30 Asia/Riyadh

  // First post of the day (kv empty, no state file): the photo path fails,
  // so exactly ONE combined bilingual sendMessage goes out — (c).
  fsx.rmSync(stateFile, { force: true });
  const tgA = (await import("./telegram.js?brief-a")).mountTelegram(depsFor(IN_WINDOW));
  await tgA.checkBrief();
  const sent1 = briefPosts();
  assert.equal(sent1.length, 1, "exactly one brief post");
  assert.ok(sent1[0].url.includes("/sendMessage"), "the fallback is a single sendMessage");
  assert.equal(sent1[0].payload.chat_id, "@testchan");
  const txt = sent1[0].payload.text;
  const iAr = txt.indexOf("أسعار الذهب"), iDiv = txt.indexOf("➖ ➖ ➖"), iEn = txt.indexOf("Gold prices");
  assert.ok(iAr > -1 && iDiv > iAr && iEn > iDiv, "AR block, divider, EN block — in that order, one message");
  const kbJson = JSON.stringify(sent1[0].payload.reply_markup || {});
  assert.ok(kbJson.includes("السعر المباشر") && kbJson.includes("Live prices"), "bilingual kbPhoto keyboard attached");
  assert.equal(kvStore.get("telegram:lastBriefDay"), "2026-12-07", "the Riyadh day is written to kv after posting");
  await tgA.checkBrief();
  assert.equal(briefPosts().length, 1, "a second cycle the same day does not repost");
  n++; console.log("PASS", "brief: fallback is ONE combined bilingual message; kv written; no same-day repost");

  // Redeploy simulation — (a): the state file is wiped and a FRESH module
  // instance mounts (empty in-memory + file state). Only the kv day can
  // stop the repost, and it does.
  await new Promise((r) => setTimeout(r, 1200)); // let instance A's debounced state flush land first
  fsx.rmSync(stateFile, { force: true });
  const tgB = (await import("./telegram.js?brief-b")).mountTelegram(depsFor(IN_WINDOW));
  await tgB.checkBrief();
  assert.equal(briefPosts().length, 1, "no repost after a redeploy when kv holds the day");
  n++; console.log("PASS", "brief: redeploy with empty file state does not repost (kv wins over file)");

  // Window gate — (b): outside [08:00, 12:00) Riyadh nothing posts, even
  // with an empty kv and no state file (dedupe cannot explain the silence).
  kvStore.clear();
  fsx.rmSync(stateFile, { force: true });
  const tgC = (await import("./telegram.js?brief-c")).mountTelegram(depsFor(OUT_WINDOW));
  await tgC.checkBrief();
  assert.equal(briefPosts().length, 1, "no post outside the Riyadh morning window");
  fsx.rmSync(stateFile, { force: true });
  n++; console.log("PASS", "brief: outside the Riyadh window nothing posts");
}

// Weekly report end-to-end: a mounted bot with its own recording node-fetch
// stub. Friday in-window posts ONE combined text message (never the daily
// card photo), writes telegram:lastWeeklyDay to kv, and does not repost —
// same instance, fresh instance after a state-file wipe, or off-Friday.
// A thin week (<5 movers) posts nothing and does not consume the day.
{
  const fsx = await import("node:fs");
  const { register } = await import("node:module");
  const stateFile = new URL("./telegram-state.json", import.meta.url);
  const stubSrc = [
    "export const calls = [];",
    "export default async function fetch(url, opts = {}) {",
    "  calls.push({ url: String(url), payload: JSON.parse(opts?.body || '{}') });",
    "  return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }), arrayBuffer: async () => new ArrayBuffer(0) };",
    "}",
  ].join("\n");
  const stubUrl = "data:text/javascript," + encodeURIComponent(stubSrc);
  const stub = await import(stubUrl);
  const hookSrc = "export async function resolve(specifier, context, next) {\n" +
    "  if (specifier === \"node-fetch\") return { url: " + JSON.stringify(stubUrl) + ", shortCircuit: true };\n" +
    "  return next(specifier, context);\n" +
    "}\n";
  register("data:text/javascript," + encodeURIComponent(hookSrc));

  const weeklyPosts = () => stub.calls.filter((c) => c.url.includes("/sendMessage") && c.payload.chat_id === "@testchan");
  const kvStore = new Map();
  const kv = { kvGet: async (k) => (kvStore.has(k) ? kvStore.get(k) : null), kvSet: async (k, v) => { kvStore.set(k, v); } };
  let weeklyFx = WEEKLY_FX;
  const depsFor = (nowIso) => ({
    app: { post: () => {} }, limited: () => false, clientIp: () => "127.0.0.1",
    getOverview: async () => ({ items: { GOLD: { price: 2730 }, SILVER: { price: 31.8 } } }),
    getRates: () => ({ rates: RATES }), CATALOG,
    getWeeklyBrief: async () => weeklyFx,
    ...kv, now: () => new Date(nowIso),
  });
  const FRI_IN = "2026-12-11T06:30:00Z"; // Friday 09:30 Asia/Riyadh
  const THU_IN = "2026-12-10T06:30:00Z"; // Thursday 09:30 Asia/Riyadh

  fsx.rmSync(stateFile, { force: true });
  const tgW = (await import("./telegram.js?weekly-a")).mountTelegram(depsFor(FRI_IN));
  await tgW.checkWeekly();
  assert.equal(weeklyPosts().length, 1, "exactly one weekly post");
  const txt = weeklyPosts()[0].payload.text;
  const iAr = txt.indexOf("حصاد الأسبوع"), iDiv = txt.indexOf("➖ ➖ ➖"), iEn = txt.indexOf("Week in review");
  assert.ok(iAr > -1 && iDiv > iAr && iEn > iDiv, "AR block, divider, EN block — one message");
  assert.ok(!stub.calls.some((c) => c.url.includes("/sendPhoto") || c.url.includes("/api/card/")), "no daily card attached to the weekly post");
  const kbJson = JSON.stringify(weeklyPosts()[0].payload.reply_markup || {});
  assert.ok(kbJson.includes("utm_campaign=weekly-report") && !kbJson.includes("daily-brief"), "weekly keyboard UTM");
  assert.equal(kvStore.get("telegram:lastWeeklyDay"), "2026-12-11", "the Riyadh Friday is written to kv after posting");
  await tgW.checkWeekly();
  assert.equal(weeklyPosts().length, 1, "a second cycle the same Friday does not repost");
  n++; console.log("PASS", "weekly: ONE combined text post, no card, kv written, no same-day repost");

  // Redeploy simulation: state file wiped, fresh module instance — only
  // the kv day can stop the repost, and it does.
  await new Promise((r) => setTimeout(r, 1200));
  fsx.rmSync(stateFile, { force: true });
  const tgW2 = (await import("./telegram.js?weekly-b")).mountTelegram(depsFor(FRI_IN));
  await tgW2.checkWeekly();
  assert.equal(weeklyPosts().length, 1, "no repost after a redeploy when kv holds the day");
  n++; console.log("PASS", "weekly: redeploy with empty file state does not repost (kv wins over file)");

  // Off-Friday gate: empty kv, Thursday in-window — nothing posts.
  kvStore.clear();
  fsx.rmSync(stateFile, { force: true });
  const tgW3 = (await import("./telegram.js?weekly-c")).mountTelegram(depsFor(THU_IN));
  await tgW3.checkWeekly();
  assert.equal(weeklyPosts().length, 1, "no weekly post on Thursday");
  n++; console.log("PASS", "weekly: off-Friday nothing posts");

  // Thin week: <5 computable movers on Friday — skipped, day not consumed,
  // so a later cycle with full data still posts.
  weeklyFx = { ...WEEKLY_FX, moverCount: 4 };
  fsx.rmSync(stateFile, { force: true });
  const tgW4 = (await import("./telegram.js?weekly-d")).mountTelegram(depsFor(FRI_IN));
  await tgW4.checkWeekly();
  assert.equal(weeklyPosts().length, 1, "thin week is skipped, never published");
  assert.equal(kvStore.has("telegram:lastWeeklyDay"), false, "a skipped week does not consume the day");
  weeklyFx = WEEKLY_FX;
  await tgW4.checkWeekly();
  assert.equal(weeklyPosts().length, 2, "full data later in the window still posts");
  assert.equal(kvStore.get("telegram:lastWeeklyDay"), "2026-12-11");
  await new Promise((r) => setTimeout(r, 1200));
  fsx.rmSync(stateFile, { force: true });
  n++; console.log("PASS", "weekly: thin week skipped without consuming the day");
}

// Price alerts end-to-end: a mounted bot with its own recording node-fetch
// stub (registered after the brief block's hook, so it wins for this import)
// and an in-memory tgAlerts store. Drives the real webhook handler through
// create -> no-fire -> fire-once -> no-repeat, the EGP/gram conversion, the
// list/delete commands, the per-chat cap and a below-direction alert.
{
  const fsx = await import("node:fs");
  const { register } = await import("node:module");
  const stateFile = new URL("./telegram-state.json", import.meta.url);
  const stubSrc = [
    "export const calls = [];",
    "export default async function fetch(url, opts = {}) {",
    "  calls.push({ url: String(url), payload: JSON.parse(opts?.body || '{}') });",
    "  return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }), arrayBuffer: async () => new ArrayBuffer(0) };",
    "}",
  ].join("\n");
  const stubUrl = "data:text/javascript," + encodeURIComponent(stubSrc);
  const stub = await import(stubUrl);
  const hookSrc = "export async function resolve(specifier, context, next) {\n" +
    "  if (specifier === \"node-fetch\") return { url: " + JSON.stringify(stubUrl) + ", shortCircuit: true };\n" +
    "  return next(specifier, context);\n" +
    "}\n";
  register("data:text/javascript," + encodeURIComponent(hookSrc));

  const rows = [];
  let nextId = 1;
  const store = {
    add: async (a) => { rows.push({ id: nextId++, active: true, ...a }); return true; },
    count: async (chatId) => rows.filter((r) => r.chatId === chatId && r.active).length,
    active: async () => rows.filter((r) => r.active).map((r) => ({ ...r, chat_id: r.chatId })),
    markFired: async (id) => { const r = rows.find((x) => x.id === id); if (r) r.active = false; },
    list: async (chatId) => rows.filter((r) => r.chatId === chatId && r.active),
    remove: async (id, chatId) => { const i = rows.findIndex((r) => r.id === id && r.chatId === chatId && r.active); if (i < 0) return 0; rows.splice(i, 1); return 1; },
  };
  let goldPrice = 2900, silverPrice = 31;
  const handlers = {};
  fsx.rmSync(stateFile, { force: true });
  const tg = (await import("./telegram.js?alerts-a")).mountTelegram({
    app: { post: (p, h) => { handlers[p] = h; } }, limited: () => false, clientIp: () => "127.0.0.1",
    getOverview: async () => ({ items: { GOLD: { price: goldPrice, changePct: 0.5, unit: "oz", stale: false }, SILVER: { price: silverPrice, changePct: -0.2, unit: "oz", stale: false } } }),
    getRates: () => ({ rates: RATES }), CATALOG, tgAlerts: store,
  });
  const tick = () => new Promise((r) => setTimeout(r, 150));
  await tick();
  assert.ok(stub.calls.some((c) => c.url.includes("/setWebhook")), "the mounted bot registered its webhook through this stub");
  const sendsTo = (chatId) => stub.calls.filter((c) => c.url.includes("/sendMessage") && c.payload.chat_id === chatId);
  const say = async (chatId, text) => {
    handlers["/api/telegram/webhook"](
      { headers: { "x-telegram-bot-api-secret-token": telegramSecret(process.env.TELEGRAM_BOT_TOKEN) }, body: { message: { chat: { id: chatId }, from: { language_code: "en" }, text } } },
      { status: () => ({ json: () => {} }), json: () => {} },
    );
    await tick();
  };

  // create: canonical USD/ounce target, confirmation echoes the label
  await say(4242, "/alert gold above 3000");
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].sym, rows[0].dir, rows[0].target], ["GOLD", "above", 3000]);
  assert.equal(sendsTo(4242).length, 1);
  assert.ok(sendsTo(4242)[0].payload.text.includes("Alert set") && sendsTo(4242)[0].payload.text.includes("$3,000 / ounce"), "confirmation sent");

  // no cross -> no fire
  await tg.checkTgAlerts();
  assert.equal(sendsTo(4242).length, 1, "no fire while the price is below the target");
  assert.equal(rows[0].active, true);

  // cross -> fires exactly once, with the full price reply, then deactivates
  goldPrice = 3000;
  await tg.checkTgAlerts();
  assert.equal(sendsTo(4242).length, 2, "fires on the cross");
  const fired = sendsTo(4242)[1].payload.text;
  assert.ok(fired.includes("Price alert") && fired.includes("rose above") && fired.includes("will not repeat"), "fired message shape");
  assert.equal(rows[0].active, false, "one-shot: deactivated after firing");
  await tg.checkTgAlerts();
  assert.equal(sendsTo(4242).length, 2, "no repeat spam on later cycles");

  // create with a country: the amount is EGP per gram, stored canonically
  await say(4242, "/alert gold eg above 4300");
  assert.equal(rows.length, 2);
  assert.ok(Math.abs(rows[1].target - (4300 / 50) * 31.1035) < 1e-9, "EGP/gram amount converted to USD/oz");
  assert.equal(rows[1].label, "4,300 EGP/gram");
  assert.equal(rows[1].cc, "EG");

  // list + delete by number
  await say(4242, "/alerts");
  const listMsg = sendsTo(4242).at(-1).payload.text;
  assert.ok(listMsg.includes("#2") && listMsg.includes("EGP/gram"), "list shows the active alert with its label");
  await say(4242, "/unalert 2");
  assert.ok(sendsTo(4242).at(-1).payload.text.includes("removed"), "delete confirmed");
  assert.equal(await store.count(4242), 0);
  await say(4242, "/unalert 2");
  assert.ok(sendsTo(4242).at(-1).payload.text.includes("couldn't find"), "deleting twice says not found");

  // usage + unknown asset answers
  await say(4242, "/alert gold 3000");
  assert.ok(sendsTo(4242).at(-1).payload.text.includes("Usage:"), "missing direction -> usage");
  await say(4242, "/alert zzzz above 5");
  assert.ok(sendsTo(4242).at(-1).payload.text.includes("couldn't find"), "unknown asset -> unknown reply");

  // per-chat cap: 10 active alerts, the 11th is refused
  for (let i = 0; i < TG_ALERT_LIMIT; i++) await store.add({ chatId: 777, sym: "BTC", dir: "above", target: 1, label: "$1", lang: "en", cc: null });
  await say(777, "/alert silver above 40");
  assert.ok(sendsTo(777).at(-1).payload.text.includes("10 active alerts"), "cap reply at the limit");
  assert.equal(await store.count(777), TG_ALERT_LIMIT, "nothing stored past the cap");

  // below direction: quiet above the target, fires once at/below it
  await say(555, "/alert silver below 30");
  await tg.checkTgAlerts();
  assert.equal(sendsTo(555).length, 1, "below alert quiet while price is above target (only the confirmation)");
  silverPrice = 30;
  await tg.checkTgAlerts();
  assert.equal(sendsTo(555).length, 2, "below alert fires at the target");
  assert.ok(sendsTo(555)[1].payload.text.includes("fell below"), "below wording in the fired message");
  await tg.checkTgAlerts();
  assert.equal(sendsTo(555).length, 2, "below alert does not repeat");

  await new Promise((r) => setTimeout(r, 1200)); // let the debounced state flush land, then remove it
  fsx.rmSync(stateFile, { force: true });
  n++; console.log("PASS", "alerts end-to-end: create/convert/fire-once/list/delete/cap/below");
}

console.log(`\n${n} test groups passed`);
