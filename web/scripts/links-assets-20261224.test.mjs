// Legitimate link-asset contract (2026-12-24): zero inbound links is
// fixed with assets people choose to link to, never forced/misleading
// attribution. Pins: (a) widget snippet carries an OPTIONAL crawlable
// source link (default on, one untick removes it, no nofollow games),
// (b) developers/OpenAPI discovery states honest limits + licence,
// (c) press/citation section on the existing about page (+0 routes).
// Run: node web/scripts/links-assets-20261224.test.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, "..", p), "utf8");
const readRoot = (p) => readFileSync(join(here, "..", "..", p), "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

const widget = read("src/pages/[lang]/widget.astro");
check("attribution checkbox exists, default on", widget.includes('id="wg-attr" checked'));
check("unticking regenerates code", widget.includes('attr.addEventListener("change", build)'));
check("link only when checked", widget.includes("if (attr.checked)"));
check("attribution href is the asset page (tail /p/, else home country)",
  widget.includes("${api}/${lang}/p/${meta.slug}/") && widget.includes("${api}/${lang}/${page.dataset.homeCc"));
check("no nofollow on the optional citation link", !/wg-attr[\s\S]{0,2000}nofollow/.test(widget));
check("widget page cross-links developers + press + openapi",
  widget.includes("/about/#press") && widget.includes('href="/openapi.json"'));

const wdata = read("src/data/widget.ts");
check("copy says optional, widget works the same without it (en+ar)",
  wdata.includes("untick it and the generated code carries no external link") &&
  wdata.includes("ويعمل الودجت بالطريقة نفسها تماماً"));
check("copy no longer claims the text link cannot be removed",
  !wdata.includes("that link is part of the free widget and cannot be removed"));

const devEn = read("src/pages/en/developers.astro");
check("en developers: cite/embed/build section", devEn.includes("Cite, embed, or build on this data"));
check("en developers: honest limits, not open data",
  devEn.includes("this is not an open-data licence") && devEn.includes("no plan by itself grants commercial-use or redistribution rights"));
check("en developers links widget/press/openapi/llms",
  devEn.includes('href="/en/widget/"') && devEn.includes('href="/en/about/#press"') &&
  devEn.includes("api.radarprice.org/openapi.json") && devEn.includes('href="/llms.txt"'));

const devLang = read("src/pages/[lang]/developers.astro");
check("[lang] developers en/ar press+openapi+llms + limits",
  devLang.includes("/about/#press") && devLang.includes("ليست رخصة بيانات مفتوحة"));

const legal = read("src/pages/[lang]/[legal].astro");
check("press section anchored on existing about page (no new route)",
  legal.includes('id="press"') && legal.includes('legal === "about"'));
check("press counts computed from catalogue, not hardcoded marketing",
  legal.includes("{ASSETS.length}") && legal.includes("{COUNTRIES.length}") && legal.includes("{ALL_LANGS.length}"));
check("press: optional attribution + honest caveats + no fake newsletter",
  legal.includes("Suggested attribution wording (optional") &&
  legal.includes("There is no press mailing list at present") &&
  legal.includes("لا توجد نشرة بريدية للصحفيين حاليًا"));

const base = read("src/layouts/Base.astro");
check("footer links widget + press (en/ar only)",
  base.includes("/${lang}/widget/") && base.includes("/${lang}/about/#press"));

const llms = read("src/pages/llms.txt.ts");
check("llms.txt carries citation/press line", llms.includes("/en/about/#press"));

const spec = readRoot("openapi-spec.js");
check("openapi declares licence honestly (not open data)",
  spec.includes('license: { name: "Radar Price API terms (not an open-data licence)"'));
check("openapi asks free-tier credit, states indicative/delayed",
  spec.includes("Free-tier users are asked to credit Radar Price") &&
  spec.includes("prices are indicative and may be delayed"));

console.log(fails ? `links-assets: ${fails} FAIL` : "links-assets: all OK");
process.exit(fails ? 1 : 0);
