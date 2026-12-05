// test-telegram.mjs — fixture tests for telegram.js's pure helpers.
// Run from the repo root AFTER applying the patch:  node test-telegram.mjs
// No network, no token: only parser / formatter / brief-builder behaviour.
import assert from "node:assert";
import { telegramSecret, mapSiteLang, parseCommand, findAsset, formatPriceReply, buildBriefTexts, buildBriefCaption, riyadhDayHour, sendChannelVideo, buildCategoryKeyboard, buildAssetKeyboard, parseMenuCallback, MENU_KINDS, MENU_PAGE_SIZE } from "./telegram.js";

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

ok("riyadhDayHour resolves the Riyadh calendar day and hour", () => {
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T06:30:00Z")), { day: "2026-12-07", hour: 9 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T04:59:00Z")), { day: "2026-12-07", hour: 7 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T09:00:00Z")), { day: "2026-12-07", hour: 12 });
  assert.deepEqual(riyadhDayHour(new Date("2026-12-07T21:30:00Z")), { day: "2026-12-08", hour: 0 });
});

ok("buildBriefCaption composes AR + divider + EN (the fallback composition)", () => {
  const cap = buildBriefCaption({ ar: "AR-TEXT", en: "EN-TEXT" }, 0);
  assert.equal(cap, "AR-TEXT\n\n➖ ➖ ➖\n\nEN-TEXT");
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

console.log(`\n${n} test groups passed`);
