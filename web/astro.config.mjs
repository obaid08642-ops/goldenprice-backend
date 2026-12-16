import { defineConfig } from "astro/config";
// SITE is the production domain (set it in Cloudflare Pages env vars once the domain is chosen).
// BUILD_SET selects the language set at build time: "world" builds the
// world.radarprice.org variant (English + reserve/new languages, see
// src/data/languages.ts); anything else builds the main radarprice.org set.
// It is injected as a compile-time constant so server and client bundles agree.
export default defineConfig({
  site: process.env.SITE || "https://radarprice.org",
  output: "static",
  trailingSlash: "always",
  build: { inlineStylesheets: "auto" },
  vite: { build: { sourcemap: false }, define: { __BUILD_SET__: JSON.stringify(process.env.BUILD_SET === "world" ? "world" : "main") }, server: { fs: { allow: [".."] } } }, // the asset catalog lives one level up (../catalog.js)
});
