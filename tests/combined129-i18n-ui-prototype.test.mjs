// 129: web/src/i18n/ui.ts — prototype keys / poisoned dict values must
// fall back like a missing key, never return inherited Object members
// or throw into page render. Run: node tests/combined129-i18n-ui-prototype.test.mjs
import { registerDict, hasDict, t, assetLabel, contentOf, kwOf, legalOf } from "../web/src/i18n/ui.ts";

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) pass++; else { fail++; console.log(`FAIL ${name}: got ${g} want ${w}`); }
};
const noThrow = (name, fn, want) => { try { eq(name, fn(), want); } catch (e) { fail++; console.log(`FAIL ${name}: threw ${e.message}`); } };

registerDict("en", {
  ui: { hello: "Hello {name}", only_en: "English only" },
  assets: { gold: "Gold" },
  kw: { live: "LIVE" },
  legal: { terms: ["Terms for {site}"] },
  content: { gold: { about: "About gold", drivers: ["rates"] } },
});
registerDict("ar", {
  ui: { hello: "مرحبا {name}" },
  assets: {},
  kw: {},
  legal: {},
});

// Normal path unchanged.
eq("hasDict en", hasDict("en"), true);
eq("hasDict missing", hasDict("zz"), false);
eq("t local", t("ar", "hello", { name: "Nayf" }), "مرحبا Nayf");
eq("t en fallback", t("ar", "only_en"), "English only");
eq("t missing key", t("ar", "nope"), "nope");
eq("assetLabel", assetLabel("en", "gold"), "Gold");
eq("assetLabel fallback", assetLabel("ar", "silver", "Silver"), "Silver");
eq("kwOf", kwOf("en", "live"), "LIVE");
eq("legalOf", legalOf("en", "terms", "Radar Price"), ["Terms for Radar Price"]);
eq("contentOf", contentOf("en", "gold")?.about, "About gold");

// Prototype keys are missing keys, not inherited Object members.
eq("hasDict constructor", hasDict("constructor"), false);
eq("hasDict toString", hasDict("toString"), false);
noThrow("t constructor key", () => t("en", "constructor"), "constructor");
noThrow("t toString key", () => t("en", "toString"), "toString");
noThrow("kwOf constructor", () => kwOf("en", "constructor"), "constructor");
eq("assetLabel constructor slug", assetLabel("en", "constructor", "Fallback"), "Fallback");
eq("contentOf constructor", contentOf("en", "constructor"), undefined);
noThrow("legalOf constructor page", () => legalOf("en", "constructor", "X"), []);
eq("fill constructor var", t("en", "hello", {}), "Hello ");
registerDict("en2", { ui: { x: "A {constructor} B {toString} C {n}" }, assets: {}, kw: {}, legal: {} });
eq("fill prototype vars empty", t("en2", "x", { n: 5 }), "A  B  C 5");

// Poisoned dict values degrade to fallback, never throw.
registerDict("xx", {
  ui: { bad: 42, hello: "XX {name}" },
  assets: { bad: [] },
  kw: { bad: null },
  legal: { bad: "nope", mixed: ["Hi {site}", 42, null] },
  content: { bad: "x", bad2: { about: 42, drivers: [] }, ok: { about: "OK", drivers: [] } },
});
noThrow("t poisoned value falls to key", () => t("xx", "bad"), "bad");
eq("assetLabel poisoned", assetLabel("xx", "bad", "Fallback"), "Fallback");
eq("kwOf poisoned", kwOf("xx", "bad"), "bad");
noThrow("legalOf poisoned", () => legalOf("xx", "bad", "X"), []);
eq("legalOf mixed filters", legalOf("xx", "mixed", "X"), ["Hi X"]);
eq("contentOf poisoned string", contentOf("xx", "bad"), undefined);
eq("contentOf poisoned about", contentOf("xx", "bad2"), undefined);
eq("contentOf ok", contentOf("xx", "ok")?.about, "OK");

registerDict("ww", { ui: { only_en: null }, assets: {}, kw: {}, legal: { terms: "nope" } });
eq("t poisoned lang value falls to en", t("ww", "only_en"), "English only");
eq("legalOf poisoned lang falls to en", legalOf("ww", "terms", "X"), ["Terms for X"]);

// Registering __proto__ / null must not pollute or break the registry.
registerDict("__proto__", { ui: { hello: "PWNED" }, assets: {}, kw: {}, legal: {} });
eq("en intact after __proto__ register", t("en", "hello", { name: "N" }), "Hello N");
eq("hasDict zz still false", hasDict("zz"), false);
registerDict("yy", null);
eq("hasDict null dict", hasDict("yy"), false);
noThrow("t null dict falls to en", () => t("yy", "only_en"), "English only");

console.log(`\ncombined129 i18n-ui: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
