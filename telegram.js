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
import { collectObservations } from "./local-history.js";
import { loadLocalCountry } from "./local-data.js";
import { attemptDue, recordAttemptFailure, clearAttempts } from "./alert-attempts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
const CHANNEL = process.env.TELEGRAM_CHANNEL_ID || "";
const SITE = (process.env.SITE_URL || "https://radarprice.org").replace(/\/$/, "");
// UTM triple for channel-brief links (Phase 11 measurement framework:
// utm_source=<platform>, utm_medium=social, utm_campaign=<format>). Only
// the public channel brief is tagged — in-bot menu/price links are not
// social referrals and stay clean. WhatsApp mirrors the brief text, so
// its copied links keep source=telegram until a whatsapp variant exists.
const BRIEF_UTM = "?utm_source=telegram&utm_medium=social&utm_campaign=daily-brief";
const WEEKLY_UTM = "?utm_source=telegram&utm_medium=social&utm_campaign=weekly-report";
const API_BASE = (process.env.API_PUBLIC_URL || "https://goldenprice-backend.onrender.com").replace(/\/$/, "");
const OZ_G = 31.1035; // grams per troy ounce (same constant as catalog.js)
const STATE_FILE = path.join(__dirname, "telegram-state.json");

// Per-chat prefs ({ lang, cc }) live in state.chats and the whole state is
// JSON.stringify-rewritten to STATE_FILE on every prefs change (debounced).
// The map was unbounded: every distinct chat that ever messaged the bot
// added a permanent entry, so memory, the state file and each rewrite grew
// forever (200k chats ≈ 5.4 MB rewritten per change). It is now a capped
// LRU Map (size and recency refresh are O(1); a plain object would need an
// O(n) key count per new chat): least-recently-seen chats are evicted, and
// an evicted chat simply re-detects its language on its next message,
// exactly like a first-time chat. Persisted shape is unchanged (a plain
// object in telegram-state.json, converted on load/save).
export const MAX_CHAT_PREFS = 50000;
/** Persisted plain object -> LRU Map ordered least-recently-seen first.
 *  Legacy entries without a `seen` stamp count as oldest. */
export function loadChatPrefs(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return new Map();
  const entries = Object.entries(obj)
    .map(([k, v]) => [k, v && typeof v === "object" ? v : {}])
    .sort((a, b) => (a[1].seen || 0) - (b[1].seen || 0));
  return new Map(entries);
}
/** Evict least-recently-seen entries until `chats` holds at most `max`.
 *  Returns how many entries were evicted. */
export function pruneChatPrefs(chats, max = MAX_CHAT_PREFS) {
  let evicted = 0;
  while (chats.size > max) { chats.delete(chats.keys().next().value); evicted++; }
  return evicted;
}
/** The prefs entry for `chatId`, created on first sight and stamped seen.
 *  Inserting past the cap prunes to 90% of it, so eviction runs in batches
 *  once per ~10% of cap new chats, not on every new chat. */
export function touchChatPrefs(chats, chatId, now = Date.now(), max = MAX_CHAT_PREFS) {
  const key = String(chatId); // persisted keys are strings; Telegram ids are numbers
  let prefs = chats.get(key);
  if (prefs) {
    chats.delete(key); // refresh recency: Map order is eviction order
    prefs.seen = now;
    chats.set(key, prefs);
    return prefs;
  }
  prefs = { seen: now };
  chats.set(key, prefs);
  if (chats.size > max) pruneChatPrefs(chats, Math.max(1, Math.floor(max * 0.9)));
  return prefs;
}

// Failed-delivery counters for the two alert checkers (tgAlertAttempts /
// localAlertAttempts below): alert id -> failed attempts, capped at 10
// retries per alert. Entries used to be deleted only on a successful send
// or a blocked chat, so an alert that exhausted its 10 retries kept its
// entry forever and an alert removed/deactivated elsewhere while attempts
// were pending left its entry behind — one permanent entry per distinct
// failed alert id for the life of the process. Each checker now prunes
// its map to the ids still active at the start of every cycle (an
// exhausted-but-active alert keeps its count, so it is not retried), and
// recording an attempt enforces a hard cap as a backstop, evicting the
// least-recently-failed ids first (Map order is recency order).
export const MAX_ALERT_ATTEMPTS = 50000;
const alertAttemptsCap = (max) => (Number.isInteger(max) && max >= 1 ? max : MAX_ALERT_ATTEMPTS);
/** Drop counters for ids no longer active, then evict oldest past `max`.
 *  Returns how many entries were removed. */
export function pruneAlertAttempts(attempts, activeIds, max = MAX_ALERT_ATTEMPTS) {
  const active = new Set(activeIds || []);
  let removed = 0;
  for (const id of attempts.keys()) if (!active.has(id)) { attempts.delete(id); removed++; }
  const cap = alertAttemptsCap(max);
  while (attempts.size > cap) { attempts.delete(attempts.keys().next().value); removed++; }
  return removed;
}
/** Increment `id`'s failed-attempt count (refreshing its recency) and
 *  evict least-recently-failed ids past `max`. Returns the new count. */
export function recordAlertAttempt(attempts, id, max = MAX_ALERT_ATTEMPTS) {
  const count = (attempts.get(id) || 0) + 1;
  attempts.delete(id); // refresh recency: Map order is eviction order
  attempts.set(id, count);
  const cap = alertAttemptsCap(max);
  while (attempts.size > cap) attempts.delete(attempts.keys().next().value);
  return count;
}

// Webhook delivery is at-least-once: Telegram retries an update whose
// ack was lost, and every command here has side effects (an /alert
// replay created a duplicate alert, /start re-sent the keyboard).
// update_id is unique per bot and monotonic, so a bounded seen-set
// drops replays; 4096 ids cover far more than Telegram's retry window
// at this bot's volume. Junk/missing ids are never deduped (fail open
// to handling, exactly as before).
export function createUpdateDeduper(max = 4096) {
  const cap = Number.isInteger(max) && max >= 1 ? max : 4096;
  const seenIds = new Set();
  return {
    seen(id) {
      if (!Number.isInteger(id) || id < 0) return false;
      if (seenIds.has(id)) return true;
      seenIds.add(id);
      while (seenIds.size > cap) seenIds.delete(seenIds.values().next().value);
      return false;
    },
    size: () => seenIds.size,
  };
}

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
    help: "👋 Welcome to <b>Radar Price</b> — live gold, silver, metals, crypto and forex prices in 215 countries.\n\n<b>Commands</b>\n/price gold — any asset (e.g. /price bitcoin, /price copper eg)\n/gold [country] — gold by karat, e.g. /gold sa\n/silver [country]\n/country eg — set your country\n/lang ar — set your language\n/help — this menu\n/alert gold above 3000 — one-shot price alert · /alerts — your alerts · /unalert 3 — remove an alert\n/localalert sa petrol95 — alert when a local price changes (fuel, gold board) · /localalert eg bar10g above 70000 — bar estimate threshold · /localalerts — your local alerts\n\nYou can also just type an asset name, e.g. <i>bitcoin</i>.\n/menu — browse every asset by category",
    unavailable: "⏳ That price is not available right now — please try again in a few minutes.",
    unknown: "I couldn't find “{q}”. Try /price gold, /price bitcoin or /price copper.",
    usage: "Usage: /price &lt;asset&gt; [country] — e.g. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ounce", points: "points", karat: "K",
    open_page: "🌐 Open the page", alerts_btn: "🔔 Set a price alert",
    alert_usage: "Usage: /alert &lt;asset&gt; [country] above|below &lt;price&gt; — e.g. /alert gold above 3000 or /alert gold eg above 4300. With a country, precious metals are priced per gram in its currency (as /price shows them); otherwise USD per ounce.",
    alert_created: "🔔 Alert set: <b>{name}</b> {dir} {label}. I'll message you here the moment the price crosses — it fires once.",
    alert_above: "above", alert_below: "below",
    alert_limit: "You already have 10 active alerts. /alerts lists them; /unalert &lt;number&gt; removes one.",
    alert_unavailable: "⏳ Price alerts are not available right now — please try again later.",
    alert_list_title: "🔔 <b>Your active alerts</b>",
    alert_list_hint: "Remove one: /unalert &lt;number&gt;",
    alert_list_empty: "You have no active alerts. Create one: /alert gold above 3000",
    alert_deleted: "✅ Alert #{id} removed.",
    alert_not_found: "I couldn't find an active alert with that number. /alerts lists yours.",
    alert_fired_above: "🔔 <b>Price alert</b> — {name} rose above your target ({label}).",
    alert_fired_below: "🔔 <b>Price alert</b> — {name} fell below your target ({label}).",
    alert_once: "This alert will not repeat.",
    local_usage: "Usage: /localalert &lt;country&gt; petrol95|diesel|gold — message me on every published change, e.g. /localalert sa petrol95. Threshold form: /localalert eg gold above 7000, or a bar estimate: /localalert eg bar10g above 70000 (estimates need a threshold).",
    local_unavailable: "⏳ Local price alerts are not available right now — please try again later.",
    local_no_data: "⏳ I have no shipped local price for that country/series yet, so I can't watch it honestly. Try another country or series.",
    local_created_change: "🔔 Watching <b>{name}</b> ({cc}) — now {current}. I'll message you here whenever the published price changes.",
    local_created_threshold: "🔔 Alert set: <b>{name}</b> ({cc}) {dir} {target} — now {current}. It fires once.",
    local_list_title: "🔔 <b>Your local price alerts</b>",
    local_list_empty: "You have no local price alerts. Create one: /localalert sa petrol95",
    local_list_hint: "Remove one: /unlocalalert &lt;number&gt;",
    local_on_change: "on change",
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
    help: "👋 أهلاً بك في <b>رادار الأسعار</b> — أسعار مباشرة للذهب والفضة والمعادن والعملات الرقمية والفوركس في 215 دولة.\n\n<b>الأوامر</b>\n/price gold — أي أصل (مثال: /price bitcoin أو /price copper eg)\n/gold [الدولة] — الذهب بالعيارات، مثال: /gold sa\n/silver [الدولة]\n/country eg — تعيين دولتك\n/lang ar — تعيين اللغة\n/help — هذه القائمة\n/alert gold above 3000 — تنبيه سعر لمرة واحدة · /alerts — تنبيهاتك · /unalert 3 — حذف تنبيه\n/localalert sa petrol95 — تنبيه عند تغيّر سعر محلي (وقود، لوحة ذهب) · /localalert eg bar10g above 70000 — حدّ لسبيكة تقديرية · /localalerts — تنبيهاتك المحلية\n\nويمكنك كتابة اسم الأصل مباشرة، مثل <i>bitcoin</i>.\n/menu — تصفح كل الأصول حسب الفئة",
    unavailable: "⏳ هذا السعر غير متاح الآن — حاول مرة أخرى بعد دقائق.",
    unknown: "لم أجد «{q}». جرّب /price gold أو /price bitcoin أو /price copper.",
    usage: "الاستخدام: /price &lt;الأصل&gt; [الدولة] — مثال: /price gold eg",
    per_gram: "/ جرام", per_ounce: "/ أونصة", points: "نقطة", karat: "عيار",
    open_page: "🌐 افتح الصفحة", alerts_btn: "🔔 فعّل تنبيه سعر",
    alert_usage: "الاستخدام: /alert &lt;الأصل&gt; [الدولة] above|below &lt;السعر&gt; — مثال: /alert gold above 3000 أو /alert gold eg above 4300. عند وجود دولة، تكون أسعار المعادن الثمينة بالجرام بعملتها (كما يعرضها /price)؛ وإلا بالدولار للأونصة.",
    alert_created: "🔔 تم إنشاء التنبيه: <b>{name}</b> {dir} {label}. سأرسل لك هنا لحظة تجاوز السعر — يعمل مرة واحدة فقط.",
    alert_above: "أعلى من", alert_below: "أقل من",
    alert_limit: "لديك 10 تنبيهات نشطة بالفعل. /alerts يعرضها؛ و/unalert &lt;الرقم&gt; يحذف واحدًا.",
    alert_unavailable: "⏳ تنبيهات الأسعار غير متاحة الآن — حاول مرة أخرى لاحقًا.",
    alert_list_title: "🔔 <b>تنبيهاتك النشطة</b>",
    alert_list_hint: "لحذف واحد: /unalert &lt;الرقم&gt;",
    alert_list_empty: "ليس لديك تنبيهات نشطة. أنشئ واحدًا: /alert gold above 3000",
    alert_deleted: "✅ تم حذف التنبيه #{id}.",
    alert_not_found: "لم أجد تنبيهًا نشطًا بهذا الرقم. /alerts يعرض تنبيهاتك.",
    alert_fired_above: "🔔 <b>تنبيه سعر</b> — ارتفع {name} فوق هدفك ({label}).",
    alert_fired_below: "🔔 <b>تنبيه سعر</b> — انخفض {name} تحت هدفك ({label}).",
    alert_once: "لن يتكرر هذا التنبيه.",
    local_usage: "الاستخدام: /localalert &lt;الدولة&gt; petrol95|diesel|gold — أرسل لك عند كل تغيّر منشور، مثال: /localalert sa petrol95. صيغة الحدّ: /localalert eg gold above 7000، أو سبيكة تقديرية: /localalert eg bar10g above 70000 (التقديري يحتاج حدًّا).",
    local_unavailable: "⏳ تنبيهات الأسعار المحلية غير متاحة الآن — حاول مرة أخرى لاحقًا.",
    local_no_data: "⏳ لا يوجد لديّ سعر محلي منشور لهذه الدولة/السلسلة بعد، فلا أستطيع مراقبتها بصدق. جرّب دولة أو سلسلة أخرى.",
    local_created_change: "🔔 أراقب <b>{name}</b> ({cc}) — الآن {current}. سأرسل لك هنا عند كل تغيّر في السعر المنشور.",
    local_created_threshold: "🔔 تم إنشاء التنبيه: <b>{name}</b> ({cc}) {dir} {target} — الآن {current}. يعمل مرة واحدة فقط.",
    local_list_title: "🔔 <b>تنبيهاتك المحلية</b>",
    local_list_empty: "ليس لديك تنبيهات محلية. أنشئ واحدًا: /localalert sa petrol95",
    local_list_hint: "لحذف واحد: /unlocalalert &lt;الرقم&gt;",
    local_on_change: "عند التغيّر",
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
    help: "👋 Bienvenido a <b>Radar Price</b>: precios en vivo de oro, plata, metales, criptomonedas y divisas en 215 países.\n\n<b>Comandos</b>\n/price gold — cualquier activo (p. ej. /price bitcoin, /price copper eg)\n/gold [país] — oro por quilates, p. ej. /gold sa\n/silver [país]\n/country eg — define tu país\n/lang es — define el idioma\n/help — este menú\n/alert gold above 3000 — alerta de precio única · /alerts — tus alertas · /unalert 3 — eliminar una alerta",
    unavailable: "⏳ Ese precio no está disponible ahora; inténtalo en unos minutos.",
    unknown: "No encontré «{q}». Prueba /price gold, /price bitcoin o /price copper.",
    usage: "Uso: /price &lt;activo&gt; [país] — p. ej. /price gold eg",
    per_gram: "/ gramo", per_ounce: "/ onza", points: "puntos", karat: "K",
    open_page: "🌐 Abrir la página", alerts_btn: "🔔 Crear una alerta de precio",
    alert_usage: "Uso: /alert &lt;activo&gt; [país] above|below &lt;precio&gt; — p. ej. /alert gold above 3000 o /alert gold eg above 4300. Con un país, los metales preciosos se cotizan por gramo en su moneda (como en /price); si no, en USD por onza.",
    alert_created: "🔔 Alerta creada: <b>{name}</b> {dir} {label}. Te avisaré aquí en cuanto cruce el precio; se activa una sola vez.",
    alert_above: "por encima de", alert_below: "por debajo de",
    alert_limit: "Ya tienes 10 alertas activas. /alerts las muestra; /unalert &lt;número&gt; elimina una.",
    alert_unavailable: "⏳ Las alertas de precio no están disponibles ahora; inténtalo más tarde.",
    alert_list_title: "🔔 <b>Tus alertas activas</b>",
    alert_list_hint: "Eliminar una: /unalert &lt;número&gt;",
    alert_list_empty: "No tienes alertas activas. Crea una: /alert gold above 3000",
    alert_deleted: "✅ Alerta #{id} eliminada.",
    alert_not_found: "No encontré una alerta activa con ese número. /alerts muestra las tuyas.",
    alert_fired_above: "🔔 <b>Alerta de precio</b> — {name} superó tu objetivo ({label}).",
    alert_fired_below: "🔔 <b>Alerta de precio</b> — {name} cayó bajo tu objetivo ({label}).",
    alert_once: "Esta alerta no se repetirá.",
    country_set: "✅ Tu país es {country}; los precios se mostrarán en {cur}.",
    country_unknown: "Aún no conozco ese país. Prueba un código de dos letras como eg, sa, ae, tr, in.",
    lang_set: "✅ Idioma actualizado.",
    delayed: "⏳ Este precio puede estar retrasado.",
  },
  tr: {
    help: "👋 <b>Radar Price</b>'a hoş geldiniz — 215 ülkede canlı altın, gümüş, metal, kripto ve döviz fiyatları.\n\n<b>Komutlar</b>\n/price gold — herhangi bir varlık (örn. /price bitcoin, /price copper eg)\n/gold [ülke] — ayara göre altın, örn. /gold sa\n/silver [ülke]\n/country eg — ülkenizi ayarlayın\n/lang tr — dili ayarlayın\n/help — bu menü\n/alert gold above 3000 — tek seferlik fiyat alarmı · /alerts — alarmlarınız · /unalert 3 — bir alarmı silin",
    unavailable: "⏳ Bu fiyat şu anda mevcut değil; birkaç dakika sonra tekrar deneyin.",
    unknown: "«{q}» bulunamadı. /price gold, /price bitcoin veya /price copper deneyin.",
    usage: "Kullanım: /price &lt;varlık&gt; [ülke] — örn. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ons", points: "puan", karat: "K",
    open_page: "🌐 Sayfayı aç", alerts_btn: "🔔 Fiyat alarmı kur",
    alert_usage: "Kullanım: /alert &lt;varlık&gt; [ülke] above|below &lt;fiyat&gt; — örn. /alert gold above 3000 veya /alert gold eg above 4300. Ülke varsa değerli metaller o para biriminde gram başına fiyatlanır (/price gibi); yoksa ons başına USD.",
    alert_created: "🔔 Alarm kuruldu: <b>{name}</b> {dir} {label}. Fiyat eşiği aştığı an buradan haber vereceğim — yalnızca bir kez çalışır.",
    alert_above: "üzerinde", alert_below: "altında",
    alert_limit: "Zaten 10 aktif alarmınız var. /alerts listeler; /unalert &lt;numara&gt; birini siler.",
    alert_unavailable: "⏳ Fiyat alarmları şu anda kullanılamıyor; daha sonra tekrar deneyin.",
    alert_list_title: "🔔 <b>Aktif alarmlarınız</b>",
    alert_list_hint: "Birini silmek için: /unalert &lt;numara&gt;",
    alert_list_empty: "Aktif alarmınız yok. Bir tane oluşturun: /alert gold above 3000",
    alert_deleted: "✅ #{id} numaralı alarm silindi.",
    alert_not_found: "Bu numarada aktif bir alarm bulamadım. /alerts sizinkileri listeler.",
    alert_fired_above: "🔔 <b>Fiyat alarmı</b> — {name}, hedefinizin ({label}) üzerine çıktı.",
    alert_fired_below: "🔔 <b>Fiyat alarmı</b> — {name}, hedefinizin ({label}) altına düştü.",
    alert_once: "Bu alarm tekrarlanmayacak.",
    country_set: "✅ Ülkeniz {country} olarak ayarlandı; fiyatlar {cur} cinsinden gösterilecek.",
    country_unknown: "Bu ülkeyi henüz tanımıyorum. eg, sa, ae, tr, in gibi iki harfli bir kod deneyin.",
    lang_set: "✅ Dil ayarlandı.",
    delayed: "⏳ Bu fiyat gecikmeli olabilir.",
  },
  id: {
    help: "👋 Selamat datang di <b>Radar Price</b> — harga emas, perak, logam, kripto, dan valas secara langsung di 215 negara.\n\n<b>Perintah</b>\n/price gold — aset apa pun (mis. /price bitcoin, /price copper eg)\n/gold [negara] — emas per karat, mis. /gold sa\n/silver [negara]\n/country id — atur negara Anda\n/lang id — atur bahasa\n/help — menu ini\n/alert gold above 3000 — pengingat harga sekali pakai · /alerts — pengingat Anda · /unalert 3 — hapus satu pengingat",
    unavailable: "⏳ Harga itu belum tersedia saat ini — coba lagi dalam beberapa menit.",
    unknown: "Saya tidak menemukan «{q}». Coba /price gold, /price bitcoin, atau /price copper.",
    usage: "Format: /price &lt;aset&gt; [negara] — mis. /price gold eg",
    per_gram: "/ gram", per_ounce: "/ ons", points: "poin", karat: "K",
    open_page: "🌐 Buka halaman", alerts_btn: "🔔 Pasang pengingat harga",
    alert_usage: "Format: /alert &lt;aset&gt; [negara] above|below &lt;harga&gt; — mis. /alert gold above 3000 atau /alert gold eg above 4300. Jika ada negara, logam mulia dihargai per gram dalam mata uang itu (seperti /price); jika tidak, USD per ons.",
    alert_created: "🔔 Pengingat dibuat: <b>{name}</b> {dir} {label}. Saya akan mengabari Anda di sini saat harga melewatinya — hanya berlaku sekali.",
    alert_above: "di atas", alert_below: "di bawah",
    alert_limit: "Anda sudah punya 10 pengingat aktif. /alerts menampilkannya; /unalert &lt;nomor&gt; menghapus satu.",
    alert_unavailable: "⏳ Pengingat harga belum tersedia saat ini — coba lagi nanti.",
    alert_list_title: "🔔 <b>Pengingat aktif Anda</b>",
    alert_list_hint: "Hapus satu: /unalert &lt;nomor&gt;",
    alert_list_empty: "Anda belum punya pengingat aktif. Buat satu: /alert gold above 3000",
    alert_deleted: "✅ Pengingat #{id} dihapus.",
    alert_not_found: "Saya tidak menemukan pengingat aktif dengan nomor itu. /alerts menampilkan milik Anda.",
    alert_fired_above: "🔔 <b>Pengingat harga</b> — {name} naik melewati target Anda ({label}).",
    alert_fired_below: "🔔 <b>Pengingat harga</b> — {name} turun di bawah target Anda ({label}).",
    alert_once: "Pengingat ini tidak akan terulang.",
    country_set: "✅ Negara Anda diatur ke {country}; harga akan tampil dalam {cur}.",
    country_unknown: "Saya belum mengenal negara itu. Coba kode dua huruf seperti eg, sa, ae, tr, in.",
    lang_set: "✅ Bahasa diatur.",
    delayed: "⏳ Harga ini mungkin tertunda.",
  },
  hi: {
    help: "👋 <b>Radar Price</b> में आपका स्वागत है — 215 देशों में सोना, चांदी, धातु, क्रिप्टो और फ़ॉरेक्स के लाइव दाम।\n\n<b>कमांड</b>\n/price gold — कोई भी एसेट (उदा. /price bitcoin या /price copper eg)\n/gold [देश] — कैरेट के अनुसार सोना, उदा. /gold sa\n/silver [देश]\n/country in — अपना देश सेट करें\n/lang hi — भाषा सेट करें\n/help — यह मेनू\n/alert gold above 3000 — एक बार का प्राइस अलर्ट · /alerts — आपके अलर्ट · /unalert 3 — एक अलर्ट हटाएँ",
    unavailable: "⏳ यह दाम अभी उपलब्ध नहीं है — कुछ मिनट बाद फिर कोशिश करें।",
    unknown: "«{q}» नहीं मिला। /price gold, /price bitcoin या /price copper आज़माएँ।",
    usage: "उपयोग: /price &lt;एसेट&gt; [देश] — उदा. /price gold eg",
    per_gram: "/ ग्राम", per_ounce: "/ औंस", points: "अंक", karat: "K",
    open_page: "🌐 पेज खोलें", alerts_btn: "🔔 प्राइस अलर्ट लगाएँ",
    alert_usage: "उपयोग: /alert &lt;एसेट&gt; [देश] above|below &lt;दाम&gt; — उदा. /alert gold above 3000 या /alert gold eg above 4300. देश होने पर कीमती धातुएँ उस मुद्रा में प्रति ग्राम होती हैं (/price की तरह); वरना USD प्रति औंस।",
    alert_created: "🔔 अलर्ट लग गया: <b>{name}</b> {dir} {label}। दाम पार करते ही मैं यहाँ संदेश भेजूँगा — यह सिर्फ़ एक बार चलेगा।",
    alert_above: "से ऊपर", alert_below: "से नीचे",
    alert_limit: "आपके पास पहले से 10 सक्रिय अलर्ट हैं। /alerts उन्हें दिखाता है; /unalert &lt;नंबर&gt; एक हटाता है।",
    alert_unavailable: "⏳ प्राइस अलर्ट अभी उपलब्ध नहीं हैं — बाद में फिर कोशिश करें।",
    alert_list_title: "🔔 <b>आपके सक्रिय अलर्ट</b>",
    alert_list_hint: "एक हटाएँ: /unalert &lt;नंबर&gt;",
    alert_list_empty: "आपके पास कोई सक्रिय अलर्ट नहीं है। एक बनाएँ: /alert gold above 3000",
    alert_deleted: "✅ अलर्ट #{id} हटा दिया गया।",
    alert_not_found: "इस नंबर का कोई सक्रिय अलर्ट नहीं मिला। /alerts आपके अलर्ट दिखाता है।",
    alert_fired_above: "🔔 <b>प्राइस अलर्ट</b> — {name} आपके लक्ष्य ({label}) से ऊपर गया।",
    alert_fired_below: "🔔 <b>प्राइस अलर्ट</b> — {name} आपके लक्ष्य ({label}) से नीचे गया।",
    alert_once: "यह अलर्ट दोबारा नहीं आएगा।",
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
    if (["start", "help", "country", "lang", "menu", "alert", "alerts", "unalert", "localalert", "localalerts", "unlocalalert"].includes(cmd)) return { cmd, query: rest.trim(), cc: null };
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

// ---------- price alerts ----------
// /alert — the Telegram twin of the site's email + web-push alerts: ONE-SHOT
// threshold alerts with the same semantics as both twins (fire once on the
// cross, then deactivate; 90-day expiry in the store; the fired message says
// it will not repeat). The stored target is always the canonical overview
// price (USD), exactly like the twins; the amount the user types follows the
// bot's own price display — with a country in play, precious metals are
// quoted per gram in that country's currency (see formatPriceReply), so the
// typed amount is local per gram and is converted here; otherwise it is the
// canonical price itself (USD per ounce for precious metals). The label
// keeps the user-facing amount text for the confirmation + fired messages.
export const TG_ALERT_LIMIT = 10; // active alerts per chat — the push twin's cap
const ALERT_DIRS = {
  above: "above", over: "above", ">": "above", "فوق": "above", "أعلى": "above", "اعلى": "above",
  below: "below", under: "below", "<": "below", "تحت": "below", "أقل": "below", "اقل": "below",
};
// Parse the tail of an /alert command: "/alert gold eg above 4,300" ->
// { query: "gold", dir: "above", amount: 4300, cc: "EG" }. The amount is the
// LAST numeric token, so asset names carrying numbers ("sp 500") survive;
// Arabic-Indic digits are normalised first. Missing pieces come back null
// and the caller answers with the usage text.
export function parseAlertCommand(text) {
  const norm = String(text || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  const tokens = norm.trim().split(/\s+/).filter(Boolean);
  let amountIdx = -1;
  tokens.forEach((t, i) => { if (/^\$?\d[\d,]*(\.\d+)?$/.test(t)) amountIdx = i; });
  let dir = null, cc = null;
  const kept = [];
  tokens.forEach((t, i) => {
    if (i === amountIdx) return;
    const low = t.toLowerCase();
    if (!dir && ALERT_DIRS[low]) { dir = ALERT_DIRS[low]; return; }
    const r = resolveCountry(t);
    if (r && !cc) { cc = r; return; }
    kept.push(t);
  });
  const amount = amountIdx >= 0 ? Number(tokens[amountIdx].replace(/[$,]/g, "")) : null;
  return { query: kept.join(" ").trim(), dir, amount: amount != null && Number.isFinite(amount) && amount > 0 ? amount : null, cc };
}

// The user's amount -> the canonical stored target + its display label, or
// null when the amount is unusable. A country whose currency is missing
// from RATES falls back to the canonical (USD) reading — the same fallback
// formatPriceReply uses for display, never an invented rate.
export function resolveAlertTarget({ meta, amount, cc, rates }) {
  if (!meta || !(amount > 0)) return null;
  const entry = cc ? TG_COUNTRIES[cc] : null;
  const rate = entry && rates ? Number(rates[entry[0]]) : null;
  if (meta.kind === "precious" && entry && rate && Number.isFinite(rate) && rate > 0) {
    return { target: (amount / rate) * OZ_G, label: `${fmtNum(amount)} ${entry[0]}/gram` };
  }
  if (meta.kind === "precious") return { target: amount, label: `$${fmtNum(amount)} / ounce` };
  if (meta.index) return { target: amount, label: `${fmtNum(amount)} points` };
  return { target: amount, label: `$${fmtNum(amount)}` };
}

// The twins' crossing rule, verbatim: above fires at price >= target, below
// at price <= target; a missing/non-finite price never fires.
export function alertCrossed(dir, target, price) {
  const p = Number(price);
  if (!Number.isFinite(p) || !(target > 0)) return false;
  return dir === "above" ? p >= target : dir === "below" ? p <= target : false;
}

// ---------- local-price alerts (/localalert) ----------
// Country-local series the global /alert cannot express, read from the SAME
// shipped rows the site renders — never invented:
//   petrol95 / diesel  web/src/data/costs.json + costs-extra/<CC>.json +
//                      costs-manual.json fuel rows (site precedence, via
//                      local-history.js collectObservations)
//   goldboard          web/src/data/gold-premium/<CC>.json board gram price
//                      (highest karat sell row; per tola where the board
//                      declares quotedUnit "tola" — never silently converted)
//   bar<grams>g        ESTIMATE: live spot gram x FX x (1 + barPremiumPct)
//                      from web/src/data/retail/<CC>.json (local-data.js
//                      loadLocalCountry); always labelled estimate.
// The backend ships the whole repo (local-data.js / local-history.js already
// read these trees at runtime in production), so no snapshot import is
// needed: a refreshed local row arrives with the deploy that merges it, and
// the checker below sees it on its next cycle.
// Two modes, because local prices move on different clocks: CHANGE mode
// (no direction/amount) is a recurring subscription that fires once per
// published value change — fuel/board rows change rarely, so the stored
// last_value is the dedupe key and an unchanged row never re-fires.
// THRESHOLD mode (above|below <amount>, in the series' own currency/unit)
// keeps the twins' one-shot semantics. Bar estimates move with spot every
// cycle, so change mode is refused for them — threshold only.
export const LOCAL_SERIES_ALIASES = {
  petrol95: "petrol95", petrol: "petrol95", gasoline: "petrol95", "بنزين": "petrol95", "بنزين95": "petrol95",
  diesel: "diesel", "ديزل": "diesel", "سولار": "diesel",
  goldboard: "goldboard", gold: "goldboard", board: "goldboard", "ذهب": "goldboard", "الذهب": "goldboard",
};
const LOCAL_SERIES_NAMES = {
  petrol95: { en: "Petrol 95", ar: "بنزين 95" },
  diesel: { en: "Diesel", ar: "الديزل" },
  goldboard: { en: "Gold board gram", ar: "جرام الذهب (لوحة السوق)" },
  bar: { en: "Gold bar", ar: "سبيكة ذهب" },
};
export const localSeriesName = (series, grams, lang) => {
  const base = (LOCAL_SERIES_NAMES[series] || LOCAL_SERIES_NAMES.bar)[lang === "ar" ? "ar" : "en"];
  return series === "bar" ? `${base} ${grams}g` : base;
};

// "/localalert sa petrol95" / "/localalert eg gold above 7000" /
// "/localalert eg bar10g below 69000" -> { cc, series, grams, dir, amount,
// mode }. cc is any two-letter code or known alias (validated against the
// shipped data by the caller — local coverage is wider than TG_COUNTRIES);
// the amount is the LAST numeric token, Arabic-Indic digits normalised,
// exactly like parseAlertCommand. dir xor amount comes back mode "invalid".
export function parseLocalAlertCommand(text) {
  const norm = String(text || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  const tokens = norm.trim().split(/\s+/).filter(Boolean);
  let amountIdx = -1;
  tokens.forEach((t, i) => { if (/^\$?\d[\d,]*(\.\d+)?$/.test(t)) amountIdx = i; });
  let dir = null, cc = null, series = null, grams = null;
  tokens.forEach((t, i) => {
    if (i === amountIdx) return;
    const low = t.toLowerCase();
    const bar = /^bar(\d+(?:\.\d+)?)g?$/.exec(low) || /^سبيكة(\d+(?:\.\d+)?)g?$/.exec(low);
    if (bar && !series) { series = "bar"; grams = Number(bar[1]); return; }
    if (!dir && ALERT_DIRS[low]) { dir = ALERT_DIRS[low]; return; }
    if (!series && LOCAL_SERIES_ALIASES[low]) { series = LOCAL_SERIES_ALIASES[low]; return; }
    if (!series && LOCAL_SERIES_ALIASES[t]) { series = LOCAL_SERIES_ALIASES[t]; return; }
    const r = resolveCountry(t) || (/^[a-z]{2}$/i.test(t) ? t.toUpperCase() : null);
    if (r && !cc) { cc = r; return; }
  });
  const amount = amountIdx >= 0 ? Number(tokens[amountIdx].replace(/[$,]/g, "")) : null;
  const okAmount = amount != null && Number.isFinite(amount) && amount > 0 ? amount : null;
  const mode = dir && okAmount ? "threshold" : !dir && !okAmount ? "change" : "invalid";
  return { cc, series, grams, dir, amount: okAmount, mode };
}

// collectObservations() rows -> Map "CC:series" -> current shipped value.
// Only petrol95/diesel and the highest-karat board sell row are alertable;
// tiers, buy rows and making ranges stay display/history data.
export function buildLocalSnapshot(observations) {
  const snap = new Map();
  for (const o of observations || []) {
    if (!o || !o.country || !Number.isFinite(Number(o.value))) continue;
    if (o.series === "fuel" && (o.field === "petrol95" || o.field === "diesel")) {
      snap.set(`${o.country}:${o.field}`, { cc: o.country, series: o.field, value: Number(o.value), cur: o.currency, unit: "litre", date: o.effectiveDate, src: o.sourceName || null, dedupeKey: o.dedupeKey || null });
    } else if (o.series === "gold_board") {
      const m = /^karat(\d+)_sell$/.exec(o.field || "");
      if (!m) continue;
      const karat = Number(m[1]), key = `${o.country}:goldboard`, prev = snap.get(key);
      if (!prev || karat > prev.karat) {
        snap.set(key, { cc: o.country, series: "goldboard", value: Number(o.value), cur: o.currency, unit: o.unit || "gram", karat, date: o.effectiveDate, src: o.sourceName || null, dedupeKey: o.dedupeKey || null });
      }
    }
  }
  return snap;
}

// Bar-factor estimate for one size, or null when any input is missing (no
// researched factor for that size, no spot, no FX rate) — never a guess.
// retail is a loadLocalCountry() row; rate is local currency per USD.
export function localBarEstimate({ retail, goldOzUsd, rate, grams, cur }) {
  const factor = retail?.gold?.barPremiumPct?.[`${grams}g`];
  const spot = Number(goldOzUsd), r = Number(rate), g = Number(grams);
  if (factor == null || !Number.isFinite(Number(factor))) return null;
  if (!(spot > 0) || !(r > 0) || !(g > 0) || !cur) return null;
  return {
    series: "bar", grams: g, estimate: true, factorPct: Number(factor),
    value: (spot / OZ_G) * r * g * (1 + Number(factor) / 100),
    cur, unit: "bar", verifiedAt: retail.verifiedAt || null, confidence: retail.confidence || null,
  };
}

// Fire or not, purely. cur is the current value object (or null when the
// shipped row / spot / FX is unavailable — a data gap is never a change).
// Change mode compares exact published values (rounded to 6dp against float
// noise) plus currency; threshold mode reuses the twins' crossing rule.
export function localAlertDecision(sub, cur) {
  if (!sub || !cur || !Number.isFinite(Number(cur.value))) return { fire: false, reason: "no-current-value" };
  if (sub.mode === "threshold") {
    return alertCrossed(sub.dir, Number(sub.target), cur.value)
      ? { fire: true, reason: "threshold-crossed" } : { fire: false, reason: "threshold-not-crossed" };
  }
  if (sub.last_value == null || !Number.isFinite(Number(sub.last_value))) return { fire: false, reason: "no-baseline" };
  const round6 = (v) => Math.round(Number(v) * 1e6) / 1e6;
  if (sub.last_cur && cur.cur && sub.last_cur !== cur.cur) return { fire: true, reason: "currency-changed" };
  return round6(cur.value) !== round6(sub.last_value)
    ? { fire: true, reason: "value-changed" } : { fire: false, reason: "unchanged" };
}

const localUnitText = (cur, lang) =>
  cur.unit === "litre" ? (lang === "ar" ? "/ لتر" : "/ litre")
  : cur.unit === "tola" ? (lang === "ar" ? "/ تولة" : "/ tola")
  : cur.series === "goldboard" ? (lang === "ar" ? "/ جرام" : "/ gram") : "";

// Fired-message text (AR for ar chats, EN otherwise — the bot's DM pattern).
// Observed rows carry their effective date; estimates carry the factor, its
// verification date and the word estimate in both languages. The source
// line names the Radar Price database, per the owner's source-display rule.
export function buildLocalAlertText({ lang, cc, series, grams, mode, dir, target, prev, cur, site = SITE }) {
  const ar = lang === "ar";
  const entry = TG_COUNTRIES[cc];
  const country = entry ? (ar ? entry[2] : entry[1]) : cc;
  const name = localSeriesName(series, grams, lang);
  const unit = localUnitText(cur, lang);
  const nowLine = `${fmtNum(cur.value)} ${cur.cur}${unit ? ` ${unit}` : ""}${cur.karat ? ` · ${cur.karat}${ar ? " عيار" : "K"}` : ""}`;
  const head = mode === "threshold"
    ? (ar ? `🔔 <b>تنبيه سعر محلي</b> — ${esc(name)} (${esc(country)}) ${dir === "above" ? "تجاوز" : "انخفض دون"} ${fmtNum(Number(target))} ${cur.cur}.`
          : `🔔 <b>Local price alert</b> — ${esc(name)} (${esc(country)}) ${dir === "above" ? "rose above" : "fell below"} ${fmtNum(Number(target))} ${cur.cur}.`)
    : (ar ? `🔔 <b>تغيّر سعر محلي</b> — ${esc(name)} (${esc(country)}) تغيّر.`
          : `🔔 <b>Local price changed</b> — ${esc(name)} (${esc(country)}) has changed.`);
  const lines = [head, ar ? `السعر الآن: <b>${nowLine}</b>` : `Now: <b>${nowLine}</b>`];
  if (mode === "change" && prev != null && Number.isFinite(Number(prev))) {
    lines.push(ar ? `كان: ${fmtNum(Number(prev))} ${cur.cur}${unit ? ` ${unit}` : ""}` : `Was: ${fmtNum(Number(prev))} ${cur.cur}${unit ? ` ${unit}` : ""}`);
  }
  if (cur.estimate) {
    lines.push(ar
      ? `⚠️ سعر تقديري (ليس سعر بيع مؤكدًا): السعر العالمي × عامل السبيكة المحلي (+${fmtNum(cur.factorPct)}%${cur.verifiedAt ? `، تم التحقق ${cur.verifiedAt}` : ""}).`
      : `⚠️ Estimate (not a confirmed selling price): global spot × local bar factor (+${fmtNum(cur.factorPct)}%${cur.verifiedAt ? `, verified ${cur.verifiedAt}` : ""}).`);
  } else if (cur.date) {
    lines.push(ar ? `ساري من: ${cur.date}` : `Effective: ${cur.date}`);
  }
  lines.push(ar ? "المصدر: قاعدة بيانات رادار الأسعار" : "Source: Radar Price database");
  lines.push(mode === "threshold"
    ? (ar ? "لن يتكرر هذا التنبيه." : "This alert will not repeat.")
    : (ar ? "ستصلك رسالة عند كل تغيّر جديد. للإيقاف: /localalerts ثم /unlocalalert <الرقم>." : "You'll be messaged on every new change. To stop: /localalerts then /unlocalalert <number>."));
  const path = series === "petrol95" || series === "diesel"
    ? `/${ar ? "ar" : "en"}/${String(cc).toLowerCase()}/costs/`
    : `/${ar ? "ar" : "en"}/${String(cc).toLowerCase()}/gold/`;
  return { text: lines.join("\n"), url: site + path };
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
    `\nالتفاصيل وكل العيارات والعملات:\n${site}/ar/eg/gold/${BRIEF_UTM}`,
  ].join("\n\n");
  const en = [
    `☀️ Gold prices — morning of ${dateEn}`,
    ...rows.map((r) => r.en),
    `🌍 Global ounce: $${fmtNum(g.price)}${gChg}`,
    `🥈 Silver: $${fmtNum(s.price)} / ounce${sChg}${moverEn}`,
    `\nFull details, every karat and currency:\n${site}/en/eg/gold/${BRIEF_UTM}`,
  ].join("\n\n");
  return { ar, en };
}

// Trim a caption body to `room` chars without ever cutting a line — and
// never a URL — in half. The brief's UTM links sit at the END of each
// language block, so a plain slice() lands inside the EN link
// ("…/en/eg/gol") and publishes a broken, untagged URL. Instead: back off
// to the last paragraph break inside the budget, then re-append any URL
// the trim dropped (reserving its space first), so every link the body
// carried survives whole — measurement links are never the casualty.
function trimCaptionBody(body, room) {
  const text = String(body || "");
  if (room <= 0) return "";
  if (text.length <= room) return text;
  const urls = [...new Set(text.match(/https?:\/\/\S+/g) || [])];
  let budget = room;
  for (let i = 0; i < 4; i++) {
    let cut = text.slice(0, budget);
    const para = cut.lastIndexOf("\n\n");
    const line = cut.lastIndexOf("\n");
    cut = (para > 0 ? cut.slice(0, para) : line > 0 ? cut.slice(0, line) : cut).trimEnd();
    const missing = urls.filter((u) => !cut.includes(u));
    if (!missing.length) return cut;
    const tail = `\n${missing.join("\n")}`;
    if (cut.length + tail.length <= room) return cut + tail;
    budget = room - tail.length;
    if (budget <= 0) return tail.trim().slice(0, room);
  }
  return text.slice(0, room).trimEnd();
}

// Bilingual caption for the brief photo: the combined brief text
// (texts.combined when the caller provides one, else AR + divider + EN) plus
// the live-asset-count footer. Telegram caps photo captions at 1024 chars,
// so the body is trimmed to whatever leaves the footer intact.
export function buildBriefCaption(texts, assetCount) {
  if (!texts) return "";
  const body = texts.combined || `${texts.ar}\n\n➖ ➖ ➖\n\n${texts.en}`;
  const foot = assetCount ? `\n\n📊 +${assetCount} أصل تاني على الموقع\n📊 +${assetCount} more assets on the site` : "";
  return body.length + foot.length <= 1024 ? body + foot : trimCaptionBody(body, 1024 - foot.length) + foot;
}

// Caption for the channel brief VIDEO (POST /api/admin/telegram-video).
// Owner rules: hashtags at the END of the caption, and AI disclosure in the
// caption only (never burned into the video/cover). Both ship by default;
// the caller may override them per post via caption extras:
//   { captionExtra, hashtags, aiDisclosure }
// - captionExtra: free text appended after the brief (before disclosure/tags)
// - hashtags: string or array; replaces the default tag line. Pass "" or []
//   to omit hashtags entirely.
// - aiDisclosure: string replaces the default bilingual disclosure;
//   pass false / "" to omit it (e.g. a non-AI video).
// The footer (extra + disclosure + hashtags) is never truncated: the brief
// body is trimmed to whatever leaves the footer intact within the caption
// budget (1000 chars, the sendChannelVideo cap; Telegram allows 1024).
export const VIDEO_CAPTION_LIMIT = 1000;
export const DEFAULT_VIDEO_HASHTAGS = "#GoldPrice #Gold #Silver #أسعار_الذهب #الذهب #رادار_الأسعار";
export const DEFAULT_AI_DISCLOSURE = "🤖 فيديو مُنشأ بالذكاء الاصطناعي · AI-generated video";
export function buildVideoCaption(body, extras = {}) {
  const e = extras && typeof extras === "object" ? extras : {};
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const extra = clean(e.captionExtra).slice(0, 300);
  let tags = DEFAULT_VIDEO_HASHTAGS;
  if (e.hashtags !== undefined) {
    const raw = Array.isArray(e.hashtags) ? e.hashtags.join(" ") : e.hashtags;
    tags = clean(raw).slice(0, 200);
  }
  let disclosure = DEFAULT_AI_DISCLOSURE;
  if (e.aiDisclosure !== undefined) disclosure = e.aiDisclosure === false ? "" : clean(e.aiDisclosure).slice(0, 200);
  const foot = [extra, disclosure, tags].filter(Boolean).join("\n");
  const text = String(body || "").trim();
  if (!foot) return trimCaptionBody(text, VIDEO_CAPTION_LIMIT);
  if (!text) return foot.slice(0, VIDEO_CAPTION_LIMIT);
  const sep = "\n\n";
  const room = VIDEO_CAPTION_LIMIT - sep.length - foot.length;
  return (room > 0 ? trimCaptionBody(text, room) : "") + sep + foot;
}

// ---------- weekly channel report ----------
// Friday "week in review": ONE combined AR+EN text message (the owner's
// single-post rule), built from the overview prices the site shows plus
// brief.js's buildWeeklyBrief facts (7-day movers, gold's week range).
// Returns null — the week is skipped, never published thin — when gold or
// silver has no price, fewer than 5 assets have a computable 7-day change,
// gold's week range/change or silver's week change is missing, or no
// EG/SA/AE karat row can be priced. No daily card is attached: it shows
// daily figures, so the weekly post is text-only until a weekly card exists.
export function buildWeeklyTexts({ overview, rates, weekly, site = SITE, now = new Date() }) {
  const g = overview?.items?.GOLD, s = overview?.items?.SILVER;
  if (!g || g.price == null || !s || s.price == null) return null;
  if (!weekly || !weekly.goldWeek) return null;
  const gainers = weekly.gainers || [], losers = weekly.losers || [];
  const moverCount = weekly.moverCount ?? (gainers.length + losers.length);
  if (moverCount < 5) return null;
  const levelChg = (sym) => (weekly.levels || []).find((l) => l.sym === sym)?.changePct ?? null;
  const goldChg = weekly.goldWeek.changePct ?? levelChg("GOLD");
  const silverChg = levelChg("SILVER");
  if (goldChg == null || silverChg == null) return null;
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
  if (!rows.length) return null;
  const moverLine = (list) => list.map((m) => `${esc(m.name || m.sym)} ${m.changePct >= 0 ? "▲ +" : "▼ "}${m.changePct}%`).join(" · ");
  const gw = weekly.goldWeek;
  const pos = gw.positionPct;
  const posAr = pos == null ? "" : pos > 100 ? " (فوق نطاق إغلاقات الأسبوع)" : pos < 0 ? " (تحت نطاق إغلاقات الأسبوع)" : ` (الحالي عند ${fmtNum(pos)}% من النطاق)`;
  const posEn = pos == null ? "" : pos > 100 ? " (above the week's close range)" : pos < 0 ? " (below the week's close range)" : ` (now at ${fmtNum(pos)}% of the range)`;
  const rangeDates = gw.fromDate && gw.toDate ? ` (${gw.fromDate} – ${gw.toDate})` : "";
  const dateAr = new Intl.DateTimeFormat("ar", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const dateEn = new Intl.DateTimeFormat("en", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const ar = [
    `📅 حصاد الأسبوع — أسعار الذهب والأسواق\nالأسبوع المنتهي ${dateAr}`,
    `🥇 الذهب: ${fmtNum(g.price)} دولار/أونصة (${goldChg >= 0 ? "▲ +" : "▼ "}${goldChg}% هذا الأسبوع)\nنطاق الأسبوع: ${fmtNum(gw.low)} – ${fmtNum(gw.high)}${rangeDates}${posAr}`,
    `عيارات نهاية الأسبوع:\n${rows.map((r) => r.ar).join("\n")}`,
    `🥈 الفضة: ${fmtNum(s.price)} دولار/أونصة (${silverChg >= 0 ? "▲ +" : "▼ "}${silverChg}% هذا الأسبوع)`,
    ...(gainers.length ? [`📈 أكبر صعود هذا الأسبوع: ${moverLine(gainers)}`] : []),
    ...(losers.length ? [`📉 أكبر هبوط هذا الأسبوع: ${moverLine(losers)}`] : []),
    `التفاصيل وكل العيارات والعملات:\n${site}/ar/eg/gold/${WEEKLY_UTM}`,
  ].join("\n\n");
  const en = [
    `📅 Week in review — gold and markets\nWeek ending ${dateEn}`,
    `🥇 Gold: $${fmtNum(g.price)} / ounce (${goldChg >= 0 ? "▲ +" : "▼ "}${goldChg}% this week)\nWeek range: $${fmtNum(gw.low)} – $${fmtNum(gw.high)}${rangeDates}${posEn}`,
    `End-of-week karats:\n${rows.map((r) => r.en).join("\n")}`,
    `🥈 Silver: $${fmtNum(s.price)} / ounce (${silverChg >= 0 ? "▲ +" : "▼ "}${silverChg}% this week)`,
    ...(gainers.length ? [`📈 Top gainers this week: ${moverLine(gainers)}`] : []),
    ...(losers.length ? [`📉 Top losers this week: ${moverLine(losers)}`] : []),
    `Full details, every karat and currency:\n${site}/en/eg/gold/${WEEKLY_UTM}`,
  ].join("\n\n");
  return { ar, en, combined: `${ar}\n\n➖ ➖ ➖\n\n${en}` };
}

// Same inline keyboard as the daily brief, tagged weekly-report instead of
// daily-brief (the bot deep link is not a site referral and stays clean).
export function buildWeeklyKeyboard(site = SITE) {
  return { inline_keyboard: [[{ text: "📈 السعر المباشر", url: `${site}/ar/eg/gold/${WEEKLY_UTM}` }, { text: "📈 Live prices", url: `${site}/en/eg/gold/${WEEKLY_UTM}` }], [{ text: "🌐 radarprice.org", url: `${site}/${WEEKLY_UTM}` }], [{ text: "🤖 قائمة الأسعار / Price menu", url: "https://t.me/RadarPriceGoldBot?start=menu" }]] };
}

// The weekly gate: Friday in Asia/Riyadh, inside the same [08:00, 12:00)
// morning window as the daily brief, so one operator pass covers both.
// The weekday comes from the Riyadh calendar date itself (UTC weekday of
// that YYYY-MM-DD), so no second tz lookup can disagree with the day key.
export function isWeeklyWindow(now = new Date()) {
  const { day, hour } = riyadhDayHour(now);
  if (hour < 8 || hour >= 12) return false;
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 5; // Friday
}

// ---------- capped response bodies ----------
// Every body this file reads is capped while streaming, never buffered
// whole first: the brief card previously went through an unbounded
// r.arrayBuffer() (then Buffer.from and Blob copies), so a misrouted or
// redirected card route could hand the process an arbitrarily large body
// inside the 30s timeout — and an oversized "card" was uploaded to
// sendPhoto, whose hard limit is 10 MB, before failing into the text
// fallback. Telegram API replies (r.json()) had the same unbounded shape.
// Caps sit at/above every legitimate body: a brief-card PNG under
// sendPhoto's own limit, and Bot API JSON results (a message echo with
// caption + keyboard is tens of KB) under 1 MiB. An over-cap body reads
// as null and each caller keeps its existing failure path — the brief
// falls back to its combined text post, an API call throws/returns its
// usual "failed" reason — so semantics are unchanged for real bodies.
export const MAX_BRIEF_CARD_BYTES = 10 * 1024 * 1024; // Telegram sendPhoto limit
export const MAX_TELEGRAM_RESPONSE_BYTES = 1024 * 1024;

/** Read a fetch response body as a Buffer, or null when it exceeds
 *  `maxBytes`. A declared content-length over the cap is refused without
 *  reading; otherwise the body is consumed chunk by chunk (node-fetch's
 *  Node stream and the global fetch's web stream alike) and abandoned —
 *  destroyed/cancelled, so the download stops — the moment it crosses
 *  the cap. Read errors (incl. the caller's abort timeout) propagate. */
export async function readCappedBody(response, maxBytes) {
  const declared = Number(response?.headers?.get?.("content-length"));
  const body = response?.body;
  const abandon = () => { try { body?.destroy?.(); } catch {} try { body?.cancel?.()?.catch?.(() => {}); } catch {} };
  if (Number.isFinite(declared) && declared > maxBytes) { abandon(); return null; }
  if (!body) { // no stream (e.g. 204): fall back to arrayBuffer, still capped
    if (typeof response?.arrayBuffer !== "function") return Buffer.alloc(0);
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length > maxBytes ? null : buf;
  }
  const chunks = [];
  let total = 0;
  const take = (chunk) => {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) return false;
    chunks.push(buf);
    return true;
  };
  if (typeof body.getReader === "function") { // web ReadableStream (global fetch)
    const reader = body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!take(value)) { try { await reader.cancel(); } catch {} return null; }
    }
  } else { // Node stream / async iterable (node-fetch)
    for await (const chunk of body) {
      if (!take(chunk)) { abandon(); return null; }
    }
  }
  return Buffer.concat(chunks, total);
}

/** Parse a Telegram API JSON reply under the response cap; an oversized,
 *  malformed or unreadable body reads as null — the same value the old
 *  r.json().catch(() => null) produced — so callers' error paths stand. */
export async function readCappedJson(response, maxBytes = MAX_TELEGRAM_RESPONSE_BYTES) {
  // Real fetch responses always carry a body stream when they carry a
  // payload, so this branch is only for body-less fakes; it preserves the
  // exact old r.json().catch(() => null) behaviour for them.
  if (!response?.body && typeof response?.json === "function") {
    return response.json().catch(() => null);
  }
  try {
    const buf = await readCappedBody(response, maxBytes);
    return buf ? JSON.parse(buf.toString("utf-8")) : null;
  } catch { return null; }
}

// ---------- Bot API ----------
// Every outbound call carries a timeout: a hung-not-refused Bot API (or
// our own card route) previously held the brief/alert pass open
// indefinitely, with the 5-minute interval passes piling up behind it.
// Uploads get longer bounds than plain API calls.
async function tgApi(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const j = await readCappedJson(r);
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
  if (caption) form.append("caption", trimCaptionBody(String(caption), 1000));
  form.append("video", new Blob([fileBuffer], { type: "video/mp4" }), filename || "brief.mp4");
  let j = null;
  try {
    const r = await globalThis.fetch(`https://api.telegram.org/bot${TOKEN}/sendVideo`, { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
    j = await readCappedJson(r);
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
  const r = await globalThis.fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(60000) });
  const j = await readCappedJson(r);
  if (!j || !j.ok) throw new Error(`telegram sendPhoto failed: ${j?.description || r.status}`);
  return j.result;
}

// ---------- mount ----------
export function mountTelegram(deps) {
  const { app, limited, clientIp, getOverview, getRates, CATALOG, kvGet, kvSet } = deps;
  // Optional clock override (used by the fixture tests); production
  // callers omit it and get the real clock.
  const nowFn = typeof deps.now === "function" ? deps.now : () => new Date();
  const noop = { checkBrief: async () => {}, postDailyBrief: async () => false, checkWeekly: async () => {}, postWeeklyReport: async () => false, checkTgAlerts: async () => {}, checkLocalAlerts: async () => {} };
  if (!TOKEN) {
    console.log("telegram bot: TELEGRAM_BOT_TOKEN not set — bot disabled (feature dark)");
    app.post("/api/telegram/webhook", (req, res) => res.status(404).json({ error: "not found" }));
    return noop;
  }

  // Per-chat preferences { lang, cc } + the brief's last-sent day, persisted
  // next to the server like cache.json (debounced atomic write).
  let state = { chats: {}, lastBriefDay: "", lastWeeklyDay: "" };
  try { if (fs.existsSync(STATE_FILE)) state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, "utf-8")) }; } catch (e) { console.error("telegram state load error", e.message || e); }
  state.chats = loadChatPrefs(state.chats); // capped LRU Map in memory, plain object on disk
  pruneChatPrefs(state.chats); // a state file grown past the cap shrinks on the next save
  let saveTimer = null;
  const saveState = () => {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try { const tmp = STATE_FILE + ".tmp"; fs.writeFileSync(tmp, JSON.stringify({ ...state, chats: Object.fromEntries(state.chats) })); fs.renameSync(tmp, STATE_FILE); } catch {}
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

  // Price alerts (/alert, /alerts, /unalert). Storage is injected
  // (deps.tgAlerts -> db.js tg_alerts, the same one-shot store shape as the
  // email/push twins); without it — or with the DB off, whose helpers answer
  // false/0/[] — creation replies "unavailable" and the checker no-ops, so
  // the feature ships dark exactly like the other alert twins.
  const alertStore = deps.tgAlerts || null;
  async function handleAlertCommand(parsed, chatId, prefs, lang, ui) {
    if (!alertStore) { await send(chatId, ui.alert_unavailable); return; }
    if (parsed.cmd === "alerts") {
      let rows = [];
      try { rows = await alertStore.list(chatId); } catch (e) { console.error("telegram alerts list error", e.message || e); }
      if (!rows.length) { await send(chatId, ui.alert_list_empty); return; }
      const lines = [ui.alert_list_title];
      for (const a of rows) {
        const name = CATALOG.find((c) => c.sym === a.sym)?.name || a.sym;
        lines.push(`#${a.id} · ${esc(name)} ${a.dir === "above" ? ui.alert_above : ui.alert_below} ${esc(a.label || fmtNum(Number(a.target)))}`);
      }
      lines.push(ui.alert_list_hint);
      await send(chatId, lines.join("\n"));
      return;
    }
    if (parsed.cmd === "unalert") {
      const id = Number(String(parsed.query).trim());
      let n = 0;
      if (Number.isInteger(id) && id > 0) {
        try { n = await alertStore.remove(id, chatId); } catch (e) { console.error("telegram alert delete error", e.message || e); }
      }
      await send(chatId, n ? ui.alert_deleted.replace("{id}", String(id)) : ui.alert_not_found);
      return;
    }
    // create
    const pa = parseAlertCommand(parsed.query);
    if (!pa.query || !pa.dir || pa.amount == null) { await send(chatId, ui.alert_usage); return; }
    const meta = findAsset(pa.query, CATALOG);
    if (!meta) { await send(chatId, ui.unknown.replace("{q}", esc(pa.query.slice(0, 60)))); return; }
    const cc = pa.cc || prefs.cc || null;
    const rt = resolveAlertTarget({ meta, amount: pa.amount, cc, rates: getRates()?.rates || {} });
    if (!rt) { await send(chatId, ui.alert_usage); return; }
    let count = 0;
    try { count = await alertStore.count(chatId); } catch (e) { console.error("telegram alerts count error", e.message || e); }
    if (count >= TG_ALERT_LIMIT) { await send(chatId, ui.alert_limit); return; }
    let added = false;
    try { added = await alertStore.add({ chatId, sym: meta.sym, dir: pa.dir, target: rt.target, label: rt.label, lang, cc }); }
    catch (e) { console.error("telegram alert create error", e.message || e); }
    if (!added) { await send(chatId, ui.alert_unavailable); return; }
    await send(chatId, ui.alert_created.replace("{name}", esc(meta.name)).replace("{dir}", pa.dir === "above" ? ui.alert_above : ui.alert_below).replace("{label}", esc(rt.label)));
  }

// Local-price alerts (/localalert, /localalerts, /unlocalalert). Storage
  // is injected (deps.tgLocalAlerts -> db.js tg_local_alerts); without it
  // the commands reply "unavailable" and the checker no-ops — dark, like
  // every other alert twin. The shipped-row snapshot is cached 30 minutes:
  // local rows only change when a deploy merges a refreshed file, and the
  // bar estimate recomputes from live spot/FX on every cycle regardless.
  const localStore = deps.tgLocalAlerts || null;
  let localSnap = { at: 0, map: null };
  function localSnapshot() {
    if (localSnap.map && Date.now() - localSnap.at < 30 * 60 * 1000) return localSnap.map;
    let observations = [];
    try { observations = (typeof deps.localObservations === "function" ? deps.localObservations() : collectObservations().observations) || []; }
    catch (e) { console.error("telegram local snapshot error", e.message || e); }
    localSnap = { at: Date.now(), map: buildLocalSnapshot(observations) };
    return localSnap.map;
  }
  async function localCurrent({ cc, series, grams }, overview, rates) {
    if (series !== "bar") return localSnapshot().get(`${cc}:${series}`) || null;
    const entry = TG_COUNTRIES[cc];
    if (!entry) return null; // no currency mapping -> no honest estimate
    let retail = null;
    try { retail = typeof deps.localRetail === "function" ? deps.localRetail(cc) : loadLocalCountry(cc); } catch { retail = null; }
    return localBarEstimate({ retail, goldOzUsd: overview?.items?.GOLD?.price, rate: rates?.[entry[0]], grams, cur: entry[0] });
  }
  const localUi = (ui, key) => ui[key] || UI.en[key];
  async function handleLocalAlertCommand(parsed, chatId, prefs, lang, ui) {
    if (!localStore) { await send(chatId, localUi(ui, "local_unavailable")); return; }
    if (parsed.cmd === "localalerts") {
      let rows = [];
      try { rows = await localStore.list(chatId); } catch (e) { console.error("telegram local alerts list error", e.message || e); }
      if (!rows.length) { await send(chatId, localUi(ui, "local_list_empty")); return; }
      const lines = [localUi(ui, "local_list_title")];
      for (const a of rows) {
        const name = localSeriesName(a.series, a.grams, lang);
        const what = a.mode === "threshold"
          ? `${a.dir === "above" ? ui.alert_above : ui.alert_below} ${fmtNum(Number(a.target))} ${a.last_cur || ""}`
          : localUi(ui, "local_on_change");
        lines.push(`#${a.id} · ${esc(name)} · ${esc(a.cc)} · ${esc(what)}`);
      }
      lines.push(localUi(ui, "local_list_hint"));
      await send(chatId, lines.join("\n"));
      return;
    }
    if (parsed.cmd === "unlocalalert") {
      const id = Number(String(parsed.query).trim());
      let n = 0;
      if (Number.isInteger(id) && id > 0) {
        try { n = await localStore.remove(id, chatId); } catch (e) { console.error("telegram local alert delete error", e.message || e); }
      }
      await send(chatId, n ? ui.alert_deleted.replace("{id}", String(id)) : ui.alert_not_found);
      return;
    }
    // create
    const pa = parseLocalAlertCommand(parsed.query);
    const cc = pa.cc || prefs.cc || null;
    if (!cc || !pa.series || pa.mode === "invalid" || (pa.series === "bar" && pa.mode !== "threshold")) {
      await send(chatId, localUi(ui, "local_usage")); return;
    }
    let overview = null;
    if (pa.series === "bar") { try { overview = await getOverview(); } catch { overview = null; } }
    const cur = await localCurrent({ cc, series: pa.series, grams: pa.grams }, overview, getRates()?.rates || {});
    if (!cur) { await send(chatId, localUi(ui, "local_no_data")); return; }
    let count = 0;
    try { count = await localStore.count(chatId); } catch (e) { console.error("telegram local alerts count error", e.message || e); }
    if (count >= TG_ALERT_LIMIT) { await send(chatId, ui.alert_limit); return; }
    let added = false;
    try {
      added = await localStore.add({ chatId, cc, series: pa.series, grams: pa.grams, mode: pa.mode, dir: pa.dir, target: pa.amount, lang, lastValue: cur.value, lastCur: cur.cur });
    } catch (e) { console.error("telegram local alert create error", e.message || e); }
    if (!added) { await send(chatId, localUi(ui, "local_unavailable")); return; }
    const name = localSeriesName(pa.series, pa.grams, lang);
    const unit = localUnitText(cur, lang);
    const curText = `${fmtNum(cur.value)} ${cur.cur}${unit ? ` ${unit}` : ""}${cur.estimate ? (lang === "ar" ? " (تقديري)" : " (estimate)") : ""}`;
    const tpl = pa.mode === "threshold" ? localUi(ui, "local_created_threshold") : localUi(ui, "local_created_change");
    await send(chatId, tpl.replace("{name}", esc(name)).replace("{cc}", cc)
      .replace("{dir}", pa.dir === "above" ? ui.alert_above : ui.alert_below)
      .replace("{target}", pa.amount != null ? `${fmtNum(pa.amount)} ${cur.cur}` : "")
      .replace("{current}", curText));
  }

  // Local-alert checker: rides the same 5-minute cycle (server.js calls
  // checkLocalAlerts beside checkTgAlerts). A change subscription fires
  // once per published value and its baseline advances only after a
  // successful send, so retries never duplicate and an unchanged row never
  // re-fires; a threshold alert deactivates on fire (twin semantics). A
  // blocked chat retires the subscription, as in checkTgAlerts.
  const localAlertAttempts = new Map();
  async function checkLocalAlerts() {
    if (!localStore) return;
    let list; try { list = await localStore.active(); } catch { return; }
    pruneAlertAttempts(localAlertAttempts, list.map((a) => a.id));
    if (!list.length) return;
    let overview = null;
    if (list.some((a) => a.series === "bar")) {
      try { overview = await getOverview(); } catch { overview = null; }
    }
    const rates = getRates()?.rates || {};
    for (const a of list) {
      const cur = await localCurrent(a, overview, rates);
      const decision = localAlertDecision(a, cur);
      if (!decision.fire) continue;
      if (!attemptDue(localAlertAttempts, a.id)) continue; // cap = cooldown, never death
      const lang = a.lang || "en";
      const { text, url } = buildLocalAlertText({ lang, cc: a.cc, series: a.series, grams: a.grams, mode: a.mode, dir: a.dir, target: a.target, prev: a.last_value, cur });
      try {
        await tgApi("sendMessage", {
          chat_id: Number(a.chat_id), text, parse_mode: "HTML", disable_web_page_preview: false,
          reply_markup: { inline_keyboard: [[{ text: uiFor(lang).open_page, url }]] },
        });
        clearAttempts(localAlertAttempts, a.id);
        await localStore.markSent(a.id, cur.value, cur.cur, a.mode === "threshold").catch(() => {});
      } catch (e) {
        const m = String(e?.message || e);
        if (/forbidden|blocked|chat not found/i.test(m)) {
          clearAttempts(localAlertAttempts, a.id);
          await localStore.retire(a.id).catch(() => {});
          console.error("telegram local alert retired (chat unreachable)", a.id, m);
        } else {
          recordAttemptFailure(localAlertAttempts, a.id, { category: /too many requests|retry after/i.test(m) ? "quota" : "transient" });
          console.error("telegram local alert send error", a.id, m);
        }
      }
    }
  }

  async function handleUpdate(update) {
    const msg = update?.message;
    if (!msg || !msg.chat || msg.chat.id == null) return;
    const chatId = msg.chat.id;
    const prefs = touchChatPrefs(state.chats, chatId);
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
    if (parsed.cmd === "alert" || parsed.cmd === "alerts" || parsed.cmd === "unalert") {
      await handleAlertCommand(parsed, chatId, prefs, lang, ui);
      return;
    }
    if (parsed.cmd === "localalert" || parsed.cmd === "localalerts" || parsed.cmd === "unlocalalert") {
      await handleLocalAlertCommand(parsed, chatId, prefs, lang, ui);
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
    const prefs = touchChatPrefs(state.chats, chatId);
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

  const updateDeduper = createUpdateDeduper();
  app.post("/api/telegram/webhook", (req, res) => {
    const secret = req.headers["x-telegram-bot-api-secret-token"];
    if (!secret || !safeEq(secret, SECRET)) return res.status(403).json({ error: "forbidden" });
    // At-least-once replay: ack + drop before it can re-run a command
    // or burn the chat's hourly budget a second time.
    if (updateDeduper.seen(req.body?.update_id)) return res.json({ ok: true });
    if (limited(clientIp(req), "telegram", 1200, 3600 * 1000)) return res.status(429).json({ error: "too many requests" });
    // Per-chat bound too: the IP above is Telegram's shared egress, so
    // one abusive chat could burn the whole hourly budget (and drive
    // unbounded sendMessage/overview work) for every other user.
    const chatId = req.body?.callback_query?.message?.chat?.id ?? req.body?.message?.chat?.id;
    if (chatId != null && limited(`chat:${chatId}`, "telegram-chat", 120, 3600 * 1000)) {
      res.json({ ok: true }); // ack + drop: never make Telegram retry spam
      return;
    }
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
    const kbPhoto = { inline_keyboard: [[{ text: "📈 السعر المباشر", url: `${SITE}/ar/eg/gold/${BRIEF_UTM}` }, { text: "📈 Live prices", url: `${SITE}/en/eg/gold/${BRIEF_UTM}` }], [{ text: "🌐 radarprice.org", url: `${SITE}/${BRIEF_UTM}` }], [{ text: "🤖 قائمة الأسعار / Price menu", url: "https://t.me/RadarPriceGoldBot?start=menu" }]] };
    // Preferred form: the daily brief card (our own /api/card/brief/today.png)
    // as a photo, the bilingual brief as its caption. Any failure — the card
    // route erroring, the upload being rejected — falls back to the combined
    // text post, so the brief itself is never lost.
    const assetCount = Object.values(overview?.items || {}).filter((v) => v && v.price != null).length;
    let posted = false;
    try {
      const r = await fetch(`${API_BASE}/api/card/brief/today.png`, { signal: AbortSignal.timeout(30000) });
      if (r.ok) {
        // Capped streaming read: an oversized body (past sendPhoto's own
        // 10 MB limit) is abandoned mid-download and reads as null, so
        // the brief falls back to text instead of buffering/uploading it.
        const buf = await readCappedBody(r, MAX_BRIEF_CARD_BYTES);
        if (buf && buf.length > 1000) { await tgSendPhoto(CHANNEL, buf, buildBriefCaption(texts, assetCount), kbPhoto); posted = true; }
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

  // Weekly channel report: rides the same 5-minute cycle (server.js calls
  // checkWeekly after checkBrief, so on Friday the daily brief goes first).
  // Friday-only, Riyadh [08:00, 12:00) window, at most once per Riyadh day.
  // The dedupe day lives in Postgres (app_kv, telegram:lastWeeklyDay) for
  // the same redeploy reason as the brief's, mirrored into the state file.
  // A skipped week (missing prices / fewer than 5 computable movers / no
  // weekly builder wired) does not consume the day, so a later cycle inside
  // the window can still post once the data is there. Text-only: the daily
  // card shows daily figures and is never attached to the weekly text.
  async function postWeeklyReport() {
    if (!CHANNEL) return false;
    if (typeof deps.getWeeklyBrief !== "function") { console.warn("telegram weekly skipped: no getWeeklyBrief dep wired"); return false; }
    let overview = null, weekly = null;
    try { overview = await getOverview(); } catch { return false; }
    try { weekly = await deps.getWeeklyBrief(); } catch (e) { console.error("telegram weekly brief error", e.message || e); return false; }
    const texts = buildWeeklyTexts({ overview, rates: getRates()?.rates || {}, weekly, now: nowFn() });
    if (!texts) { console.warn("telegram weekly skipped: gold/silver price unavailable, fewer than 5 computable 7-day movers, or week range missing"); return false; }
    await tgApi("sendMessage", { chat_id: CHANNEL, text: texts.combined, parse_mode: "HTML", disable_web_page_preview: false, reply_markup: buildWeeklyKeyboard() });
    console.log("telegram weekly report posted to", CHANNEL, "(text)");
    return true;
  }
  const WEEKLY_DAY_KEY = "telegram:lastWeeklyDay";
  let weeklyInFlight = false;
  async function checkWeekly() {
    if (!CHANNEL) return;
    if (weeklyInFlight) return; // a previous cycle's post is still in flight
    weeklyInFlight = true;
    try {
      const now = nowFn();
      if (!isWeeklyWindow(now)) return; // Friday Riyadh morning window only
      const { day } = riyadhDayHour(now);
      // Postgres wins over the state file, exactly like the daily brief.
      let storedDay = state.lastWeeklyDay || "";
      if (typeof kvGet === "function") {
        try { const v = await kvGet(WEEKLY_DAY_KEY); if (v) storedDay = v; }
        catch (e) { console.error("telegram weekly kv read error", e.message || e); }
      }
      if (storedDay === day) return;
      const posted = await postWeeklyReport().catch((e) => { console.error("telegram weekly error", e.message || e); return false; });
      if (posted) {
        state.lastWeeklyDay = day; saveState();
        if (typeof kvSet === "function") {
          try { await kvSet(WEEKLY_DAY_KEY, day); }
          catch (e) { console.error("telegram weekly kv write error", e.message || e); }
        }
      }
    } finally { weeklyInFlight = false; }
  }

  // Price-alert checker: rides the server's existing 5-minute alert/digest
  // cycle (server.js calls checkTgAlerts from the same interval as
  // checkBrief). One-shot, like both twins: a crossed alert is messaged once
  // and deactivated in the store. A failed send is retried on later cycles
  // (in-memory attempt counter, cap 10 — the twins' pattern); a chat that
  // blocked the bot (Telegram 403) retires the alert instead, the way the
  // push twin retires a dead subscription on 404/410.
  const tgAlertAttempts = new Map(); // tg alert id -> failed delivery attempts (in-memory; resets on deploy)
  async function checkTgAlerts() {
    if (!alertStore) return;
    let list; try { list = await alertStore.active(); } catch { return; }
    pruneAlertAttempts(tgAlertAttempts, list.map((a) => a.id));
    if (!list.length) return;
    let overview = null;
    try { overview = await getOverview(); } catch { return; }
    const items = overview?.items || {};
    const rates = getRates()?.rates || {};
    const nowMs = Date.now();
    for (const a of list) {
      const item = items[a.sym];
      // Crossing latch (twin of push/native/email): a latched alert
      // stays due through a recross; stale latches retire unsent.
      const latchMs = a.crossed_at ? new Date(a.crossed_at).getTime() : NaN;
      // A stale price never latches a crossing (post-962 audit, twin
      // of email/push/native/webhook): the overview item's cadence-
      // aware stale flag gates the first observation; a latched
      // crossing stays due.
      if ((item?.stale || !alertCrossed(a.dir, Number(a.target), item?.price)) && !Number.isFinite(latchMs)) continue;
      if (Number.isFinite(latchMs) && nowMs - latchMs > 7 * 24 * 3600 * 1000) {
        clearAttempts(tgAlertAttempts, a.id);
        await alertStore.markFired(a.id).catch(() => {});
        continue;
      }
      if (!Number.isFinite(latchMs) && alertStore.markCrossed) await alertStore.markCrossed(a.id).catch(() => {});
      if (!attemptDue(tgAlertAttempts, a.id, nowMs)) continue; // cap = 24h cooldown, never death
      const meta = CATALOG.find((c) => c.sym === a.sym);
      const lang = a.lang || "en";
      const ui = uiFor(lang);
      const header = (a.dir === "above" ? ui.alert_fired_above : ui.alert_fired_below)
        .replace("{name}", esc(meta?.name || a.sym)).replace("{label}", esc(a.label || fmtNum(Number(a.target))));
      const reply = meta ? formatPriceReply({ lang, meta, item, rates, cc: a.cc || null }) : null;
      const text = `${header}${reply ? `\n\n${reply.text}` : ""}\n\n${ui.alert_once}`;
      try {
        await tgApi("sendMessage", {
          chat_id: Number(a.chat_id), text, parse_mode: "HTML", disable_web_page_preview: false,
          ...(reply ? { reply_markup: { inline_keyboard: [[{ text: ui.open_page, url: reply.url }]] } } : {}),
        });
        clearAttempts(tgAlertAttempts, a.id);
        await alertStore.markFired(a.id).catch(() => {});
      } catch (e) {
        const m = String(e?.message || e);
        if (/forbidden|blocked|chat not found/i.test(m)) { // the chat is gone for good — retire the alert
          clearAttempts(tgAlertAttempts, a.id);
          await alertStore.markFired(a.id).catch(() => {});
          console.error("telegram alert retired (chat unreachable)", a.id, m);
        } else {
          recordAttemptFailure(tgAlertAttempts, a.id, { nowMs, category: /too many requests|retry after/i.test(m) ? "quota" : "transient" });
          console.error("telegram alert send error", a.id, m);
        }
      }
    }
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

  return { checkBrief, postDailyBrief, checkWeekly, postWeeklyReport, checkTgAlerts, checkLocalAlerts };
}
