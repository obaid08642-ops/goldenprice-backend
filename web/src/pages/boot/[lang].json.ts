import { ASSETS } from "../../data/assets";
import { COUNTRIES, TOP_CURRENCIES, langsFor } from "../../data/countries";
import { LANG_CODES, type Lang } from "../../data/languages";
import { countryName, currencyName } from "../../lib/format";
import { getData } from "../../lib/api";
import { assetName, hasPrice } from "../../lib/render";
import "../../i18n/load";

// The UI dictionary rides in this payload (field `dict`) instead of a
// separate /i18n-data/<lang>.json file per language: the apex dist hit
// Cloudflare Pages' 20,000-file cap (2026-12-10), and one file per
// language instead of two frees 50 files on apex (48 on world) with no
// content loss — live.ts loadDicts() reads the dictionary from here.
const dictFiles = { ...import.meta.glob("../../i18n/lang/*.json", { eager: true, import: "default" }), ...import.meta.glob("../../i18n/lang-world/*.json", { eager: true, import: "default" }) } as Record<string, unknown>;

// Shared per-language statics for the client script (search, geo suggestion,
// compare selects). These used to be inlined into EVERY page's data-boot
// attribute (~34 KB of the ~96 KB country page); as one file per language the
// browser downloads them once and caches them across the whole site.
export function getStaticPaths() { return LANG_CODES.map((lang) => ({ params: { lang } })); }
export async function GET({ params }: { params: { lang: Lang } }) {
  const lang = params.lang;
  const data = await getData();
  const body = {
    assets: ASSETS.filter((x) => hasPrice(data, x)).map((x) => ({ slug: x.slug, sym: x.sym, tail: x.tail, name: assetName(lang, x), en: assetName("en", x) })),
    countries: COUNTRIES.map((x) => { const l = langsFor(x).includes(lang) ? lang : langsFor(x)[0]; return { code: x.code, name: countryName(lang, x.code), cur: x.cur, lang: l }; }),
    currencies: TOP_CURRENCIES.filter((x) => Number.isFinite(data.rates[x]) && data.rates[x] > 0).map((x) => ({ code: x, name: currencyName(lang, x) })),
    // Perf 2026-12-19: client dict subset only. live.ts/render.ts read
    // ui/assets/kw; legal (~9 KB) and content (~18 KB) are server-only
    // (legalOf/renderContent run at build) and were downloaded on every
    // page for nothing. Same URL is safe both ways: old cached payloads
    // are a superset, and old clients never read the dropped sections.
    dict: (() => { const d = (Object.entries(dictFiles).find(([p]) => p.endsWith(`/${lang}.json`))?.[1] ?? {}) as any; return { ui: d.ui ?? {}, assets: d.assets ?? {}, kw: d.kw ?? {} }; })(),
  };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
}
