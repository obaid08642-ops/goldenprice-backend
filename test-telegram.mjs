// test-telegram.mjs — fixture tests for telegram.js's pure helpers.
// Run from the repo root AFTER applying the patch:  node test-telegram.mjs
// No network, no token: only parser / formatter / brief-builder behaviour.
import assert from "node:assert";
import { telegramSecret, mapSiteLang, parseCommand, findAsset, formatPriceReply, buildBriefTexts, sendChannelVideo, buildCategoryKeyboard, buildAssetKeyboard, parseMenuCallback, MENU_KINDS, MENU_PAGE_SIZE } from "./telegram.js";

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
  const noSilver = buildBriefTexts({ overview: { items: { GOLD: { price: 2654.3 }, SILVER: { price: null } } }, rates: RATES });
  assert.equal(noSilver, null);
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


// sendChannelVideo is async: with no TELEGRAM_BOT_TOKEN in the test env it
// must resolve to the dark reason without touching the network.
{
  const r = await sendChannelVideo(Buffer.from("x"), "brief.mp4", "caption");
  assert.equal(r.ok, false);
  assert.match(r.reason, /TELEGRAM_BOT_TOKEN/);
  n++; console.log("PASS", "sendChannelVideo dark without token");
}

console.log(`\n${n} test groups passed`);
