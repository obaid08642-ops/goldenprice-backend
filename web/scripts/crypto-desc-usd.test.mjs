// Crypto board description contract (audit 2026-12-24).
// crypto_desc reads "against the US dollar and {cur}" in every language.
// The board is per-language with a fixed home country, and two languages'
// home countries use USD themselves (en -> US, sn -> ZW), so live
// /en/crypto/ and /sn/crypto/ rendered "against the US dollar and USD"
// (meta description, og/twitter, JSON-LD WebPage, visible intro). The
// {cur} placeholder must stay in the dictionaries (check-i18n placeholder
// parity vs en), so crypto.astro drops the conjunction + USD clause from
// the rendered string only when the page currency is USD.
// Run: node web/scripts/crypto-desc-usd.test.mjs [path]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || join(here, "..", "src", "pages", "[lang]", "crypto.astro");
const src = readFileSync(file, "utf8");

let fails = 0;
const check = (name, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
  if (!ok) fails++;
};

check("raw description still renders crypto_desc with {cur}",
  src.includes('const rawDescription = t(lang, "crypto_desc", { cur: local });'));
check("dedupe is gated on the page currency being USD",
  /const description = local === "USD" \? rawDescription\.replace\(/.test(src));
check("non-USD languages render the raw description unchanged",
  /: rawDescription;/.test(src));

// Extract the actual regex from the source and run it on the live strings.
const m = /rawDescription\.replace\((\/.+\/u), ""\)/.exec(src);
check("dedupe regex present in source", !!m);
if (m) {
  const rx = eval(m[1]);
  const en = "Live prices for 39 cryptocurrencies against the US dollar and USD, with the 24-hour change, search and a crypto converter.";
  check("en: duplicate USD clause removed",
    en.replace(rx, "") === "Live prices for 39 cryptocurrencies against the US dollar, with the 24-hour change, search and a crypto converter.");
  const sn = "Mitengo inorarama yecrypto 39 vachipikisana nedhora reAmerica neUSD, nekuchinja kwemaawa 24, kutsvaga neshanduri yecrypto.";
  check("sn: duplicate USD clause removed",
    sn.replace(rx, "") === "Mitengo inorarama yecrypto 39 vachipikisana nedhora reAmerica, nekuchinja kwemaawa 24, kutsvaga neshanduri yecrypto.");
  const ar = "أسعار مباشرة لـ39 عملة رقمية مقابل الدولار الأمريكي وEGP، مع تغير 24 ساعة والبحث ومحول عملات رقمية.";
  check("ar (EGP): string untouched by the regex", ar.replace(rx, "") === ar);
  const de = "Live-Preise für 39 Kryptowährungen gegenüber US-Dollar und EUR, mit 24-Stunden-Änderung, Suche und Krypto-Umrechner.";
  check("de (EUR): string untouched by the regex", de.replace(rx, "") === de);
}

if (fails) {
  console.error(`crypto-desc-usd: ${fails} FAIL`);
  process.exit(1);
}
console.log("crypto-desc-usd OK");
