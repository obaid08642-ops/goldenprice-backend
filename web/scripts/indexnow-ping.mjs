// IndexNow submission — DIFF-BASED. Runs at the end of the production build
// ONLY (Cloudflare Pages sets CF_PAGES=1; set INDEXNOW_PING=1 to force,
// INDEXNOW_DRY=1 to parse, diff and count without sending). Local and CI
// validate builds skip it.
//
// Why diff-based: resubmitting all ~19.7k sitemap URLs after every build is
// the abuse pattern that gets IndexNow keys throttled. Instead, the currently
// LIVE sitemap (the previous deployment = the previous state) is fetched from
// the site's own origin and compared with the freshly built one; only the
// delta is submitted:
//   - added:   in the new sitemap, not in the live one
//   - removed: live, but no longer in the new sitemap (IndexNow deletion signal)
//   - changed: <lastmod> genuinely differs. Since the §7.2 lastmod policy
//     (Phase 7) the generator stamps only data-derived content dates, never
//     the build date, so lastmod differences are real change signals and
//     are compared exactly. Expect ONE sitewide "changed" diff on the first
//     deployment after that policy lands (old live build stamps vs the new
//     data dates); after that, diffs track data rollovers only.
// If the live sitemap cannot be fetched, NOTHING is submitted and the reason
// is logged — never fall back to a bulk send. Any failure is swallowed: a
// ping must never fail a deploy.
//
// Proof (audit 2026-12-20): the build log is the only submission record, so
// it must distinguish accepted from rejected. The key file's CONTENT is
// verified against KEY (existence alone let a wrong-content file 403 every
// batch silently), live <loc>s are host-filtered exactly like fresh ones
// (an unfiltered cross-host live URL became a "removed" entry submitted
// under the wrong host, which IndexNow rejects for the WHOLE batch), XML
// entities in <loc> are decoded before submission, duplicate <loc>s are
// counted instead of silently deduped by the Map, and a final summary
// line reports accepted vs rejected URLs per HTTP status. A deterministic
// self-test of the parse/filter/diff helpers runs on every invocation:
// unarmed (CI/local) a failure exits 1 as a gate; armed (production) it
// submits nothing and exits 0, preserving never-fail-a-deploy.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const HOST = process.env.BUILD_SET === "world" ? "world.radarprice.org" : "radarprice.org"; // key file ships in both builds (web/public), keyLocation is host-specific below
const ORIGIN = (process.env.INDEXNOW_ORIGIN || `https://${HOST}`).replace(/\/$/, "");
const KEY = "cc72db7c745869304ac458adaa9a9b24";
const DRY = process.env.INDEXNOW_DRY === "1";
const ARMED = process.env.CF_PAGES === "1" || process.env.INDEXNOW_PING === "1";

const parseSitemap = (xml, stats) => {
  // Map loc -> lastmod, compared exactly. The pre-§7.2 generator stamped
  // the build date on most URLs, so this parser used to blank each file's
  // modal (most common) date to suppress stamp-rollover noise. The §7.2
  // policy removed build stamps — every lastmod is now a data-derived
  // content date — so modal blanking would hide genuine data-date
  // rollovers and is gone.
  const map = new Map();
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>([^<]+)<\/loc>/)?.[1];
    if (!loc) continue;
    const url = decodeXml(loc.trim());
    if (stats && map.has(url)) stats.dupes++;
    map.set(url, m[1].match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] || "");
  }
  return map;
};

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeXml(text) {
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => XML_ENTITIES[e]);
}

// Merge parsed entries into target keeping only this host's URLs; returns
// how many cross-host entries were skipped. Applied to BOTH fresh and
// live maps — see the proof note in the header.
const mergeOwnHost = (target, parsed) => {
  let skipped = 0;
  for (const [loc, lm] of parsed) {
    if (loc.startsWith(`${ORIGIN}/`)) target.set(loc, lm);
    else skipped++;
  }
  return skipped;
};

const diffMaps = (fresh, live) => {
  const added = [], changed = [], removed = [];
  for (const [loc, lm] of fresh) {
    if (!live.has(loc)) added.push(loc);
    // Visibility fix 2026-12-23: a transition TO an empty lastmod is the
    // honesty policy dropping an unproven stamp, not a content change —
    // counting it would bulk-submit ~90% of the sitemap on that deploy,
    // the abuse pattern this diff exists to avoid. Only a proven new
    // date (both sides dated, different) counts as changed.
    else if (lm && live.get(loc) && live.get(loc) !== lm) changed.push(loc);
  }
  for (const loc of live.keys()) if (!fresh.has(loc)) removed.push(loc);
  return { added, changed, removed };
};

const keyFileOk = (content) => content.trim() === KEY;

function selfTest() {
  const stats = { dupes: 0 };
  const parsed = parseSitemap(
    `<urlset><url><loc>${ORIGIN}/a/?x=1&amp;y=2</loc><lastmod>2026-12-19</lastmod></url>` +
    `<url><loc>${ORIGIN}/a/?x=1&amp;y=2</loc><lastmod>2026-12-19</lastmod></url>` +
    `<url><loc>https://other.invalid/b/</loc></url></urlset>`, stats);
  const own = new Map();
  const skipped = mergeOwnHost(own, parsed);
  const d = diffMaps(own, new Map([[`${ORIGIN}/gone/`, "2026-12-01"]]));
  const checks = [
    ["entity decoded", own.has(`${ORIGIN}/a/?x=1&y=2`)],
    ["duplicate counted", stats.dupes === 1],
    ["cross-host skipped", skipped === 1 && own.size === 1],
    ["diff added/removed", d.added.length === 1 && d.removed.length === 1 && d.changed.length === 0],
    ["diff empty-lastmod not changed", diffMaps(new Map([[`${ORIGIN}/x/`, ""]]), new Map([[`${ORIGIN}/x/`, "2026-12-01"]])).changed.length === 0],
    ["diff dated change counts", diffMaps(new Map([[`${ORIGIN}/x/`, "2026-12-23"]]), new Map([[`${ORIGIN}/x/`, "2026-12-01"]])).changed.length === 1],
    ["key content exact", keyFileOk(` ${KEY}\n`) && !keyFileOk("wrong")],
  ];
  const bad = checks.filter(([, ok]) => !ok).map(([name]) => name);
  if (bad.length) throw new Error(`self-test failed: ${bad.join(", ")}`);
  return checks.length;
}

try {
  const n = selfTest();
  console.log(`[indexnow] self-test OK (${n} checks)`);
} catch (e) {
  console.log(`[indexnow] ${e?.message || e} — submitting nothing`);
  process.exit(ARMED ? 0 : 1);
}

if (!ARMED && !DRY) {
  console.log("[indexnow] skipped (not a production build)");
  process.exit(0);
}

const fetchText = async (u) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(u, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${u}`);
    return await r.text();
  } finally {
    clearTimeout(timer);
  }
};

try {
  // --- new state: the sitemap files this build just produced
  const dist = join(process.cwd(), "dist");
  const files = readdirSync(dist).filter((f) => /^sitemap(-[a-z0-9-]+)?\.xml$/.test(f) && f !== "sitemap.xml");
  const fresh = new Map();
  const freshStats = { dupes: 0 };
  let freshCrossHost = 0;
  for (const f of files) {
    freshCrossHost += mergeOwnHost(fresh, parseSitemap(readFileSync(join(dist, f), "utf8"), freshStats));
  }
  console.log(`[indexnow] ${fresh.size} URLs in the new sitemap (${files.length} files, ${freshStats.dupes} duplicate <loc>s, ${freshCrossHost} cross-host <loc>s skipped)`);
  if (fresh.size === 0) {
    console.log("[indexnow] no URLs for this host in the build — nothing submitted");
    process.exit(0);
  }
  if (!existsSync(join(dist, `${KEY}.txt`))) {
    console.log("[indexnow] key file missing from dist — aborting ping");
    process.exit(0);
  }
  if (!keyFileOk(readFileSync(join(dist, `${KEY}.txt`), "utf8"))) {
    console.log("[indexnow] key file content does not match the key — aborting ping (every batch would 403)");
    process.exit(0);
  }

  // --- previous state: the live sitemap on the site's own origin
  let live;
  try {
    const index = await fetchText(`${ORIGIN}/sitemap.xml`);
    const children = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((m) => m[1])
      .filter((u) => u.startsWith(`${ORIGIN}/`));
    if (children.length === 0) throw new Error("live sitemap index lists no child sitemaps for this host");
    live = new Map();
    const liveStats = { dupes: 0 };
    let liveCrossHost = 0;
    const POOL = 8;
    for (let i = 0; i < children.length; i += POOL) {
      const xmls = await Promise.all(children.slice(i, i + POOL).map(fetchText));
      for (const xml of xmls) liveCrossHost += mergeOwnHost(live, parseSitemap(xml, liveStats));
    }
    if (liveCrossHost || liveStats.dupes) console.log(`[indexnow] live sitemap: ${liveStats.dupes} duplicate <loc>s, ${liveCrossHost} cross-host <loc>s skipped (never submitted under this host)`);
  } catch (e) {
    console.log(`[indexnow] live sitemap unreachable (${e?.message || e}) — submitting nothing (never bulk)`);
    process.exit(0);
  }
  console.log(`[indexnow] ${live.size} URLs in the live sitemap`);

  // --- diff
  const { added, changed, removed } = diffMaps(fresh, live);
  const list = [...added, ...changed, ...removed];
  console.log(`[indexnow] diff: ${added.length} added, ${changed.length} changed, ${removed.length} removed -> ${list.length} to submit`);
  // Bulk guard: an added+removed delta covering most of the site is not a
  // real edit — it is a broken read (live children fetched as 200 HTML
  // error pages parse to zero URLs, so every fresh URL looks "added"; a
  // truncated fresh sitemap makes most live URLs look "removed" and would
  // send a mass deletion signal). Submitting that is exactly the bulk
  // pattern this script exists to avoid, so submit nothing. Changed-only
  // deltas are exempt: the documented first deployment after a lastmod
  // policy change is legitimately sitewide. A genuine sitewide restructure
  // overrides explicitly with INDEXNOW_ALLOW_BULK=1.
  const churn = added.length + removed.length;
  if (process.env.INDEXNOW_ALLOW_BULK !== "1" && churn > Math.max(fresh.size, live.size) / 2) {
    console.log(`[indexnow] implausible churn (${churn} added+removed vs fresh=${fresh.size} live=${live.size}) — submitting nothing (never bulk; INDEXNOW_ALLOW_BULK=1 overrides a genuine restructure)`);
    process.exit(0);
  }
  if (DRY) {
    console.log("[indexnow] dry run — nothing submitted");
    process.exit(0);
  }
  if (list.length === 0) {
    console.log("[indexnow] no changes — nothing submitted");
    process.exit(0);
  }
  const BATCH = 9000;
  let accepted = 0, rejected = 0;
  const statuses = [];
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
      // IndexNow: 200 = received, 202 = received, key validation pending;
      // anything else (400/403/422/429…) rejected the whole batch.
      const ok = r.status === 200 || r.status === 202;
      statuses.push(r.status);
      if (ok) accepted += body.urlList.length; else rejected += body.urlList.length;
      const detail = ok ? "" : ` — ${(await r.text().catch(() => "")).trim().slice(0, 200)}`;
      console.log(`[indexnow] batch ${i / BATCH + 1}: HTTP ${r.status} ${ok ? "accepted" : "REJECTED"} (${body.urlList.length} URLs)${detail}`);
    } catch (e) {
      statuses.push("error");
      rejected += body.urlList.length;
      console.log(`[indexnow] batch ${i / BATCH + 1}: FAILED (${body.urlList.length} URLs): ${e?.message || e}`);
    } finally {
      clearTimeout(timer);
    }
  }
  console.log(`[indexnow] submission proof: ${list.length} URLs in ${statuses.length} batch(es) [HTTP ${statuses.join(", ")}] — ${accepted} accepted, ${rejected} rejected`);
} catch (e) {
  console.log("[indexnow] ping failed (deploy unaffected):", e?.message || e);
}
process.exit(0);
