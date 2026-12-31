import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Phase 15 translation review (2026-12-31): programmatic audit of the
// legal + editorial machine translation in the 95 non-en/ar dictionaries
// (35 legal paragraphs + 341 content strings = 376 keys x 95 = 35,720
// cells) plus the 14 editorial packs. Full report, sample-quality grades
// and the still-owed retranslation list live in docs/ops/legal-mt-review.md.
// These tests are ratchets: stale-token counts may only shrink.

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const dicts = {};
for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"])
  for (const f of readdirSync(new URL(dir, root)).filter((x) => x.endsWith(".json")))
    dicts[f.slice(0, -5)] = JSON.parse(read(`${dir}/${f}`));
const mt = Object.keys(dicts).filter((c) => c !== "en" && c !== "ar");
const en = dicts.en;

function leaves(obj, path = "", out = {}) {
  if (typeof obj === "string") out[path] = obj;
  else if (Array.isArray(obj)) obj.forEach((v, i) => leaves(v, `${path}[${i}]`, out));
  else for (const [k, v] of Object.entries(obj)) leaves(v, path ? `${path}.${k}` : k, out);
  return out;
}
const enLeaves = { ...leaves(en.legal, "legal"), ...leaves(en.content, "content") };
const mtLeaves = Object.fromEntries(mt.map((c) => [c, { ...leaves(dicts[c].legal, "legal"), ...leaves(dicts[c].content, "content") }]));
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join(",");

test("denominators: 97 dicts, 95 MT, 35 legal + 341 content keys", () => {
  assert.equal(Object.keys(dicts).length, 97);
  assert.equal(mt.length, 95);
  assert.equal(Object.keys(enLeaves).filter((p) => p.startsWith("legal.")).length, 35);
  assert.equal(Object.keys(enLeaves).filter((p) => p.startsWith("content.")).length, 341);
});

test("placeholders and structure parity in 35,720/35,720 MT cells", () => {
  for (const c of mt) {
    assert.deepEqual(Object.keys(mtLeaves[c]).sort(), Object.keys(enLeaves).sort(), `${c} key set`);
    for (const [p, v] of Object.entries(enLeaves)) {
      assert.ok(mtLeaves[c][p].trim(), `${c} ${p} empty`);
      assert.equal(ph(mtLeaves[c][p]), ph(v), `${c} ${p} placeholders`);
    }
  }
});

test("no prefix-attached email/domain, no untranslated December, no Monetag", () => {
  // xh/zu ku-/no- and he ב-/ל- prefixes were glued to addresses
  // (ku-support@radarprice.org), corrupting copy/autolink; fixed Phase 15.
  const prefixed = /(?:^|[\s(])(?:ku|no|ב|ל)-(?:support@radarprice\.org|world\.radarprice\.org|radarprice\.org|aboutads\.info)/;
  for (const c of mt)
    for (const [p, v] of Object.entries(mtLeaves[c])) {
      assert.ok(!prefixed.test(v), `${c} ${p} prefix-attached address`);
      assert.ok(!/\bDecember\b/.test(v), `${c} ${p} untranslated December`);
      assert.ok(!v.includes("Monetag"), `${c} ${p} names cancelled Monetag`);
    }
});

test("brand/tech invariants present wherever en has them (except baselined stale)", () => {
  const exact = ["Radar Price", "Google Analytics", "Google AdSense", "Adsterra", "Adcash",
    "HilltopAds", "localStorage", "sessionStorage", "support@radarprice.org",
    "adssettings.google.com", "aboutads.info", "x-api-key", "/v1/overview",
    "rp_consent_v1", "rp-ht-*", "PayPal", "NOWPayments"];
  for (const tok of exact) {
    const paths = Object.entries(enLeaves).filter(([, v]) => v.includes(tok)).map(([p]) => p);
    assert.ok(paths.length, `${tok} not in en legal/content`);
    for (const c of mt) for (const p of paths)
      assert.ok(mtLeaves[c][p].includes(tok), `${c} ${p} missing ${tok}`);
  }
  // Stale-paragraph ratchet: these en tokens are absent from the older MT
  // paragraphs (privacy[0]/privacy[1]/cookies[0]/cookies[2] in 95 langs).
  // Counts may only go DOWN as retranslation lands; any increase fails.
  const staleCeiling = {
    "Global Privacy Control": 190, // privacy[1] + cookies[2], 95/95 each
    "Google Funding Choices": 95, // cookies[2]
    "rp_pending_deeplink": 95, "rp-pending-deeplink": 95,
    "rp_visits": 95, "rp_review-state": 95, // cookies[0] newer keys
  };
  for (const [tok, ceiling] of Object.entries(staleCeiling)) {
    const paths = Object.entries(enLeaves).filter(([, v]) => v.includes(tok)).map(([p]) => p);
    let missing = 0;
    for (const c of mt) for (const p of paths) if (!mtLeaves[c][p].includes(tok)) missing++;
    assert.ok(missing <= ceiling, `${tok} missing in ${missing} cells > ceiling ${ceiling}`);
  }
  // Telegram is in en privacy[0]+privacy[4]; privacy[4] was retranslated
  // (95/95 present), privacy[0] is stale (0/95) — total missing ceiling 95.
  let tgMissing = 0;
  for (const c of mt) for (const p of ["legal.privacy[0]", "legal.privacy[4]"])
    if (!mtLeaves[c][p].includes("Telegram")) tgMissing++;
  assert.ok(tgMissing <= 95, `Telegram missing in ${tgMissing} cells > ceiling 95`);
});

test("identical-to-English residue is loanwords only (<=140 cells)", () => {
  const loanwords = new Set(["Staking", "Biodiesel", "Ethanol", "Electronics",
    "Diesel fuel", "Ethanol fuel", "Batteries", "Cosmetics", "Construction", "Superalloys"]);
  let identical = 0;
  for (const c of mt)
    for (const [p, v] of Object.entries(enLeaves))
      if (mtLeaves[c][p] === v) {
        identical++;
        assert.ok(loanwords.has(v), `${c} ${p} identical to English: ${v}`);
      }
  assert.ok(identical <= 140, `${identical} identical cells > 140`);
});

test("brent-oil driver mistranslation fixed in ceb/hil/ilo/mad/min/su/tt", () => {
  // Was a copy of the "global economic growth" string; now composed from
  // each dictionary's own demand/China terminology (still MT-flagged).
  for (const c of ["ceb", "hil", "ilo", "mad", "min", "su", "tt"]) {
    const driver = dicts[c].content["brent-oil"].drivers[1];
    assert.match(driver, /China|Cina|Cino|Кытай/, `${c} brent driver: ${driver}`);
  }
});

test("editorial packs: 14 langs x 7 views, placeholders/numbers/attribution intact", () => {
  const mod = read("web/src/lib/editorial-top8.ts");
  const langs = ["es", "fr", "de", "pt", "hi", "tr", "ru", "id", "zh", "ja", "ko", "vi", "th", "it"];
  const allowed = new Set(["{cn}", "{cur}", "{a}", "{u}", "{up}", "{down}", "{priced}"]);
  for (const lang of langs) {
    const pack = mod.split(new RegExp(`^  ${lang}: \\{`, "m"))[1].split(/^  [a-z-]+: \{/m)[0];
    for (const view of ["home", "rates", "calc", "compare", "markets", "tail", "alert"])
      assert.ok(pack.includes(`${view}: { head:`), `${lang}.${view} missing`);
    for (const m of pack.matchAll(/\{\w+\}/g))
      assert.ok(allowed.has(m[0]), `${lang} unknown placeholder ${m[0]}`);
    // Source attribution closes every one of the 7 pieces.
    assert.equal((pack.match(/Radar[ -]Price/g) || []).length, 7, `${lang} attribution count`);
    assert.ok(pack.includes("215") && pack.includes("97"), `${lang} home coverage figures`);
    assert.ok(pack.includes("875"), `${lang} calc karat figure`);
  }
});
