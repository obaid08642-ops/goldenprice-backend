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
const siteEnv = process.env.SITE || "https://radarprice.org";
let siteUrl;
try { siteUrl = new URL(siteEnv); } catch { throw new Error(`SITE is not a valid URL: ${JSON.stringify(siteEnv)}`); }
if (siteUrl.protocol !== "https:" || siteUrl.pathname !== "/" || siteUrl.search || siteUrl.hash)
  throw new Error(`SITE must be an https origin with no path/query/hash, got ${JSON.stringify(siteEnv)}`);
// PageSpeed 2026-12-19 legacy-JS audit (10 KiB): Vite's default target
// transpiled widely-available syntax and injected the modulepreload
// polyfill on every page. es2022 + polyfill:false emits neither; every
// browser with modulepreload/optional-chaining already meets es2022.
export default defineConfig({
  site: siteUrl.origin,
  output: "static",
  trailingSlash: "always",
  build: { inlineStylesheets: "always" }, // PageSpeed 2026-12-19 render-blocking CSS (13.2 KiB/150 ms): the one global stylesheet inlines into every page; HTML grows ~13 KiB brotli but first paint needs no CSS round-trip on slow 4G
  vite: { build: { sourcemap: false, target: "es2023", cssTarget: "es2022", modulePreload: { polyfill: false } }, define: { __BUILD_SET__: JSON.stringify(buildSet === "world" ? "world" : "main") }, server: { fs: { allow: [".."] } } }, // the asset catalog lives one level up (../catalog.js)
});
