// docs-truth: docs/app-build.md + docs/env.md must not state proven-stale
// facts. Where the source of truth is present in the tree (full repo), the
// expected value is derived from it; in a docs-only slice the pinned value
// (verified against main 5575413b) is asserted instead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const maybe = (p) => (existsSync(path.join(root, p)) ? read(p) : null);

const appBuild = read("docs/app-build.md");
const env = read("docs/env.md");

test("app-build: Capacitor major matches app/package.json (7, not 6)", () => {
  const pkg = maybe("app/package.json");
  const major = pkg
    ? JSON.parse(pkg).dependencies["@capacitor/core"].match(/\d+/)[0]
    : "7";
  assert.match(appBuild, new RegExp(`Capacitor ${major} project config`));
  assert.doesNotMatch(appBuild, /Capacitor 6 project config/);
});

test("app-build: manifest is the per-host endpoint, not a static public file", () => {
  if (existsSync(path.join(root, "web/src/pages/manifest.webmanifest.ts"))) {
    assert.equal(
      existsSync(path.join(root, "web/public/manifest.webmanifest")),
      false,
      "static manifest reappeared; update docs + this test together",
    );
  }
  assert.match(appBuild, /web\/src\/pages\/manifest\.webmanifest\.ts/);
  assert.doesNotMatch(appBuild, /PWA: `web\/public\/manifest\.webmanifest`/);
});

test("app-build: offline shell is precached as /offline, not /offline.html", () => {
  const sw = maybe("web/public/sw.js");
  if (sw) assert.match(sw, /"\/offline"/);
  assert.match(appBuild, /precaches the offline shell as `\/offline`/);
});

test("app-build: store description counts match languages.ts/countries.ts", () => {
  const langs = maybe("web/src/data/languages.ts");
  let langCount = 97;
  if (langs) {
    const codes = [...langs.matchAll(/code: "([^"]+)"/g)].map((m) => m[1]);
    langCount = new Set(codes).size;
  }
  const countries = maybe("web/src/data/countries.ts");
  const countryCount = countries
    ? (countries.match(/^\s*\{ code: "[A-Z]{2}"/gm) || []).length
    : 215;
  assert.match(
    appBuild,
    new RegExp(`for ${countryCount} countries in ${langCount} languages`),
  );
  assert.doesNotMatch(appBuild, /40\+ languages/);
});

test("app-build: privacy store URL is absolute and the route exists", () => {
  const legal = maybe("web/src/pages/[lang]/[legal].astro");
  if (legal) assert.match(legal, /"privacy"/);
  assert.match(appBuild, /https:\/\/radarprice\.org\/en\/privacy\//);
});

test("app-build: appId already published on Play; no 'change before submission'", () => {
  assert.doesNotMatch(appBuild, /change before first\s+submission/);
  assert.match(appBuild, /already published on Google\s+Play/);
  assert.doesNotMatch(appBuild, /answer: no data collected by the app shell/);
});

test("app-build: CI exists (validate.yml), not an owner proposal", () => {
  assert.doesNotMatch(appBuild, /CI proposal \(for the owner to add\)/);
  assert.match(appBuild, /\.github\/workflows\/validate\.yml/);
});

test("env: DATABASE_URL is provider-conditional (Neon today, Prisma pooled after switch)", () => {
  assert.doesNotMatch(env, /\| Neon Postgres connection string;/);
  assert.match(env, /Neon today; the Prisma pooled URL after the owner switch/);
  assert.doesNotMatch(env, /## Backup and restore \(owner steps, Neon console\)/);
  assert.match(env, /After the owner switch to Prisma Postgres/);
});

test("env: every env var read by backend code is documented", () => {
  const required = [
    "PRISMA_DIRECT_URL", "DB_EGRESS_SAVER",
    "CF_ACCOUNT_ID", "CF_API_TOKEN", "CF_KV_NAMESPACE_ID",
    "CF_R2_BUCKET", "VIDEO_PUBLIC_BASE_URL",
    "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT",
    "TELEGRAM_CHANNEL_ID", "EMBED_BADGES_ENABLED",
  ];
  // When the code is present, prove each name is really read there.
  const code = ["server.js", "db-migrate.js", "video-storage.js", "db-cadence.js"]
    .map(maybe).filter(Boolean).join("\n");
  for (const name of required) {
    assert.match(env, new RegExp("`" + name + "`"), `${name} undocumented`);
    if (code) assert.match(code, new RegExp(name), `${name} not in code`);
  }
});
