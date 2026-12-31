import { test } from "node:test";
import assert from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
// Pin check-a11y td-has-header at source: every body-row template in
// web/src must start with <th scope="row"> (colspan loading rows exempt),
// so a new table cannot fail the Cloudflare postbuild guard again.
function walk(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(astro|ts)$/.test(n) ? [p] : [];
  });
}
test("no table body row template starts with td (sitewide)", () => {
  const bad = [];
  for (const p of walk("web/src")) {
    const s = readFileSync(p, "utf8");
    for (const m of s.matchAll(/<tr\b[^>]*>\s*<(td|th)\b([^>]*)>/g)) {
      if (m[1] === "td" && !/colspan/.test(m[2])) bad.push(`${p}:${s.slice(0, m.index).split("\n").length}`);
      if (m[1] === "th" && !/scope\s*=\s*["'](row|col)["']/.test(m[2]) && !/scope=/.test(m[2])) bad.push(`${p} th-no-scope`);
    }
  }
  assert.deepEqual(bad, []);
});
