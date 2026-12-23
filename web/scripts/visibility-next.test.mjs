import fs from "node:fs";
const root = new URL("../", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), "utf8");
const asset = read("src/components/AssetPage.astro");
let fail = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL", m); fail++; } };
// Currency-name title generalized beyond gold; index pages excluded.
ok(asset.includes('view === "asset" && !tail && !isIdx'), "currency-name title gate");
ok(!asset.includes('!tail && a.slug === "gold") {\n  const curName'), "gold-only currency gate removed");
ok(asset.includes('t(lang, "purity")'), "silver purity dictionary word");
ok(asset.includes("925/999"), "silver purity figures");
ok(asset.includes('view === "asset" && tail && isFx'), "forex pair names gate");
ok(asset.includes("kindOfSlug"), "same-kind related order");
ok(asset.includes('id="tools-links"'), "tools/methodology links");
ok(asset.includes("significantLink"), "methodology significantLink");
ok(asset.includes("sameAs: [...ORG_SAME_AS]"), "publisher/creator sameAs from ORG_SAME_AS");
// Evidence: the harvested phrases this change answers exist in the repo.
const arEg = JSON.parse(read("src/data/keywords/ar-eg.json"));
ok(arEg.silver.some((s) => s.includes("925")), "ar-eg silver 925 phrase");
ok(arEg.silver.some((s) => s.includes("999")), "ar-eg silver 999 phrase");
ok(arEg.bitcoin.some((s) => s.includes("بالدولار")), "ar-eg bitcoin currency-name phrase");
ok(arEg["brent-oil"].some((s) => s.includes("بالدولار")), "ar-eg brent currency-name phrase");
ok(arEg["usd-egp"].some((s) => s.includes("الدولار")), "ar-eg usd-egp currency-name phrase");
if (fail) process.exit(1);
console.log("visibility-next OK");
