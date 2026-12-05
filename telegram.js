// telegram.js — Radar Price Telegram bot (@RadarPriceGoldBot) + channel brief.
//
// Ships dark: with TELEGRAM_BOT_TOKEN unset every export no-ops and the webhook
// route answers 404, so the site is unaffected until the owner sets the token
// (Render env). When the token IS set, mountTelegram self-registers the webhook
// on boot — the owner never has to call setWebhook by hand, and the token never
// leaves the server environment.
//
// Prices come from the SAME data the site serves: deps.getOverview is
// server.js's getOverviewBody (cache prices + stored history), deps.getRates is
// the server's USD-based RATES table. Nothing is fabricated: an asset whose
// overview price is null gets the "unavailable" reply, and the daily channel
// brief is skipped entirely when gold or silver has no price.
//
// Env:
//   TELEGRAM_BOT_TOKEN   the BotFather token (secret; server env only)
//   TELEGRAM_CHANNEL_ID  channel to post the daily brief to, e.g. "@RadarPrice"
//                        (optional; unset = no channel posts)
//   API_PUBLIC_URL       this backend's public URL (webhook target base)
//   SITE_URL             the public site (link base), default radarprice.org

import fetch from "node-fetch";
import fs from "fs";
import path from "path";
import crypto from "node:crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const CHANNEL = process.env.TELEGRAM_CHANNEL_ID || "";
const SITE = (process.env.SITE_URL || "https://radarprice.org").replace(/\/$/, "");
const API_BASE = (process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com").replace(/\/$/, "");
const OZ_G = 31.1035; // grams per troy ounce (same constant as catalog.js)
const STATE_FILE = path.join(__dirname, "telegram-state.json");

// ---------- webhook secret ----------
// Telegram's secret_token is max 256 chars of [A-Za-z0-9_-]; a sha256 hex
// prefix of the token is deterministic, so every boot registers the same
// secret and the route can verify the x-telegram-bot-api-secret-token header.
export function telegramSecret(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex").slice(0, 32);
}
const SECRET = TOKEN ? telegramSecret(TOKEN) : "";
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- countries (bot subset: cc -> currency + names) ----------
// Conversion uses the server's USD-based RATES; a country whose currency is
// missing from RATES simply falls back to USD display — never an invented rate.
export const TG_COUNTRIES = {
  EG: ["EGP", "Egypt", "مصر"], SA: ["SAR", "Saudi Arabia", "السعودية"], AE: ["AED", "UAE", "الإمارات"],
  KW: ["KWD", "Kuwait", "الكويت"], QA: ["QAR", "Qatar", "قطر"], BH: ["BHD", "Bahrain", "البحرين"],
  OM: ["OMR", "Oman", "عُمان"], JO: ["JOD", "Jordan", "الأردن"], LB: ["LBP", "Lebanon", "لبنان"],
  PS: ["ILS", "Palestine", "فلسطين"], IQ: ["IQD", "Iraq", "العراق"], YE: ["YER", "Yemen", "اليمن"],
  SD: ["SDG", "Sudan", "السودان"], LY: ["LYD", "Libya", "ليبيا"], TN: ["TND", "Tunisia", "تونس"],
  DZ: ["DZD", "Algeria", "الجزائر"], MA: ["MAD", "Morocco", "المغرب"], US: ["USD", "United States", "أمريكا"],
  GB: ["GBP", "United Kingdom", "بريطانيا"], DE: ["EUR", "Germany", "ألمانيا"], FR: ["EUR", "France", "فرنسا"],
  ES: ["EUR", "Spain", "إسبانيا"], IT: ["EUR", "Italy", "إيطاليا"], NL: ["EUR", "Netherlands", "هولندا"],
  CH: ["CHF", "Switzerland", "سويسرا"], TR: ["TRY", "Türkiye", "تركيا"], IN: ["INR", "India", "الهند"],
  PK: ["PKR", "Pakistan", "باكستان"], BD: ["BDT", "Bangladesh", "بنغلاديش"], LK: ["LKR", "Sri Lanka", "سريلانكا"],
  ID: ["IDR", "Indonesia", "إندونيسيا"], MY: ["MYR", "Malaysia", "ماليزيا"], SG: ["SGD", "Singapore", "سنغافورة"],
  CN: ["CNY", "China", "الصين"], JP: ["JPY", "Japan", "اليابان"], KR: ["KRW", "South Korea", "كوريا الجنوبية"],
  AU: ["AUD", "Australia", "أستراليا"], CA: ["CAD", "Canada", "كندا"], BR: ["BRL", "Brazil", "البرازيل"],
  MX: ["MXN", "Mexico", "المكسيك"], ZA: ["ZAR", "South Africa", "جنوب أفريقيا"], NG: ["NGN", "Nigeria", "نيجيريا"],
  KE: ["KES", "Kenya", "كينيا"], RU: ["RUB", "Russia", "روسيا"], UA: ["UAH", "Ukraine", "أوكرانيا"],
  PL: ["PLN", "Poland", "بولندا"],
};
const COUNTRY_ALIASES = {
  egypt: "EG", saudi: "SA", "saudi arabia": "SA", uae: "AE", emirates: "AE", kuwait: "KW", qatar: "QA",
  bahrain: "BH", oman: "OM", jordan: "JO", turkey: "TR", "türkiye": "TR", india: "IN", pakistan: "PK",
  indonesia: "ID", "مصر": "EG", "السعودية": "SA", "الإمارات": "AE", "الامارات": "AE", "الكويت": "KW",
  "قطر": "QA", "البحرين": "BH", "عمان": "OM", "الأردن": "JO", "الاردن": "JO", "تركيا": "TR",
  "الهند": "IN", "باكستان": "PK",
};
export function resolveCountry(token) {
  if (!token) return null;
  const t = String(token).trim();
  const up = t.toUpperCase();
  if (/^[A-Z]{2}$/.test(up) && TG_COUNTRIES[up]) return up;
  return COUNTRY_ALIASES[t.toLowerCase()] || COUNTRY_ALIASES[t] || null;
}

// ---------- languages ----------
// The site's language list is read from the same dictionary directory the push
// digest reads (web/src/i18n/lang) so the bot's /lang and page links always
// match the site's 51 languages; a small fallback covers a missing tree.
let siteLangsCache = null;
export function siteLangs() {
  if (siteLangsCache) return siteLangsCache;
  try {
    siteLangsCache = fs.readdirSync(path.join(__dirname, "web", "src", "i18n", "lang"))
      .filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  } catch { siteLangsCache = ["en", "ar", "es", "tr", "id", "hi"]; }
  return siteLangsCache;
}
// Map a Telegram language_code ("ar", "en-US", "pt-br"...) to a site language.
export function mapSiteLang(code, langs = siteLangs()) {
  const c = String(code || "").toLowerCase().replace("_", "-");
  if (!c) return "en";
  if (langs.includes(c)) return c;
  const base = c.split("-")[0];
  if (langs.includes(base)) return base;
  return "en";
}

// ---------- bot UI strings (compact dictionary; EN fallback) ----------
const UI = {
  en: {
    help: "👋 Welcome to <b>Radar Price</b> — live gold, silver, metals, crypto and forex prices in 219 countries.\n\n<b>Commands</b>\n/price gold — any asset (e.g. /price bitcoin, /price copper eg)\n/gold [country] — gold by karat, e.g. /gold sa\n/silver [country]\n/country eg — set your country\n/lang ar — set your language\n/help — this menu\n\nYou can also just type an asset name, e.g. <i>bitcoin</i>.\n/menu — browse every asset by category",
    unavailable: "⏳ That price is not available right now — please try again in a few minutes.",
    unknown: "I couldn't find “{q}”. Try /price gold, /price bitcoin or /price copper.",
    usage: "Usage: /price &lt;asset&gt; [country] — e.g. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ounce", points: "points", karat: "K",
    open_page: "🌐 Open the page", alerts_btn: "🔔 Set a price alert",
    country_set: "✅ Your country is set to {country}. Prices will show in {cur}.",
    country_unknown: "I don't know that country yet. Try a two-letter code like eg, sa, ae, tr, in.",
    lang_set: "✅ Language set.",
    delayed: "⏳ This price may be delayed.",
    menu_title: "📊 Pick a category:", menu_pick: "Pick an asset:",
    cat_precious: "🥇 Precious metals", cat_industrial: "🏭 Industrial metals", cat_energy: "🛢 Energy", cat_agri: "🌾 Agriculture",
    cat_crypto: "🪙 Crypto", cat_index: "📈 Indices", cat_stock: "🏢 Stocks", cat_forex: "💱 Forex", cat_costs: "🧾 Cost of living",
    menu_back: "« Categories", menu_refresh: "🔄 Refresh", menu_open_site: "🌐 Open on site",
  },
  ar: {
    help: "👋 أهلاً بك في <b>رادار الأسعار</b> — أسعار مباشرة للذهب والفضة والمعادن والعملات الرقمية والفوركس في 219 دولة.\n\n<b>الأوامر</b>\n/price gold — أي أصل (مثال: /price bitcoin أو /price copper eg)\n/gold [الدولة] — الذهب بالعيارات، مثال: /gold sa\n/silver [الدولة]\n/country eg — تعيين دولتك\n/lang ar — تعيين اللغة\n/help — هذه القائمة\n\nويمكنك كتابة اسم الأصل مباشرة، مثل <i>bitcoin</i>.\n/menu — تصفح كل الأصول حسب الفئة",
    unavailable: "⏳ هذا السعر غير متاح الآن — حاول مرة أخرى بعد دقائق.",
    unknown: "لم أجد «{q}». جرّب /price gold أو /price bitcoin أو /price copper.",
    usage: "الاستخدام: /price &lt;الأصل&gt; [الدولة] — مثال: /price gold eg",
    per_gram: "/ جرام", per_ounce: "/ أونصة", points: "نقطة", karat: "عيار",
    open_page: "🌐 افتح الصفحة", alerts_btn: "🔔 فعّل تنبيه سعر",
    country_set: "✅ دولتك الآن {country} — ستظهر الأسعار بـ{cur}.",
    country_unknown: "لا أعرف هذه الدولة بعد. جرّب رمزًا من حرفين مثل eg أو sa أو ae أو tr أو in.",
    lang_set: "✅ تم تعيين اللغة.",
    delayed: "⏳ قد يكون هذا السعر متأخرًا.",
    menu_title: "📊 اختر فئة:", menu_pick: "اختر الأصل:",
    cat_precious: "🥇 المعادن الثمينة", cat_industrial: "🏭 المعادن الصناعية", cat_energy: "🛢 الطاقة", cat_agri: "🌾 الزراعة",
    cat_crypto: "🪙 العملات الرقمية", cat_index: "📈 المؤشرات", cat_stock: "🏢 الأسهم", cat_forex: "💱 الفوركس", cat_costs: "🧾 تكاليف المعيشة",
    menu_back: "« الفئات", menu_refresh: "🔄 تحديث", menu_open_site: "🌐 على الموقع",
  },
  es: {
    help: "👋 Bienvenido a <b>Radar Price</b>: precios en vivo de oro, plata, metales, criptomonedas y divisas en 219 países.\n\n<b>Comandos</b>\n/price gold — cualquier activo (p. ej. /price bitcoin, /price copper eg)\n/gold [país] — oro por quilates, p. ej. /gold sa\n/silver [país]\n/country eg — define tu país\n/lang es — define el idioma\n/help — este menú",
    unavailable: "⏳ Ese precio no está disponible ahora; inténtalo en unos minutos.",
    unknown: "No encontré «{q}». Prueba /price gold, /price bitcoin o /price copper.",
    usage: "Uso: /price &lt;activo&gt; [país] — p. ej. /price gold eg",
    per_gram: "/ gramo", per_ounce: "/ onza", points: "puntos", karat: "K",
    open_page: "🌐 Abrir la página", alerts_btn: "🔔 Crear una alerta de precio",
    country_set: "✅ Tu país es {country}; los precios se mostrarán en {cur}.",
    country_unknown: "Aún no conozco ese país. Prueba un código de dos letras como eg, sa, ae, tr, in.",
    lang_set: "✅ Idioma actualizado.",
    delayed: "⏳ Este precio puede estar retrasado.",
  },
  tr: {
    help: "👋 <b>Radar Price</b>'a hoş geldiniz — 219 ülkede canlı altın, gümüş, metal, kripto ve döviz fiyatları.\n\n<b>Komutlar</b>\n/price gold — herhangi bir varlık (örn. /price bitcoin, /price copper eg)\n/gold [ülke] — ayara göre altın, örn. /gold sa\n/silver [ülke]\n/country eg — ülkenizi ayarlayın\n/lang tr — dili ayarlayın\n/help — bu menü",
    unavailable: "⏳ Bu fiyat şu anda mevcut değil; birkaç dakika sonra tekrar deneyin.",
    unknown: "«{q}» bulunamadı. /price gold, /price bitcoin veya /price copper deneyin.",
    usage: "Kullanım: /price &lt;varlık&gt; [ülke] — örn. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ons", points: "puan", karat: "K",
    open_page: "🌐 Sayfayı aç", alerts_btn: "🔔 Fiyat alarmı kur",
    country_set: "✅ Ülkeniz {country} olarak ayarlandı; fiyatlar {cur} cinsinden gösterilecek.",
    country_unknown: "Bu ülkeyi henüz tanımıyorum. eg, sa, ae, tr, in gibi iki harfli bir kod deneyin.",
    lang_set: "✅ Dil ayarlandı.",
    delayed: "⏳ Bu fiyat gecikmeli olabilir.",
  },
  id: {
    help: "👋 Selamat datang di <b>Radar Price</b> — harga emas, perak, logam, kripto, dan valas secara langsung di 219 negara.\n\n<b>Perintah</b>\n/price gold — aset apa pun (mis. /price bitcoin, /price copper eg)\n/gold [negara] — emas per karat, mis. /gold sa\n/silver [negara]\n/country id — atur negara Anda\n/lang id — atur bahasa\n/help — menu ini",
    unavailable: "⏳ Harga itu belum tersedia saat ini — coba lagi dalam beberapa menit.",
    unknown: "Saya tidak menemukan «{q}». Coba /price gold, /price bitcoin, atau /price copper.",
    usage: "Format: /price &lt;aset&gt; [negara] — mis. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ons", points: "poin", karat: "K",
    open_page: "🌐 Buka halaman", alerts_btn: "🔔 Pasang pengingat harga",
    country_set: "✅ Negara Anda diatur ke {country}; harga akan tampil dalam {cur}.",
    country_unknown: "Saya belum mengenal negara itu. Coba kode dua huruf seperti eg, sa, ae, tr, in.",
    lang_set: "✅ Bahasa diatur.",
    delayed: "⏳ Harga ini mungkin tertunda.",
  },
  hi: {
    help: "👋 <b>Radar Price</b> में आपका स्वागत है — 219 देशों में सोना, चांदी, धातु, क्रिप्टो और फ़ॉरेक्स के लाइव दाम।\n\n<b>कमांड</b>\n/price gold — कोई भी एसेट (उदा. /price bitcoin या /price copper eg)\n/gold [देश] — कैरेट के अनुसार सोना, उदा. /gold sa\n/silver [देश]\n/country in — अपना देश सेट करें\n/lang hi — भाषा सेट करें\n/help — यह मेनू",
    unavailable: "⏳ यह दाम अभी उपलब्ध नहीं है — कुछ मिनट बाद फिर कोशिश करें।",
    unknown: "«{q}» नहीं मिला। /price gold, /price bitcoin या /price copper आज़माएँ।",
    usage: "उपयोग: /price &lt;एसेट&gt; [देश] — उदा. /price gold eg",
    per_gram: "/ ग्राम", per_ounce: "/ औंस", points: "अंक", karat: "K",
    open_page: "🌐 पेज खोलें", alerts_btn: "🔔 प्राइस अलर्ट लगाएँ",
    country_set: "✅ आपका देश {country} सेट हो गया; दाम {cur} में दिखेंगे।",
    country_unknown: "मैं यह देश अभी नहीं पहचानता। eg, sa, ae, tr, in जैसा दो-अक्षर कोड आज़माएँ।",
    lang_set: "✅ भाषा सेट हो गई।",
    delayed: "⏳ यह दाम देरी से हो सकता है।",
  },
};
export const uiFor = (lang) => UI[lang] || UI.en;

// ---------- formatting helpers ----------
export const fmtNum = (v) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 2 : v >= 1 ? 3 : 6 });
const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const chgText = (c) => (c == null ? "" : ` (${c >= 0 ? "▲ +" : "▼ "}${c}%)`);

// Page path for an asset — mirrors the backend's pushPath rules (tail assets
// live on /{lang}/p/{slug}/, core assets under the country), except gold,
// which since the home/gold split has its own dedicated page /{lang}/{cc}/gold/.
export function pagePath(lang, cc0, meta) {
  const cc = String(cc0 || "").toLowerCase();
  if (!meta) return `/${lang}/`;
  if (meta.tail) return `/${lang}/p/${meta.slug}/`;
  if (meta.sym === "GOLD" && cc) return `/${lang}/${cc}/gold/`;
  if (cc && meta.slug) return `/${lang}/${cc}/${meta.slug}/`;
  return `/${lang}/`;
}

// ---------- command parsing ----------
// "/price copper eg" / "/gold sa" / plain "bitcoin" ->
// { cmd, query, cc } where cc is a resolved country code or null.
export function parseCommand(text) {
  const raw = String(text || "").trim();
  if (!raw) return { cmd: "unknown", query: "", cc: null };
  let cmd = "price", rest = raw;
  if (raw.startsWith("/")) {
    const parts = raw.slice(1).split(/\s+/);
    cmd = (parts.shift() || "").toLowerCase().split("@")[0];
    rest = parts.join(" ");
    if (["start", "help", "country", "lang", "menu"].includes(cmd)) return { cmd, query: rest.trim(), cc: null };
    if (cmd === "gold" || cmd === "silver") {
      return { cmd: "price", query: cmd, cc: resolveCountry(rest.trim().split(/\s+/)[0]) };
    }
    if (cmd !== "price") return { cmd: "unknown", query: rest.trim(), cc: null };
  }
  const tokens = rest.split(/\s+/).filter(Boolean);
  let cc = null;
  const kept = [];
  for (const t of tokens) {
    const r = resolveCountry(t);
    if (r && !cc) { cc = r; continue; }
    kept.push(t);
  }
  return { cmd: "price", query: kept.join(" ").replace(/\s+price$/i, "").trim(), cc };
}

// Find a catalog entry by symbol, slug, code or (partial) English name.
export function findAsset(query, catalog) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return null;
  const bySym = (s) => catalog.find((c) => c.sym === s);
  return (
    bySym(q.toUpperCase()) ||
    catalog.find((c) => c.slug === q) ||
    catalog.find((c) => String(c.code).toLowerCase() === q) ||
    catalog.find((c) => c.name.toLowerCase() === q) ||
    catalog.find((c) => c.slug.replace(/-/g, " ") === q) ||
    catalog.find((c) => c.name.toLowerCase().includes(q)) ||
    null
  );
}

// ---------- price replies ----------
// Build the reply for one asset from the overview item (the site's own data).
// Returns { text, url } or null when there is no honest price to show.
export function formatPriceReply({ lang, meta, item, rates, cc }) {
  const ui = uiFor(lang);
  if (!meta || !item || item.price == null) return null;
  const price = Number(item.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  const entry = cc ? TG_COUNTRIES[cc] : null;
  const cur = entry ? entry[0] : null;
  const rate = cur && rates ? Number(rates[cur]) : null;
  const local = rate && Number.isFinite(rate) && rate > 0 ? (usd) => usd * rate : null;
  const countryName = entry ? (lang === "ar" ? entry[2] : entry[1]) : null;
  const head = `🟡 <b>${esc(meta.name)}</b>${countryName ? ` — ${esc(countryName)}` : ""}`;
  const lines = [head];
  const chg = chgText(item.changePct);
  if (meta.kind === "precious") {
    // Overview prices for precious metals are USD per troy ounce.
    const gramUsd = price / OZ_G;
    if (local && meta.sym === "GOLD") {
      lines.push(`💰 <b>${fmtNum(local(gramUsd))} ${cur}</b> ${ui.per_gram} · 24${ui.karat}`);
      lines.push(`21${ui.karat}: ${fmtNum(local(gramUsd) * (21 / 24))} ${cur} · 18${ui.karat}: ${fmtNum(local(gramUsd) * (18 / 24))} ${cur}`);
      lines.push(`🌍 $${fmtNum(price)} ${ui.per_ounce}${chg}`);
    } else if (local) {
      lines.push(`💰 <b>${fmtNum(local(gramUsd))} ${cur}</b> ${ui.per_gram}`);
      lines.push(`🌍 $${fmtNum(price)} ${ui.per_ounce}${chg}`);
    } else {
      lines.push(`💰 <b>$${fmtNum(price)}</b> ${ui.per_ounce}${chg}`);
      lines.push(`${fmtNum(gramUsd)} USD ${ui.per_gram}`);
    }
  } else if (item.unit === "points" || meta.index) {
    lines.push(`💰 <b>${fmtNum(price)}</b> ${ui.points}${chg}`);
  } else if (item.unit && item.unit !== "usd" && /^[a-z]{3}$/.test(item.unit)) {
    // Stocks/forex quote in their own unit already — show it as-is.
    lines.push(`💰 <b>${fmtNum(price)} ${item.unit.toUpperCase()}</b>${chg}`);
  } else {
    const unitKey = (meta.units || []).find((u) => u.f === 1)?.key || "";
    lines.push(`💰 <b>$${fmtNum(price)}</b>${unitKey ? ` / ${unitKey}` : ""}${chg}`);
    if (local) lines.push(`≈ ${fmtNum(local(price))} ${cur}`);
  }
  if (item.stale) lines.push(ui.delayed);
  const url = SITE + pagePath(lang, cc, meta);
  return { text: lines.join("\n"), url };
}

// ---------- category menu (inline keyboards) ----------
// /menu — or the persistent "📊 الأسعار / Prices" reply-keyboard button, or
// the channel brief's deep link (?start=menu) — walks: categories -> the
// assets of one kind (paginated, MENU_PAGE_SIZE per page) -> the same price
// reply /price builds, with Refresh / Back / Open-on-site buttons. Callback
// data stays compact — "m" (menu root), "c:<kind>:<page>", "a:<slug>" — far
// under Telegram's 64-byte limit even for the longest catalog slug. The last
// category row is cost of living: there is no in-bot costs picker, so it
// links straight to the site's costs page for the user's country.
export const MENU_KINDS = ["precious", "industrial", "energy", "agri", "crypto", "index", "stock", "forex"];
export const MENU_PAGE_SIZE = 12;
export const MENU_BUTTON_TEXT = "📊 الأسعار / Prices";
const pairRows = (btns) => { const rows = []; for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2)); return rows; };

export function buildCategoryKeyboard(lang, cc) {
  const ui = uiFor(lang);
  const rows = pairRows(MENU_KINDS.map((k) => ({ text: ui["cat_" + k] || k, callback_data: `c:${k}:0` })));
  rows.push([{ text: ui.cat_costs, url: `${SITE}/${lang}/${String(cc || "eg").toLowerCase()}/costs/` }]);
  return { inline_keyboard: rows };
}

export function buildAssetKeyboard(lang, catalog, kind, page = 0) {
  const ui = uiFor(lang);
  const list = (catalog || []).filter((c) => c.kind === kind);
  const pages = Math.max(1, Math.ceil(list.length / MENU_PAGE_SIZE));
  const p = Math.min(Math.max(0, page | 0), pages - 1);
  const slice = list.slice(p * MENU_PAGE_SIZE, (p + 1) * MENU_PAGE_SIZE);
  const rows = pairRows(slice.map((a) => ({ text: a.name, callback_data: `a:${a.slug}` })));
  const nav = [];
  if (p > 0) nav.push({ text: "◀", callback_data: `c:${kind}:${p - 1}` });
  if (p < pages - 1) nav.push({ text: "▶", callback_data: `c:${kind}:${p + 1}` });
  if (nav.length) rows.push(nav);
  rows.push([{ text: ui.menu_back, callback_data: "m" }]);
  return { inline_keyboard: rows };
}

export function parseMenuCallback(data) {
  const d = String(data || "");
  if (d === "m") return { type: "cats" };
  let m = /^c:([a-z]+):(\d+)$/.exec(d);
  if (m && MENU_KINDS.includes(m[1])) return { type: "cat", kind: m[1], page: Number(m[2]) };
  m = /^a:([a-z0-9-]+)$/.exec(d);
  if (m) return { type: "asset", slug: m[1] };
  return null;
}

// Riyadh calendar day + hour for an instant, via Intl so the tz database —
// not hand-rolled UTC offsets — decides. Asia/Riyadh is UTC+3 year-round,
// but the brief gate keys on the Riyadh DATE, which flips at 21:00 UTC.
export function riyadhDayHour(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const pick = (t) => (parts.find((p) => p.type === t) || {}).value || "";
  return { day: `${pick("year")}-${pick("month")}-${pick("day")}`, hour: Number(pick("hour")) % 24 };
}

// ---------- daily channel brief ----------
// Morning bulletin in the TELEGRAM-KIT format (AR) + an EN twin, built only
// from overview prices the site itself shows. Returns null when gold or
// silver has no price — a missing bulletin is better than a wrong price.
export function buildBriefTexts({ overview, rates, site = SITE, now = new Date() }) {
  const g = overview?.items?.GOLD, s = overview?.items?.SILVER;
  if (!g || g.price == null || !s || s.price == null) return null;
  const gram = (usdOz, cur) => {
    const r = rates ? Number(rates[cur]) : null;
    return r && Number.isFinite(r) && r > 0 ? (usdOz / OZ_G) * r : null;
  };
  const karatRow = (cur, flag, nameAr, nameEn) => {
    const v24 = gram(g.price, cur);
    if (v24 == null) return null;
    return {
      ar: `${flag} ${nameAr}\nعيار 24: ${fmtNum(v24)} · عيار 21: ${fmtNum(v24 * (21 / 24))} · عيار 18: ${fmtNum(v24 * (18 / 24))}`,
      en: `${flag} ${nameEn}\n24K: ${fmtNum(v24)} · 21K: ${fmtNum(v24 * (21 / 24))} · 18K: ${fmtNum(v24 * (18 / 24))}`,
    };
  };
  const rows = [karatRow("EGP", "🇪🇬", "مصر (جنيه/جرام)", "Egypt (EGP/gram)"), karatRow("SAR", "🇸🇦", "السعودية (ريال/جرام)", "Saudi Arabia (SAR/gram)"), karatRow("AED", "🇦🇪", "الإمارات (درهم/جرام)", "UAE (AED/gram)")].filter(Boolean);
  let moverAr = "", moverEn = "";
  const movers = Object.entries(overview.items || {})
    .filter(([, v]) => v && v.price != null && v.changePct != null)
    .sort((a, b) => Math.abs(b[1].changePct) - Math.abs(a[1].changePct));
  if (movers.length) {
    const [sym, v] = movers[0];
    moverAr = `\n📊 أكبر حركة اليوم: ${sym} ${v.changePct >= 0 ? "▲ +" : "▼ "}${v.changePct}%`;
    moverEn = `\n📊 Top mover today: ${sym} ${v.changePct >= 0 ? "▲ +" : "▼ "}${v.changePct}%`;
  }
  const dateAr = new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long" }).format(now);
  const dateEn = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(now);
  const gChg = chgText(g.changePct), sChg = chgText(s.changePct);
  const ar = [
    `☀️ أسعار الذهب — صباح ${dateAr}`,
    ...rows.map((r) => r.ar),
    `🌍 الأونصة العالمية: ${fmtNum(g.price)} دولار${gChg}`,
    `🥈 الفضة: ${fmtNum(s.price)} دولار/أونصة${sChg}${moverAr}`,
    `\nالتفاصيل وكل العيارات والعملات:\n${site}/ar/eg/gold/`,
  ].join("\n\n");
  const en = [
    `☀️ Gold prices — morning of ${dateEn}`,
    ...rows.map((r) => r.en),
    `🌍 Global ounce: $${fmtNum(g.price)}${gChg}`,
    `🥈 Silver: $${fmtNum(s.price)} / ounce${sChg}${moverEn}`,
    `\nFull details, every karat and currency:\n${site}/en/eg/gold/`,
  ].join("\n\n");
  return { ar, en };
}

// Bilingual caption for the brief photo: the combined brief text
// (texts.combined when the caller provides one, else AR + divider + EN) plus
// the live-asset-count footer. Telegram caps photo captions at 1024 chars,
// so the body is trimmed to whatever leaves the footer intact.
export function buildBriefCaption(texts, assetCount) {
  if (!texts) return "";
  const body = texts.combined || `${texts.ar}\n\n➖ ➖ ➖\n\n${texts.en}`;
  const foot = assetCount ? `\n\n📊 +${assetCount} أصل تاني على الموقع\n📊 +${assetCount} more assets on the site` : "";
  return body.length + foot.length <= 1024 ? body + foot : body.slice(0, 1024 - foot.length) + foot;
}

// ---------- Bot API ----------
async function tgApi(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) throw new Error(`telegram ${method} failed: ${j?.description || r.status}`);
  return j.result;
}

// Post one video file to the channel (the daily brief video). Multipart
// goes through the runtime's global fetch + FormData/Blob (Node 18+):
// node-fetch, which this file otherwise uses, does not speak web-standard
// FormData. Ships dark exactly like the rest of the bot: no token or no
// channel configured returns { ok: false, reason } and nothing is sent.
// On success returns the Telegram message_id so the caller can build the
// public t.me link.
export async function sendChannelVideo(fileBuffer, filename, caption) {
  if (!TOKEN) return { ok: false, reason: "TELEGRAM_BOT_TOKEN not set" };
  if (!CHANNEL) return { ok: false, reason: "TELEGRAM_CHANNEL_ID not set" };
  if (!fileBuffer || !fileBuffer.length) return { ok: false, reason: "empty video file" };
  const form = new FormData();
  form.append("chat_id", CHANNEL);
  form.append("supports_streaming", "true");
  if (caption) form.append("caption", String(caption).slice(0, 1000));
  form.append("video", new Blob([fileBuffer], { type: "video/mp4" }), filename || "brief.mp4");
  let j = null;
  try {
    const r = await globalThis.fetch(`https://api.telegram.org/bot${TOKEN}/sendVideo`, { method: "POST", body: form });
    j = await r.json().catch(() => null);
    if (!j || !j.ok) return { ok: false, reason: `telegram sendVideo failed: ${j?.description || r.status}` };
  } catch (e) {
    return { ok: false, reason: `telegram sendVideo failed: ${e.message || e}` };
  }
  return { ok: true, messageId: j.result?.message_id ?? null };
}

// sendPhoto with an in-memory PNG (the daily brief card): a multipart upload
// through the GLOBAL fetch/FormData — the node-fetch imported above does not
// accept web FormData bodies. Only the channel brief uses it; any failure
// makes postDailyBrief fall back to its combined text post.
async function tgSendPhoto(chatId, buf, caption, replyMarkup) {
  const form = new globalThis.FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", new globalThis.Blob([buf], { type: "image/png" }), "brief.png");
  if (caption) { form.append("caption", caption); form.append("parse_mode", "HTML"); }
  if (replyMarkup) form.append("reply_markup", JSON.stringify(replyMarkup));
  const r = await globalThis.fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: "POST", body: form });
  const j = await r.json().catch(() => null);
  if (!j || !j.ok) throw new Error(`telegram sendPhoto failed: ${j?.description || r.status}`);
  return j.result;
}

// ---------- mount ----------
export function mountTelegram(deps) {
  const { app, limited, clientIp, getOverview, getRates, CATALOG, kvGet, kvSet } = deps;
  // Optional clock override (used by the fixture tests); production
  // callers omit it and get the real clock.
  const nowFn = typeof deps.now === "function" ? deps.now : () => new Date();
  const noop = { checkBrief: async () => {}, postDailyBrief: async () => false };
  if (!TOKEN) {
    console.log("telegram bot: TELEGRAM_BOT_TOKEN not set — bot disabled (feature dark)");
    app.post("/api/telegram/webhook", (req, res) => res.status(404).json({ error: "not found" }));
    return noop;
  }

  // Per-chat preferences { lang, cc } + the brief's last-sent day, persisted
  // next to the server like cache.json (debounced atomic write).
  let state = { chats: {}, lastBriefDay: "" };
  try { if (fs.existsSync(STATE_FILE)) state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, "utf-8")) }; } catch (e) { console.error("telegram state load error", e.message || e); }
  let saveTimer = null;
  const saveState = () => {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try { const tmp = STATE_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, STATE_FILE); } catch {}
    }, 1000);
    if (saveTimer.unref) saveTimer.unref();
  };

  const send = (chatId, text, url, ui) => tgApi("sendMessage", {
    chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: false,
    ...(url ? { reply_markup: { inline_keyboard: [[{ text: ui.open_page, url }], [{ text: ui.alerts_btn, url }]] } } : {}),
  });

  const openMenu = (chatId, lang, cc) => tgApi("sendMessage", {
    chat_id: chatId, text: uiFor(lang).menu_title, reply_markup: buildCategoryKeyboard(lang, cc),
  });

  async function handleUpdate(update) {
    const msg = update?.message;
    if (!msg || !msg.chat || msg.chat.id == null) return;
    const chatId = msg.chat.id;
    const prefs = state.chats[chatId] || (state.chats[chatId] = {});
    const detected = mapSiteLang(msg.from?.language_code);
    if (!prefs.lang) { prefs.lang = detected; saveState(); }
    const lang = prefs.lang || "en";
    const ui = uiFor(lang);
    const parsed = parseCommand(msg.text || "");

    if ((msg.text || "").trim() === MENU_BUTTON_TEXT) { await openMenu(chatId, lang, prefs.cc); return; }

    if (parsed.cmd === "start" || parsed.cmd === "help") {
      if (parsed.cmd === "start" && detected !== lang) { prefs.lang = detected; saveState(); }
      if (parsed.cmd === "start") {
        // Persistent reply keyboard: the Prices button opens the category
        // menu without typing a command. The brief's deep link (?start=menu)
        // opens the menu immediately, under the help text.
        await tgApi("sendMessage", {
          chat_id: chatId, text: uiFor(prefs.lang).help, parse_mode: "HTML",
          reply_markup: { keyboard: [[{ text: MENU_BUTTON_TEXT }]], resize_keyboard: true, is_persistent: true },
        });
        if (parsed.query === "menu") await openMenu(chatId, prefs.lang, prefs.cc);
        return;
      }
      await send(chatId, uiFor(prefs.lang).help);
      return;
    }
    if (parsed.cmd === "menu") { await openMenu(chatId, lang, prefs.cc); return; }
    if (parsed.cmd === "country") {
      const cc = resolveCountry(parsed.query.split(/\s+/)[0]);
      if (!cc) { await send(chatId, ui.country_unknown); return; }
      prefs.cc = cc; saveState();
      const e = TG_COUNTRIES[cc];
      await send(chatId, ui.country_set.replace("{country}", lang === "ar" ? e[2] : e[1]).replace("{cur}", e[0]));
      return;
    }
    if (parsed.cmd === "lang") {
      const want = mapSiteLang(parsed.query.split(/\s+/)[0], siteLangs());
      prefs.lang = want; saveState();
      await send(chatId, uiFor(want).lang_set);
      return;
    }
    if (parsed.cmd === "unknown") { await send(chatId, ui.help); return; }

    // price flow (explicit /price, /gold, /silver, or a bare asset name)
    if (!parsed.query) { await send(chatId, ui.usage); return; }
    const meta = findAsset(parsed.query, CATALOG);
    if (!meta) { await send(chatId, ui.unknown.replace("{q}", esc(parsed.query.slice(0, 60)))); return; }
    const cc = parsed.cc || prefs.cc || null;
    let overview = null;
    try { overview = await getOverview(); } catch (e) { console.error("telegram overview error", e.message || e); }
    const reply = formatPriceReply({ lang, meta, item: overview?.items?.[meta.sym], rates: getRates()?.rates || {}, cc });
    if (!reply) { await send(chatId, ui.unavailable); return; }
    await send(chatId, reply.text, reply.url, ui);
  }

  // Inline-keyboard taps (the category menu). Sends fresh messages rather
  // than editing in place, so a Refresh tap always shows a newly fetched
  // price and the menu history stays in the chat.
  async function handleCallback(cq) {
    tgApi("answerCallbackQuery", { callback_query_id: cq.id }).catch(() => {});
    const chatId = cq?.message?.chat?.id;
    if (chatId == null) return;
    const parsed = parseMenuCallback(cq.data);
    if (!parsed) return;
    const prefs = state.chats[chatId] || (state.chats[chatId] = {});
    if (!prefs.lang) { prefs.lang = mapSiteLang(cq.from?.language_code); saveState(); }
    const lang = prefs.lang || "en";
    const ui = uiFor(lang);
    if (parsed.type === "cats") { await openMenu(chatId, lang, prefs.cc); return; }
    if (parsed.type === "cat") {
      await tgApi("sendMessage", { chat_id: chatId, text: ui.menu_pick, reply_markup: buildAssetKeyboard(lang, CATALOG, parsed.kind, parsed.page) });
      return;
    }
    const meta = CATALOG.find((c) => c.slug === parsed.slug);
    if (!meta) return;
    let overview = null;
    try { overview = await getOverview(); } catch (e) { console.error("telegram overview error", e.message || e); }
    const reply = formatPriceReply({ lang, meta, item: overview?.items?.[meta.sym], rates: getRates()?.rates || {}, cc: prefs.cc || null });
    if (!reply) { await send(chatId, ui.unavailable); return; }
    await tgApi("sendMessage", {
      chat_id: chatId, text: reply.text, parse_mode: "HTML",
      reply_markup: { inline_keyboard: [
        [{ text: ui.menu_refresh, callback_data: `a:${meta.slug}` }, { text: ui.menu_back, callback_data: `c:${meta.kind}:0` }],
        [{ text: ui.menu_open_site, url: reply.url }],
      ] },
    });
  }

  app.post("/api/telegram/webhook", (req, res) => {
    const secret = req.headers["x-telegram-bot-api-secret-token"];
    if (!secret || !safeEq(secret, SECRET)) return res.status(403).json({ error: "forbidden" });
    if (limited(clientIp(req), "telegram", 1200, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    res.json({ ok: true }); // ack first — Telegram only needs the 200
    if (req.body?.callback_query) handleCallback(req.body.callback_query).catch((e) => console.error("telegram callback error", e.message || e));
    else handleUpdate(req.body).catch((e) => console.error("telegram update error", e.message || e));
  });

  // Daily channel brief: rides the server's existing 5-minute alert/digest
  // cycle (server.js calls checkBrief from that interval). Fires at most once
  // per RIYADH calendar day, inside the Riyadh morning window [08:00, 12:00).
  // The dedupe day lives in Postgres (deps kvGet/kvSet -> app_kv) because the
  // state file sits on an ephemeral filesystem that every redeploy wipes —
  // the old file-only, UTC-day check re-fired the brief several times a day.
  // A skipped post (missing prices) does not consume the day.
  async function postDailyBrief() {
    if (!CHANNEL) return false;
    let overview = null;
    try { overview = await getOverview(); } catch { return false; }
    const texts = buildBriefTexts({ overview, rates: getRates()?.rates || {} });
    if (!texts) { console.warn("telegram brief skipped: gold/silver price unavailable"); return false; }
    const kbPhoto = { inline_keyboard: [[{ text: "📈 السعر المباشر", url: `${SITE}/ar/eg/gold/` }, { text: "📈 Live prices", url: `${SITE}/en/eg/gold/` }], [{ text: "🌐 radarprice.org", url: SITE }], [{ text: "🤖 قائمة الأسعار / Price menu", url: "https://t.me/RadarPriceGoldBot?start=menu" }]] };
    // Preferred form: the daily brief card (our own /api/card/brief/today.png)
    // as a photo, the bilingual brief as its caption. Any failure — the card
    // route erroring, the upload being rejected — falls back to the combined
    // text post, so the brief itself is never lost.
    const assetCount = Object.values(overview?.items || {}).filter((v) => v && v.price != null).length;
    let posted = false;
    try {
      const r = await fetch(`${API_BASE}/api/card/brief/today.png`);
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 1000) { await tgSendPhoto(CHANNEL, buf, buildBriefCaption(texts, assetCount), kbPhoto); posted = true; }
      }
    } catch (e) { console.warn("telegram brief photo failed, falling back to text:", e.message || e); }
    if (!posted) {
      // ONE combined bilingual message — Arabic block, divider, English
      // block (the same composition buildBriefCaption uses for the photo
      // caption) with the bilingual kbPhoto keyboard. The owner's format is
      // a single combined post, never two separate language posts.
      const combined = texts.combined || `${texts.ar}\n\n➖ ➖ ➖\n\n${texts.en}`;
      await tgApi("sendMessage", { chat_id: CHANNEL, text: combined, parse_mode: "HTML", disable_web_page_preview: false, reply_markup: kbPhoto });
    }
    console.log("telegram brief posted to", CHANNEL, posted ? "(photo)" : "(text)");
    return true;
  }
  // The dedupe day's key in app_kv (server.js), mirrored into the state file.
  const BRIEF_DAY_KEY = "telegram:lastBriefDay";
  let briefInFlight = false;
  async function checkBrief() {
    if (!CHANNEL) return;
    if (briefInFlight) return; // a previous cycle's post is still in flight
    briefInFlight = true;
    try {
      const { day, hour } = riyadhDayHour(nowFn());
      if (hour < 8 || hour >= 12) return; // Riyadh morning window only
      // Postgres wins over the state file: after a redeploy the file is
      // empty, but the DB still knows today's brief already went out.
      let storedDay = state.lastBriefDay || "";
      if (typeof kvGet === "function") {
        try { const v = await kvGet(BRIEF_DAY_KEY); if (v) storedDay = v; }
        catch (e) { console.error("telegram brief kv read error", e.message || e); }
      }
      if (storedDay === day) return;
      const posted = await postDailyBrief().catch((e) => { console.error("telegram brief error", e.message || e); return false; });
      if (posted) {
        state.lastBriefDay = day; saveState();
        if (typeof kvSet === "function") {
          try { await kvSet(BRIEF_DAY_KEY, day); }
          catch (e) { console.error("telegram brief kv write error", e.message || e); }
        }
      }
    } finally { briefInFlight = false; }
  }

  // Self-register the webhook on boot (idempotent): Telegram delivers updates
  // to API_PUBLIC_URL + /api/telegram/webhook, authenticated by the derived
  // secret token. Fire-and-forget — a failed registration is logged, and the
  // next deploy retries it.
  (async () => {
    try {
      const url = `${API_BASE}/api/telegram/webhook`;
      await tgApi("setWebhook", { url, secret_token: SECRET, allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
      console.log("telegram bot: webhook registered at", url);
    } catch (e) { console.error("telegram bot: webhook registration failed:", e.message || e); }
  })();

  return { checkBrief, postDailyBrief };
}
