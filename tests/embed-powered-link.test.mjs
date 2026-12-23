// Embed legacy card: the "Powered by Radar Price" link must never be
// a dead "#". The route defaulted SITE_URL to "#" while every other
// surface in server.js defaults to https://radarprice.org, and
// SITE_URL is unset on the backend, so the live card on both hosts
// shipped <a href="#"> — a dead backlink in every third-party embed.
// The card document also shipped <html> with no lang although its
// content is always English.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverPath = process.env.EMBED_SERVER_PATH || path.join(here, "..", "server.js");
const src = fs.readFileSync(serverPath, "utf8");

let passed = 0, failed = 0;
const ok = (name, cond) => {
  if (cond) { passed++; } else { failed++; console.error(`FAIL ${name}`); }
};

// 1: no dead SITE_URL default anywhere in the backend.
ok("no SITE_URL # default", !/SITE_URL\s*\|\|\s*"#"/.test(src));

// 2: every SITE_URL default is the canonical site origin.
const defaults = [...src.matchAll(/SITE_URL\s*\|\|\s*"([^"]*)"/g)].map((m) => m[1]);
ok("SITE_URL defaults present", defaults.length >= 5);
ok("SITE_URL defaults canonical", defaults.every((d) => d === "https://radarprice.org"));

// 3: the legacy embed card renders the powered-by link from that site
// value (not a literal fragment) and declares its language.
const route = src.slice(src.indexOf('app.get("/embed/:symbol"'));
ok("embed route found", route.length > 0);
ok("powered link uses site", route.includes('<a href="${esc(site)}" target="_blank" rel="noopener">Powered by Radar Price</a>'));
ok("embed html lang en", route.includes('<!doctype html><html lang="en">'));

console.log(`embed-powered-link: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
console.log("embed-powered-link OK");
