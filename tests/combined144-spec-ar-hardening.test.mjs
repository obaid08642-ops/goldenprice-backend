// Combined 144: check-spec-ar structural hardening. Poisoned shapes must
// FAIL cleanly (never a bypassed pass, never an uncaught stack); the normal
// arabized spec surface passes unchanged, in either quote style.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("../web/scripts/check-spec-ar.mjs", import.meta.url));
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL", name, extra); } };

const specsOk = () => [
  'export const VENUE_HOURS: Record<string, string> = {',
  '  lme: "Mon-Fri London",',
  '  cme: "Sun-Fri ET",',
  '};',
  ...Array(10).fill('const s = { "venue": "US market" };'),
  'const t = { "venue": "Local bourse" };',
].join("\n");
const pageOk = () => [
  "---",
  "const SPEC_HOURS_AR: Record<string, string> = {",
  '  lme: "الاثنين إلى الجمعة بتوقيت لندن",',
  '  cme: "الأحد إلى الجمعة بتوقيت شرق أمريكا",',
  "};",
  "const SPEC_VENUE_AR: Record<string, string> = {",
  '  "US market": "السوق الأمريكية",',
  "};",
  "const specVenue = SPEC_VENUE_AR[spec.venue] ?? spec.venue;",
  "const specHours = SPEC_HOURS_AR[spec.hours] ?? VENUE_HOURS[spec.hours];",
  "---",
  "<td>{specVenue}</td><td>{specHours}</td>",
].join("\n");

function run(specs, page) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "specar144-"));
  fs.mkdirSync(path.join(dir, "src/data"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src/components"), { recursive: true });
  if (specs != null) fs.writeFileSync(path.join(dir, "src/data/specs.ts"), specs);
  if (page != null) fs.writeFileSync(path.join(dir, "src/components/AssetPage.astro"), page);
  const r = spawnSync(process.execPath, [guard], {
    encoding: "utf8", env: { ...process.env, SPEC_AR_ROOT: dir },
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
const cleanFail = (name, specs, page) => {
  const r = run(specs, page);
  ok(name + " fails", r.status === 1, `status=${r.status} out=${r.out.slice(0, 200)}`);
  ok(name + " no stack", !/TypeError|SyntaxError|ENOENT|at .*check-spec-ar/.test(r.out), r.out.slice(0, 200));
};

// Normal path unchanged, either quote style.
{ const r = run(specsOk(), pageOk()); ok("normal passes", r.status === 0 && /check-spec-ar ok/.test(r.out), r.out); }
{ const s = specsOk().replaceAll('"venue": "US market"', "'venue': 'US market'");
  const p = pageOk().replace('"US market": "السوق الأمريكية"', "'US market': 'السوق الأمريكية'");
  const r = run(s, p); ok("single-quoted surface passes", r.status === 0, r.out); }
{ const p = pageOk().replace('"السوق الأمريكية"', '"CME أو ICE"');
  const r = run(specsOk(), p); ok("proper-name venue passes", r.status === 0, r.out); }

// Unreadable inputs: clean FAIL, no stack.
cleanFail("missing specs", null, pageOk());
cleanFail("missing page", specsOk(), null);

// Duplicate keys: a later Arabic entry must not mask an earlier English one.
cleanFail("duplicate hoursEn key", specsOk().replace('  cme: "Sun-Fri ET",', '  cme: "Sun-Fri ET",\n  lme: "Mon-Fri London again",'), pageOk());
cleanFail("duplicate hoursAr key", specsOk(), pageOk().replace('  lme: "الاثنين إلى الجمعة بتوقيت لندن",', '  lme: "Mon-Fri London",\n  lme: "الاثنين إلى الجمعة بتوقيت لندن",'));
cleanFail("duplicate venueAr key", specsOk(), pageOk().replace('  "US market": "السوق الأمريكية",', '  "US market": "US market",\n  "US market": "السوق الأمريكية",'));

// Stale entries pointing at nothing.
cleanFail("stale hoursAr key", specsOk(), pageOk().replace('  cme: "الأحد إلى الجمعة بتوقيت شرق أمريكا",', '  cme: "الأحد إلى الجمعة بتوقيت شرق أمريكا",\n  ghost: "بورصة وهمية لا وجود لها",'));
cleanFail("stale venueAr key", specsOk(), pageOk().replace('  "US market": "السوق الأمريكية",', '  "US market": "السوق الأمريكية",\n  "Ghost venue": "بورصة وهمية",'));

// Census must see single-quoted venue strings (the >=10 gate).
cleanFail("single-quoted venue census", specsOk().replaceAll('"venue": "US market"', "'venue': 'US market'"), pageOk().replace('  "US market": "السوق الأمريكية",', '  "Local bourse": "البورصة المحلية",'));

// A token Arabic letter padded into English is not an arabized value.
cleanFail("hours token arabic", specsOk(), pageOk().replace('"الاثنين إلى الجمعة بتوقيت لندن"', '"Mon-Fri London ل"'));
cleanFail("venue token arabic", specsOk(), pageOk().replace('"السوق الأمريكية"', '"US market س"'));

// Raw English values rendered in the template, any spacing.
cleanFail("raw venue spaced", specsOk(), pageOk().replace("<td>{specVenue}</td>", "<td>{ spec.venue }</td><td>{specVenue}</td>"));
cleanFail("raw hours", specsOk(), pageOk().replace("<td>{specHours}</td>", "<td>{spec.hours}</td><td>{specHours}</td>"));
cleanFail("raw venue hours table", specsOk(), pageOk().replace("<td>{specHours}</td>", "<td>{VENUE_HOURS[spec.hours]}</td><td>{specHours}</td>"));
// {specVenue} only inside a template comment does not render anything.
cleanFail("specVenue in comment only", specsOk(), pageOk().replace("<td>{specVenue}</td>", "<!-- {specVenue} -->"));

// A comment mentioning the table before its definition must not be read as it.
cleanFail("comment block shadow", specsOk(),
  ["// SPEC_HOURS_AR = {", '  lme: "الاثنين إلى الجمعة بتوقيت لندن",', '  cme: "الأحد إلى الجمعة بتوقيت شرق أمريكا",', "};",
   pageOk().replace('  cme: "الأحد إلى الجمعة بتوقيت شرق أمريكا",\n', "")].join("\n"));

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
