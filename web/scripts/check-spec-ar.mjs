// Guard: Arabic asset pages must not show English spec values.
// The spec labels are dictionary-localized, but venue/hours VALUES in
// src/data/specs.ts are English strings; AssetPage.astro arabizes them at
// render time (SPEC_HOURS_AR / SPEC_VENUE_AR, lang === "ar" only).
// Invariants enforced here (text-level, no build needed):
//   1. Every VENUE_HOURS key in specs.ts has a SPEC_HOURS_AR entry whose
//      value actually contains Arabic script.
//   2. Every venue string used by >= 10 specs has an exact SPEC_VENUE_AR
//      entry (generic/high-frequency venues can never regress to English
//      on Arabic pages; proper-name long-tail strings stay as recorded).
//   3. The render actually uses {specVenue} / {specHours}, not the raw
//      English values.
// SPEC_AR_ROOT overrides the web/ root (used by the negative test).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.SPEC_AR_ROOT || join(dirname(fileURLToPath(import.meta.url)), "..");
const specs = readFileSync(join(root, "src/data/specs.ts"), "utf8");
const page = readFileSync(join(root, "src/components/AssetPage.astro"), "utf8");

const fail = [];
const block = (src, name) => {
  const i = src.indexOf(name);
  if (i < 0) return null;
  const j = src.indexOf("\n};", i);
  return j < 0 ? null : src.slice(i, j);
};
const entries = (b) =>
  b == null
    ? []
    : [...b.matchAll(/^\s*(?:"([^"]+)"|([A-Za-z_$][\w$]*)):\s*"([^"]*)"/gm)].map((m) => [m[1] ?? m[2], m[3]]);

const hoursEn = entries(block(specs, "VENUE_HOURS"));
const hoursAr = new Map(entries(block(page, "SPEC_HOURS_AR")));
const venueAr = new Map(entries(block(page, "SPEC_VENUE_AR")));
if (!hoursEn.length) fail.push("VENUE_HOURS not found in specs.ts");
if (!hoursAr.size) fail.push("SPEC_HOURS_AR not found in AssetPage.astro");
if (!venueAr.size) fail.push("SPEC_VENUE_AR not found in AssetPage.astro");

for (const [key] of hoursEn) {
  const ar = hoursAr.get(key);
  if (!ar) fail.push(`hours key "${key}" has no Arabic value`);
  else if (!/[؀-ۿ]/.test(ar)) fail.push(`hours key "${key}" Arabic value has no Arabic script: ${ar}`);
}

const venueCounts = new Map();
for (const m of specs.matchAll(/"venue":\s*"([^"]+)"/g))
  venueCounts.set(m[1], (venueCounts.get(m[1]) || 0) + 1);
for (const [venue, n] of venueCounts)
  if (n >= 10 && !venueAr.has(venue))
    fail.push(`venue "${venue}" used by ${n} specs has no Arabic value`);
// 0325: hours values were script-checked but venue values were not — an
// English copy-paste into SPEC_VENUE_AR passed; and a specs.ts with no
// venue strings at all made the venue census 0/0 (vacuous).
for (const [venue, ar] of venueAr)
  if (!/[\u0600-\u06FF]/.test(ar)) fail.push(`venue "${venue}" Arabic value has no Arabic script: ${ar}`);
if (!venueCounts.size) fail.push("no venue strings found in specs.ts — venue gate not exercised");

if (!page.includes("{specVenue}")) fail.push("AssetPage.astro does not render {specVenue}");
if (!page.includes("{specHours}")) fail.push("AssetPage.astro does not render {specHours}");
if (page.includes("<td>{spec.venue}</td>")) fail.push("AssetPage.astro still renders raw {spec.venue}");

if (fail.length) {
  console.error("check-spec-ar FAILED:\n- " + fail.join("\n- "));
  process.exit(1);
}
const covered = [...venueCounts].filter(([v]) => venueAr.has(v)).reduce((s, [, n]) => s + n, 0);
const total = [...venueCounts.values()].reduce((s, n) => s + n, 0);
console.log(
  `check-spec-ar ok: ${hoursEn.length}/${hoursEn.length} hours keys arabized, venue arabized for ${covered}/${total} specs`
);
