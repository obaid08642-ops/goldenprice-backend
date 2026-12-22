import { defineConfig } from "astro/config";
// SITE is the production domain (set it in Cloudflare Pages env vars once the domain is chosen).
// BUILD_SET selects the language set at build time: "world" builds the
// world.radarprice.org variant (English + reserve/new languages, see
// src/data/languages.ts); anything else builds the main radarprice.org set.
// It is injected as a compile-time constant so server and client bundles agree.
// Fail loud on a malformed deploy env instead of silently shipping the
// wrong catalogue: a BUILD_SET typo ("World") used to build the main set
// onto the world host, and a SITE without scheme/path-free origin breaks
// every canonical, hreflang, sitemap and robots URL the build emits.
const buildSet = process.env.BUILD_SET;
if (buildSet !== undefined && buildSet !== "" && buildSet !== "main" && buildSet !== "world")
  throw new Error(`BUILD_SET must be "main" or "world", got ${JSON.stringify(buildSet)}`);
// 0163: Astro.site is the build-host origin stamped into og:image and
// altHref (Base.astro/AssetPage/index.astro), so a SITE naming one of
// the two production hosts must agree with BUILD_SET: the default
// follows the build set (world used to default to the apex and
// silently ship apex og URLs), and an explicit SITE naming the other
// production host — or carrying credentials, which origin stripping
// would silently drop — fails loud like the checks above. A
// non-production host is allowed as-is: CI validate builds with
// SITE=https://example.com (BUILD_SET unset) for the page-budget
// check, and preview builds likewise use their own host; neither
// ships production og URLs, so neither must trip this guard.
const expectedSite = buildSet === "world" ? "https://world.radarprice.org" : "https://radarprice.org";
const siteEnv = process.env.SITE || expectedSite;
let siteUrl;
try { siteUrl = new URL(siteEnv); } catch { throw new Error(`SITE is not a valid URL: ${JSON.stringify(siteEnv)}`); }
if (siteUrl.protocol !== "https:" || siteUrl.pathname !== "/" || siteUrl.search || siteUrl.hash || siteUrl.username || siteUrl.password)
  throw new Error(`SITE must be an https origin with no path/query/hash/credentials, got ${JSON.stringify(siteEnv)}`);
if ((siteUrl.hostname === "radarprice.org" || siteUrl.hostname === "world.radarprice.org") && siteUrl.origin !== expectedSite)
  throw new Error(`SITE ${JSON.stringify(siteEnv)} disagrees with BUILD_SET ${JSON.stringify(buildSet ?? "main")} (expected ${expectedSite})`);
// PageSpeed 2026-12-19 legacy-JS audit (10 KiB): Vite's default target
// transpiled widely-available syntax and injected the modulepreload
// polyfill on every page. es2022 + polyfill:false emits neither; every
// browser with modulepreload/optional-chaining already meets es2022.
export default defineConfig({
  site: siteUrl.origin,
  output: "static",
  trailingSlash: "always",
  build: { inlineStylesheets: "always" },
  vite: { build: { sourcemap: false, target: "es2023", cssTarget: "es2022", modulePreload: { polyfill: false } }, define: { __BUILD_SET__: JSON.stringify(buildSet === "world" ? "world" : "main") }, server: { fs: { allow: [".."] } } }, // the asset catalog lives one level up (../catalog.js)
});
