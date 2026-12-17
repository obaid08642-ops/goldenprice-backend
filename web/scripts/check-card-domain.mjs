// Regression guard (owner report 2026-12-05): og:image / twitter:image must
// NEVER point at the backend origin — shares must show the site domain.
// Scans the built HTML and fails the build if any card meta leaks it.
//
// The old scan was one regex requiring the exact byte shape
//   og:image" content="https://goldenprice-backend
// so a swapped attribute order, single quotes, an extra attribute between
// property and content, http://, a protocol-relative URL, or the
// og:image:url / twitter:image:src variants all leaked past it. Meta tags
// are now parsed attribute-by-attribute in any order/quoting, and the walk
// follows symlinked directories (Dirent.isDirectory() is false for them,
// so a symlinked dist subtree was never scanned) with a realpath set
// against cycles and double scans.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
const dist = process.argv[2] || new URL("../dist", import.meta.url).pathname;
// 0320: vacuous-pass refusal (the datasets/cities/a11y/filecount pattern) —
// a missing/empty dist used to scan zero pages and print OK, so the one
// guard standing between share cards and the backend origin could be
// silently unexercised by a wrong working directory or an empty build.
if (!existsSync(dist)) { console.error(`check-card-domain: no dist at ${dist} — build first`); process.exit(1); }
let scanned = 0;
const CARD_PROPS = new Set(["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"]);
const attr = (tag, name) => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
};
const leaks = (html) => {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const prop = (attr(m[0], "property") || attr(m[0], "name") || "").toLowerCase();
    if (!CARD_PROPS.has(prop)) continue;
    const content = attr(m[0], "content") || "";
    if (/^(?:https?:)?\/\/[^/]*goldenprice-backend/i.test(content.trim())) return true;
  }
  return false;
};
const bad = [];
const seen = new Set();
(function walk(d) {
  let real;
  try { real = realpathSync(d); } catch { return; }
  if (seen.has(real)) return;
  seen.add(real);
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    let isDir = e.isDirectory();
    if (!isDir && e.isSymbolicLink()) { try { isDir = statSync(p).isDirectory(); } catch { continue; } }
    if (isDir) walk(p);
    else if (e.name.endsWith(".html")) {
      scanned++; if (leaks(readFileSync(p, "utf8"))) bad.push(p);
    }
  }
})(dist);
if (!scanned) { console.error(`check-card-domain: no HTML pages under ${dist} — gate not exercised`); process.exit(1); }
if (bad.length) { console.error("check-card-domain: backend domain leaked into share cards:\n" + bad.slice(0, 5).join("\n")); process.exit(1); }
console.log(`check-card-domain: OK (${scanned} pages, all share cards on the site domain)`);
