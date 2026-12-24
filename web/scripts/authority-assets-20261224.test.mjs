// Authority code assets contract (2026-12-24, num1 slice 3): legitimate
// link/citation assets prepared in-repo, nothing submitted externally,
// no licence granted before the owner decision. Pins: (a) badge snippet
// external attribution is optional+explicit in builder, copy and
// buildSnippet; (b) WordPress credit opt-in default-off at site,
// shortcode and widget level, with honest external-service disclosure
// and code-vs-data licence scope; (c) Local-Gap series landing carries
// rights-reserved copy, copy-ready citation and Dataset JSON-LD whose
// licence is the site terms (never CC/open); (d) developers pages link
// the series; (e) directory submission metadata is valid JSON, marked
// not-submitted, and claims no open licence / unpublished availability.
// Run: node web/scripts/authority-assets-20261224.test.mjs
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

// (a) widget/badge attribution optional explicit
const widget = read("src/pages/[lang]/widget.astro");
check("badge attribution checkbox exists, default on", widget.includes('id="wg-b-attr" checked'));
check("badge untick removes external link (img unwrapped, no appended link)",
  widget.includes("bAttr.checked ? `<a href=") && widget.includes('const bLink = bAttr.checked'));
check("badge checkbox wired to regenerate", widget.includes("bMethod, bAttr].forEach"));
check("editorial no longer tells users to keep attribution as generated",
  !widget.includes("Keep the source attribution visible exactly as the generated code produces it"));
const wdata = read("src/data/widget.ts");
check("badge copy: optional external link, in-card line disclosed (en+ar)",
  wdata.includes("badgeAttrLabel") &&
  wdata.includes("the generated code carries no external link") &&
  wdata.includes("بلا أي رابط خارجي"));
check("main attr copy discloses in-card Powered-by line",
  wdata.includes("no external link (the small") && wdata.includes("داخل البطاقة نفسها"));
const badge = readRoot("embed-badge.js");
check("buildSnippet attribution param, default on, false = link-free",
  badge.includes("attribution = true") && badge.includes("attribution && href") &&
  badge.includes("attribution: false"));

// (b) WordPress readiness
const php = readRoot("wordpress/radar-price-widget/radar-price-widget.php");
check("wp version bumped in header + constant",
  php.includes("Version:           0.2.0") && php.includes("RPW_VERSION', '0.2.0'"));
check("wp credit default OFF (site setting)",
  php.includes("get_option( 'rpw_show_credit', 0 )") && php.includes("'default' => 0"));
check("wp per-shortcode credit explicit (1 on / 0 off / absent = site)",
  php.includes("rpw_parse_credit") && php.includes("'credit' => ''") &&
  php.includes("credit=\"1\"") && php.includes("credit=\"0\""));
check("wp per-widget credit checkbox + saved instance value",
  php.includes("get_field_id( 'credit' )") && php.includes("'credit' => ! empty( $new['credit'] )"));
check("wp honest external-service disclosure (IP/UA, no-referrer, no cookies)",
  php.includes("IP address and browser user-agent") &&
  php.includes('referrerpolicy="no-referrer"') && php.includes("sets no cookies"));
check("wp code-vs-data licence scope, no open-data grant",
  php.includes("GPLv2-or-later covers this plugin's CODE only") &&
  php.includes("no\n * open-data or redistribution licence is granted"));
const readme = readRoot("wordpress/radar-price-widget/readme.txt");
check("wp readme stable tag + credit FAQ + privacy FAQ",
  readme.includes("Stable tag: 0.2.0") && readme.includes('credit="1"') &&
  readme.includes("What data leaves my site?") && readme.includes("off by default"));
check("wp readme terms/privacy are real URLs, not footer hand-wave",
  readme.includes("https://radarprice.org/en/terms/") &&
  readme.includes("https://radarprice.org/en/privacy/") &&
  !readme.includes("(see site footer)"));

// (c) open-data landing / citation, rights reserved
const legal = read("src/pages/[lang]/[legal].astro");
check("series rights reserved pending owner (en+ar)",
  legal.includes("all rights in this series are reserved by Radar Price pending an explicit owner decision") &&
  legal.includes("جميع الحقوق محفوظة لرادار الأسعار"));
check("series copy-ready BibTeX citation (en+ar sections)",
  (legal.match(/@misc\{radarprice-local-gap-2026/g) || []).length === 2);
check("Dataset JSON-LD on methodology en/ar, licence = terms, CSV distribution",
  legal.includes('"@type": "Dataset"') &&
  legal.includes('legal === "methodology" && (lang === "en" || lang === "ar")') &&
  legal.includes("license: `${site}/${lang}/terms/`") &&
  legal.includes('contentUrl: `${site}/data/local-gap.csv`'));
check("no CC/open licence granted in series copy",
  !legal.includes("CC BY") && legal.includes("No open-data licence is granted") &&
  legal.includes("لا ترخيص بيانات مفتوحة ممنوح"));

// (d) developers cross-link the series
const devEn = read("src/pages/en/developers.astro");
check("en developers links series + CSV + rights reserved",
  devEn.includes("/en/methodology/#local-gap-series") &&
  devEn.includes('href="/data/local-gap.csv"') &&
  devEn.includes("Rights are reserved pending an owner decision"));
const devLang = read("src/pages/[lang]/developers.astro");
check("[lang] developers links series en/ar",
  devLang.includes("/methodology/#local-gap-series") &&
  devLang.includes("جميع الحقوق محفوظة حتى قرار مالك"));

// (e) directory submission metadata: prepared, not submitted, no false claims
const meta = JSON.parse(readRoot("docs/api-directory-submission.json"));
check("metadata marked prepared_not_submitted", meta.status === "prepared_not_submitted");
check("metadata lists owner decisions incl. data licence",
  Array.isArray(meta.owner_decisions_pending) &&
  meta.owner_decisions_pending.some((s) => s.includes("Data licence")));
check("metadata data licence is terms, not open",
  meta.product.licence.data.includes("not an open-data licence"));
check("metadata directories each carry an owner step",
  meta.directories.length >= 5 && meta.directories.every((d) => d.owner_step));
check("metadata do-not-claim covers open data + unpublished clients",
  meta.do_not_claim.some((s) => s.includes("CC BY")) &&
  meta.do_not_claim.some((s) => s.includes("before the owner actually publishes")));
check("metadata pricing matches openapi free tier",
  meta.product.pricing[0].plan === "Free" && meta.product.pricing[0].credits_month === 10500);

console.log(fails ? `authority-assets: ${fails} FAIL` : "authority-assets: all OK");
process.exit(fails ? 1 : 0);
