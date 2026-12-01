import { ASSETS } from "../../data/assets";
import { COUNTRIES, TOP_CURRENCIES, langsFor } from "../../data/countries";
import { LANG_CODES, type Lang } from "../../data/languages";
import { countryName, currencyName } from "../../lib/format";
import { getData } from "../../lib/api";
import { assetName, hasPrice } from "../../lib/render";
import "../../i18n/load";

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
    currencies: TOP_CURRENCIES.filter((x) => data.rates[x]).map((x) => ({ code: x, name: currencyName(lang, x) })),
  };
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } });
}
