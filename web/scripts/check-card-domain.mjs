// Regression guard (owner report 2026-12-05): og:image / twitter:image must
// NEVER point at the backend origin — shares must show the site domain.
// Scans the built HTML and fails the build if any card meta leaks it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const dist = new URL("../dist", import.meta.url).pathname;
const bad = [];
(function walk(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".html")) {
      const h = readFileSync(p, "utf8");
      if (/(og:image|twitter:image)" content="https:\/\/goldenprice-backend/.test(h)) bad.push(p);
    }
  }
})(dist);
if (bad.length) { console.error("check-card-domain: backend domain leaked into share cards:\n" + bad.slice(0, 5).join("\n")); process.exit(1); }
console.log("check-card-domain: OK (all share cards on the site domain)");
