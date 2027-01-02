// Post-956 deep audit batch (2027-01-02). Remaining defects found by
// inspection, owner-only items excluded (AdSense ids 0/29, device
// proof 0/2, network codes/ads.txt, FCM/APNs owner config):
// 1 Privacy export/delete missed email_subscriptions entirely: a
//   completed deletion left the address subscribed to the newsletter.
// 2 /md/* twin decodeEntities threw RangeError on out-of-range numeric
//   entities (&#999999999;), 500ing the twin; same crash in the
//   check-schema / check-administered postbuild guards.
// 3 app-feel pending-deeplink replay navigated to any stored string
//   unvalidated (app-shell's replay allow-lists; this one did not),
//   and a corrupt rp_visits stored NaN forever (review never due).
// 4 lower(email) privacy/suppression lookups on five tables and the
//   signup_ip_hash abuse check had no indexes (sequential scans).
// 5 Watchlist reads (live + notifications) kept duplicates/unbounded
//   junk instead of cleanWatchlist's dedupe/cap/shape contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deleteByEmail, exportByEmail } from "../privacy-rights.js";
import { decodeEntities, htmlToMarkdown } from "../web/functions/md/[[path]].js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
function fakeSql(rules = []) {
  const calls = [];
  const sql = (strings, ...vals) => {
    const q = strings.join("?").replace(/\s+/g, " ").trim();
    calls.push({ q, vals });
    for (const [re, rows] of rules) if (re.test(q)) return Promise.resolve(rows);
    return Promise.resolve([]);
  };
  sql.calls = calls;
  return sql;
}

test("privacy: newsletter subscriptions exported (no token) and deleted", async () => {
  const sql = fakeSql([
    [/FROM email_subscriptions/, [{ id: 3, email: "a@b.co", kind: "newsletter", lang: "en" }]],
    [/DELETE FROM email_subscriptions/, [1]],
  ]);
  const out = await exportByEmail(sql, "a@b.co");
  assert.equal(out.emailSubscriptions.length, 1);
  assert.ok(!sql.calls.some((c) => /SELECT[^?]*token[^?]*FROM email_subscriptions/.test(c.q)),
    "subscription token never selected for export");
  const s = await deleteByEmail(sql, "a@b.co");
  assert.equal(s.emailSubscriptions, 1);
});

test("md twin: out-of-range entities stay literal, never throw", () => {
  assert.equal(decodeEntities("&#999999999; &#x110000; &#55296; &#65;"), "&#999999999; &#x110000; &#55296; A");
  const md = htmlToMarkdown("<title>Gold &#999999999;</title><p id=\"direct-answer\">x</p>",
    "https://radarprice.org/en/eg/gold/");
  assert.ok(md.includes("Gold"));
  for (const g of ["web/scripts/check-schema.mjs", "web/scripts/check-administered.mjs"])
    assert.match(read(g), /0x10ffff/, `${g} entity decode bounded`);
});

test("app-feel: pending deeplink validated, visits NaN-proof, SW bumped", () => {
  const src = read("web/src/scripts/app-feel.ts");
  assert.match(src, /routeDeepLink\(pending/);
  assert.ok(!src.includes("window.location.href = pending"), "no unvalidated navigation");
  assert.match(src, /Number\.isFinite\(prevVisits\)/);
  assert.match(read("web/public/sw.js"), /const V = "pr-v17", NAV = "pr-nav-v17"/);
});

test("db: lower(email) + signup-ip indexes, created after their tables", () => {
  const db = read("db.js");
  for (const idx of ["api_clients_lower_email", "api_clients_signup_ip", "api_keys_lower_email",
    "alerts_lower_email", "contact_lower_email", "email_subs_lower_email", "push_tokens_updated"])
    assert.ok(db.includes(`CREATE INDEX IF NOT EXISTS ${idx}`), idx);
  assert.ok(db.indexOf("CREATE TABLE IF NOT EXISTS email_subscriptions")
    < db.indexOf("email_subs_lower_email"), "index after table (fresh DB must not throw)");
});

test("watchlist reads dedupe/cap via cleanWatchlist on both surfaces", () => {
  for (const p of ["web/src/scripts/live.ts", "web/src/scripts/notifications.ts"]) {
    const src = read(p);
    assert.match(src, /cleanWatchlist\(JSON\.parse\(localStorage\.getItem\("rp_watch"\)/, p);
  }
});
