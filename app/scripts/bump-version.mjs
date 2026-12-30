// Version bump automation for store releases.
//   node scripts/bump-version.mjs patch|minor|major [--dry-run] [--notes "en text" --notes-ar "ar text"]
// Bumps app/package.json version, derives Android versionCode and iOS
// build number deterministically, patches generated native projects when
// present (app/android, app/ios are generated, not committed), and
// prepends an entry to app/CHANGELOG.md. Refuses non-increasing codes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function bumpSemver(version, kind) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version).trim());
  if (!m) throw new Error(`not a semver version: ${version}`);
  let [major, minor, patch] = m.slice(1).map(Number);
  if (kind === "major") { major += 1; minor = 0; patch = 0; }
  else if (kind === "minor") { minor += 1; patch = 0; }
  else if (kind === "patch") { patch += 1; }
  else throw new Error(`kind must be major|minor|patch, got ${kind}`);
  return `${major}.${minor}.${patch}`;
}

// Monotonic for any semver sequence bumped by bumpSemver (minor/patch <100).
export function versionCode(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (minor > 99 || patch > 99) throw new Error("minor/patch >=100 breaks versionCode scheme");
  return major * 10000 + minor * 100 + patch;
}
export const iosBuild = (version) => String(versionCode(version));

export function patchGradle(src, version) {
  const code = versionCode(version);
  let out = String(src);
  if (!/versionCode\s+\d+/.test(out) || !/versionName\s+"[^"]*"/.test(out))
    throw new Error("build.gradle: versionCode/versionName not found");
  out = out.replace(/versionCode\s+\d+/, `versionCode ${code}`);
  out = out.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
  return out;
}

export function patchPbxproj(src, version) {
  let out = String(src);
  if (!/MARKETING_VERSION = [^;]+;/.test(out) || !/CURRENT_PROJECT_VERSION = [^;]+;/.test(out))
    throw new Error("project.pbxproj: MARKETING_VERSION/CURRENT_PROJECT_VERSION not found");
  out = out.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
  out = out.replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${iosBuild(version)};`);
  return out;
}

export function changelogEntry(version, date, notesEn, notesAr) {
  return `## ${version} (${date})\n\n- EN: ${notesEn || "Bug fixes and performance improvements."}\n- AR: ${notesAr || "إصلاحات وتحسينات في الأداء."}\n`;
}

function main(argv) {
  const kind = argv[2];
  const dry = argv.includes("--dry-run");
  const arg = (name) => { const i = argv.indexOf(name); return i === -1 ? "" : argv[i + 1] || ""; };
  const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
  const pkgPath = join(appDir, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const next = bumpSemver(pkg.version, kind);
  if (versionCode(next) <= versionCode(pkg.version)) throw new Error("versionCode would not increase");
  const date = new Date().toISOString().slice(0, 10);
  const entry = changelogEntry(next, date, arg("--notes"), arg("--notes-ar"));
  console.log(`${pkg.version} -> ${next}  versionCode/build ${versionCode(next)}${dry ? "  (dry-run)" : ""}`);
  console.log(entry);
  if (dry) return;
  pkg.version = next;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  const gradle = join(appDir, "android/app/build.gradle");
  if (existsSync(gradle)) { writeFileSync(gradle, patchGradle(readFileSync(gradle, "utf8"), next)); console.log("patched android/app/build.gradle"); }
  else console.log("skip android (not generated yet; run cap add android then re-run patch via apply-native flow)");
  const pbx = join(appDir, "ios/App/App.xcodeproj/project.pbxproj");
  if (existsSync(pbx)) { writeFileSync(pbx, patchPbxproj(readFileSync(pbx, "utf8"), next)); console.log("patched ios project.pbxproj"); }
  else console.log("skip ios (not generated yet)");
  const clPath = join(appDir, "CHANGELOG.md");
  const prev = existsSync(clPath) ? readFileSync(clPath, "utf8") : "# Radar Price app changelog\n\n";
  const head = "# Radar Price app changelog\n\n";
  writeFileSync(clPath, head + entry + "\n" + prev.replace(head, ""));
  console.log("updated CHANGELOG.md");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv);
