// partner-click-counter.test.mjs — audit 2026-12-24:
// POST /api/partners/click had three defects: (1) no rate limit at all,
// (2) any registry id counted clicks even when the partner (or the whole
// placement) was disabled / linkless, so counts could be minted for
// partners nobody was shown, and (3) read-modify-write over an awaited
// kvGet lost increments under concurrency — two clicks reading the same
// snapshot both wrote snapshot+1. The fix: limited() 30/hour/IP, id must
// be in the enabled publicPartnerConfig partners, and counts live in an
// in-memory Map (synchronous increments, one shared seed load) flushed
// through the existing deferred kvSet.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

let failures = 0;
const check = (name, ok) => {
  if (!ok) { failures++; console.error(`FAIL ${name}`); }
};

const start = server.indexOf('app.post("/api/partners/click"');
const end = server.indexOf('app.get("/api/admin/partners"', start);
check("click handler found", start >= 0 && end > start);
const handler = server.slice(start, end);
const bumpStart = server.indexOf("async function bumpPartnerClick");
const bump = server.slice(bumpStart, start);
check("bumpPartnerClick found before handler", bumpStart >= 0 && bumpStart < start);

// Wiring pins.
check("rate limit 30/hour/IP, first in handler",
  /if \(limited\(clientIp\(req\), "partner-click", 30, 3600 \* 1000\)\) return res\.status\(429\)\.json\(\{ error: "too many requests" \}\);/.test(handler) &&
  handler.indexOf('"partner-click"') < handler.indexOf("loadPartnerConfig"));
check("id must be an enabled public partner (own-property)",
  /const pub = publicPartnerConfig\(await loadPartnerConfig\(\)\);/.test(handler) &&
  /if \(!Object\.hasOwn\(pub\.partners, id\)\) return res\.status\(400\)\.json\(\{ error: "unknown partner" \}\);/.test(handler));
check("registry-only acceptance gone",
  !/PARTNER_REGISTRY\.some\(\(p\) => p\.id === id\)/.test(handler));
check("no per-click read-modify-write left in handler",
  !/kvGet\(PARTNER_CLICKS_KV_KEY\)/.test(handler) && !/clicks\[id\] =/.test(server));
check("counts in a Map, seeded once through a shared load promise",
  /let partnerClicks = null;/.test(server) &&
  /partnerClicksLoad \?\?= \(async \(\) => \{/.test(bump) &&
  /const m = new Map\(\);/.test(bump) &&
  /partnerClicks = m;/.test(bump));
check("increment is a synchronous Map update",
  /partnerClicks\.set\(id, \(partnerClicks\.get\(id\) \|\| 0\) \+ 1\);/.test(bump));
check("flush rides the existing deferred kvSet",
  /await kvSet\(PARTNER_CLICKS_KV_KEY, JSON\.stringify\(Object\.fromEntries\(partnerClicks\)\), \{ defer: true \}\);/.test(bump));
check("seed values coerced, junk dropped",
  /if \(Number\.isFinite\(Number\(v\)\)\) m\.set\(k, Number\(v\)\);/.test(bump));

// Behaviour simulation mirroring bumpPartnerClick: concurrent bumps
// during the seed load must all land (old RMW lost all but one).
async function simulate() {
  let clicks = null, load = null;
  const flushed = [];
  const kvGet = async () => { await new Promise((r) => setTimeout(r, 5)); return JSON.stringify({ a: 10, junk: "x" }); };
  const kvSet = async (k, v) => { flushed.push(v); };
  async function bump(id) {
    if (!clicks) {
      load ??= (async () => {
        let seed = {};
        try { const raw = await kvGet(); if (raw) seed = JSON.parse(raw); } catch {}
        const m = new Map();
        if (seed && typeof seed === "object")
          for (const [k, v] of Object.entries(seed)) if (Number.isFinite(Number(v))) m.set(k, Number(v));
        clicks = m;
      })();
      await load;
    }
    clicks.set(id, (clicks.get(id) || 0) + 1);
    await kvSet("k", JSON.stringify(Object.fromEntries(clicks)));
  }
  await Promise.all([...Array(50)].map(() => bump("a")));
  await Promise.all([...Array(7)].map(() => bump("b")));
  return { clicks, flushed };
}
const { clicks, flushed } = await simulate();
check("simulation: 50 concurrent bumps on seed 10 -> 60, none lost", clicks.get("a") === 60);
check("simulation: second partner counted independently", clicks.get("b") === 7);
check("simulation: junk seed value dropped", !clicks.has("junk"));
check("simulation: last flush carries the full counts",
  JSON.parse(flushed[flushed.length - 1]).a === 60);

// Negative control: the old RMW shape really does lose increments, so
// the simulation above is discriminating, not vacuous.
async function simulateOld() {
  let stored = JSON.stringify({ a: 10 });
  // Snapshot is read when the call starts (cache/DB read), the await is
  // what lets every concurrent click read the same pre-increment value.
  const kvGet = async () => { const snap = stored; await new Promise((r) => setTimeout(r, 5)); return snap; };
  async function bump(id) {
    const raw = await kvGet();
    const c = raw ? JSON.parse(raw) : {};
    c[id] = (c[id] || 0) + 1;
    stored = JSON.stringify(c);
  }
  await Promise.all([...Array(50)].map(() => bump("a")));
  return JSON.parse(stored).a;
}
check("negative control: old read-modify-write loses increments", (await simulateOld()) < 60);

if (failures) {
  console.error(`partner-click-counter: ${failures} FAIL`);
  process.exit(1);
}
console.log("partner-click-counter OK");
