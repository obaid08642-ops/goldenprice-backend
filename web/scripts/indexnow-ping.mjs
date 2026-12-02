// IndexNow submission — runs at the end of the production build ONLY
// (Cloudflare Pages sets CF_PAGES=1; set INDEXNOW_PING=1 to force, INDEXNOW_DRY=1
// to parse-and-count without sending). Local and CI validate builds skip it.
// It reads every URL out of the built sitemap files in dist/ and submits them
// to api.indexnow.org, which fans out to Bing, Yandex, Seznam and Naver.
// Any failure is logged and swallowed: a ping must never fail a deploy.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const HOST = "radarprice.org";
const KEY = "cc72db7c745869304ac458adaa9a9b24";
const DRY = process.env.INDEXNOW_DRY === "1";
const ARMED = process.env.CF_PAGES === "1" || process.env.INDEXNOW_PING === "1";

if (!ARMED && !DRY) {
  console.log("[indexnow] skipped (not a production build)");
  process.exit(0);
}

try {
  const dist = join(process.cwd(), "dist");
  const files = readdirSync(dist).filter((f) => /^sitemap(-[a-z-]+)?\.xml$/.test(f) && f !== "sitemap.xml");
  const urls = new Set();
  for (const f of files) {
    const xml = readFileSync(join(dist, f), "utf8");
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.add(m[1]);
  }
  const list = [...urls].filter((u) => u.startsWith(`https://${HOST}/`));
  console.log(`[indexnow] ${list.length} URLs from ${files.length} sitemap files`);
  if (DRY) {
    console.log("[indexnow] dry run — nothing submitted");
    process.exit(0);
  }
  if (!existsSync(join(dist, `${KEY}.txt`))) {
    console.log("[indexnow] key file missing from dist — aborting ping");
    process.exit(0);
  }
  const BATCH = 9000;
  for (let i = 0; i < list.length; i += BATCH) {
    const body = {
      host: HOST,
      key: KEY,
      keyLocation: `https://${HOST}/${KEY}.txt`,
      urlList: list.slice(i, i + BATCH),
    };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch("https://api.indexnow.org/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
      console.log(`[indexnow] batch ${i / BATCH + 1}: HTTP ${r.status} (${body.urlList.length} URLs)`);
    } finally {
      clearTimeout(timer);
    }
  }
} catch (e) {
  console.log("[indexnow] ping failed (deploy unaffected):", e?.message || e);
}
process.exit(0);
