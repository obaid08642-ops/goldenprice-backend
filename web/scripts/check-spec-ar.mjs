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
const fail = [];
const read = (p) => {
  try { return readFileSync(join(root, p), "utf8"); }
  catch { fail.push(`${p} is unreadable`); return ""; }
};
const specs = read("src/data/specs.ts");
const page = read("src/components/AssetPage.astro");

// Anchor to the const definition: a comment merely mentioning the table
// before it must not be read as the table. Entries may use either quote
// style; a single-quoted surface used to be invisible to this guard.
const block = (src, name) => {
  const m = src.match(new RegExp(`(?:export\\s+)?const\\s+${name}\\b[^=]*=\\s*\\{`));
  if (!m) return null;
  const j = src.indexOf("\n};", m.index);
  return j < 0 ? null : src.slice(m.index, j);
};
const entries = (b) =>
  b == null
    ? []
    : [...b.matchAll(/^\s*(?:"([^"]+)"|'([^']+)'|([A-Za-z_$][\w$]*)):\s*(?:"([^"]*)"|'([^']*)')/gm)]
        .map((m) => [m[1] ?? m[2] ?? m[3], m[4] ?? m[5]]);
// Duplicate keys silently overwrite in a Map (a later Arabic entry masked
// an earlier English one), so census the raw entries before mapping.
const table = (src, name, where) => {
  const list = entries(block(src, name));
  const seen = new Set();
  for (const [key] of list) {
    if (seen.has(key)) fail.push(`${name} has duplicate key "${key}"`);
    seen.add(key);
  }
  if (!list.length) fail.push(`${name} not found in ${where}`);
  return list;
};

const hoursEn = table(specs, "VENUE_HOURS", "specs.ts");
const hoursArList = table(page, "SPEC_HOURS_AR", "AssetPage.astro");
const venueArList = table(page, "SPEC_VENUE_AR", "AssetPage.astro");
const hoursAr = new Map(hoursArList);
const venueAr = new Map(venueArList);
// A token Arabic letter padded into an English value is not arabized:
// hours values carry a full Arabic phrase, venue values at least a word
// (proper-name venues like "CME أو ICE" stay legitimate).
const arabicLetters = (s) => (s.match(/[\u0600-\u06FF]/g) || []).length;

for (const [key] of hoursEn) {
  const ar = hoursAr.get(key);
  if (!ar) fail.push(`hours key "${key}" has no Arabic value`);
  else if (arabicLetters(ar) < 4) fail.push(`hours key "${key}" Arabic value is not an Arabic phrase: ${ar}`);
}
// Stale entries point at nothing and can mask a typo'd key.
const hoursKeys = new Set(hoursEn.map(([k]) => k));
for (const [key] of hoursArList)
  if (!hoursKeys.has(key)) fail.push(`SPEC_HOURS_AR key "${key}" has no VENUE_HOURS entry (stale)`);

const venueCounts = new Map();
for (const m of specs.matchAll(/(?:"venue"|'venue'|\bvenue)\s*:\s*(?:"([^"]+)"|'([^']+)')/g)) {
  const venue = m[1] ?? m[2];
  venueCounts.set(venue, (venueCounts.get(venue) || 0) + 1);
}
for (const [venue, n] of venueCounts)
  if (n >= 10 && !venueAr.has(venue))
    fail.push(`venue "${venue}" used by ${n} specs has no Arabic value`);
// 0325: hours values were script-checked but venue values were not — an
// English copy-paste into SPEC_VENUE_AR passed; and a specs.ts with no
// venue strings at all made the venue census 0/0 (vacuous).
for (const [venue, ar] of venueArList) {
  if (arabicLetters(ar) < 2) fail.push(`venue "${venue}" Arabic value is not an Arabic word: ${ar}`);
  if (!venueCounts.has(venue)) fail.push(`SPEC_VENUE_AR key "${venue}" is used by no spec (stale)`);
}
if (!venueCounts.size) fail.push("no venue strings found in specs.ts — venue gate not exercised");

// Render checks belong to the template (after the frontmatter fence), with
// comments stripped: {specVenue} inside a comment renders nothing, and the
// frontmatter definitions legitimately read spec.venue/spec.hours. Raw
// English values must not render in any spacing.
const fence = page.indexOf("\n---", 3);
const template = (fence < 0 ? page : page.slice(fence + 4))
  .replace(/<!--[\s\S]*?-->/g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
if (!template.includes("{specVenue}")) fail.push("AssetPage.astro does not render {specVenue}");
if (!template.includes("{specHours}")) fail.push("AssetPage.astro does not render {specHours}");
if (/\{\s*spec\s*\.\s*(?:venue|hours)\s*\}/.test(template))
  fail.push("AssetPage.astro still renders a raw spec.venue/spec.hours value");
if (/\{\s*VENUE_HOURS\s*\[/.test(template))
  fail.push("AssetPage.astro still renders raw VENUE_HOURS values");

if (fail.length) {
  console.error("check-spec-ar FAILED:\n- " + fail.join("\n- "));
  process.exit(1);
}
const covered = [...venueCounts].filter(([v]) => venueAr.has(v)).reduce((s, [, n]) => s + n, 0);
const total = [...venueCounts.values()].reduce((s, n) => s + n, 0);
console.log(
  `check-spec-ar ok: ${hoursEn.length}/${hoursEn.length} hours keys arabized, venue arabized for ${covered}/${total} specs`
);
