#!/usr/bin/env node
// gateway-ops.mjs — Phase 4 ops script, ENV-GATED and dry-run by default.
// Nothing runs against production unless the owner supplies env + --apply.
//
//   node scripts/gateway-ops.mjs sync-keys --records keys.json [--apply]
//     Diff-only Render->KV key-directory push. records = the `keys` array
//     from GET /internal/gateway/keys (hashed ids only, never raw keys).
//     Reuses gateway/src/sync.js diffKeys: only changed records are PUT,
//     revoked ids DELETE, manifest under meta:manifest. KV free tier is
//     1,000 writes/day, so an unchanged directory costs 0 writes.
//     Env for --apply: CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, CF_API_TOKEN.
//   node scripts/gateway-ops.mjs flush-usage --file batch.json [--apply]
//     POST one usage batch {clientId,deltas,flushId} back to the backend
//     /internal/gateway/usage, HMAC-signed exactly like the Worker
//     (ts.method.path.bodyHash). flushId dedupe makes retries safe.
//     Env for --apply: GATEWAY_SECRET, BACKEND_INTERNAL_URL (origin).
import fs from "node:fs";
import crypto from "node:crypto";
import { diffKeys } from "../gateway/src/sync.js";

const args = process.argv.slice(2);
const cmd = args[0];
const apply = args.includes("--apply");
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const die = (msg) => { console.error(msg); process.exit(2); };

async function kv(env, method, key, body) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}` +
    `/storage/kv/namespaces/${env.CF_KV_NAMESPACE_ID}/values/${encodeURIComponent(key)}`;
  const res = await fetch(url, { method,
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}` }, body });
  if (method === "GET" && res.status === 404) return null;
  if (!res.ok) throw new Error(`KV ${method} ${key}: HTTP ${res.status}`);
  return method === "GET" ? res.text() : null;
}

if (cmd === "sync-keys") {
  const file = opt("--records") || die("sync-keys needs --records <keys.json>");
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  const records = Array.isArray(parsed) ? parsed : parsed.keys;
  if (!Array.isArray(records)) die("records file must be an array or {keys:[...]}");
  if (records.some((r) => r && typeof r.api_key === "string"))
    die("REFUSING: records contain raw api_key values; only hashed-id directory records may sync");
  let manifest = {};
  if (apply) {
    for (const k of ["CF_ACCOUNT_ID", "CF_KV_NAMESPACE_ID", "CF_API_TOKEN"])
      if (!process.env[k]) die(`--apply needs env ${k}`);
    const raw = await kv(process.env, "GET", "meta:manifest");
    if (raw) { try { manifest = JSON.parse(raw); } catch { manifest = {}; } }
  } else if (opt("--manifest")) {
    manifest = JSON.parse(fs.readFileSync(opt("--manifest"), "utf8"));
  }
  const { puts, deletes, nextManifest } = await diffKeys(manifest, records);
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", records: records.length,
    puts: puts.length, deletes: deletes.length,
    kvWrites: puts.length + deletes.length + (puts.length || deletes.length ? 1 : 0) }, null, 2));
  if (!apply) { console.log("dry-run: no KV writes. Re-run with --apply and CF env to execute."); process.exit(0); }
  // Deletes first (revocations land even if a later put fails), manifest last.
  for (const id of deletes) await kv(process.env, "DELETE", `key:${id}`);
  for (const p of puts) await kv(process.env, "PUT", `key:${p.id}`, JSON.stringify(p.rec));
  if (puts.length || deletes.length)
    await kv(process.env, "PUT", "meta:manifest", JSON.stringify(nextManifest));
  console.log("sync complete");
} else if (cmd === "flush-usage") {
  const file = opt("--file") || die("flush-usage needs --file <batch.json>");
  const bodyText = fs.readFileSync(file, "utf8");
  const batch = JSON.parse(bodyText);
  if (!batch.clientId || !Array.isArray(batch.deltas) || !batch.flushId)
    die("batch must be {clientId, deltas:[{day,hits}], flushId} (flushId required for safe retry)");
  if (!apply) { console.log(JSON.stringify({ mode: "dry-run", clientId: batch.clientId,
    deltas: batch.deltas.length, flushId: batch.flushId }, null, 2)); process.exit(0); }
  const secret = process.env.GATEWAY_SECRET || die("--apply needs env GATEWAY_SECRET");
  const origin = (process.env.BACKEND_INTERNAL_URL || die("--apply needs env BACKEND_INTERNAL_URL"))
    .replace(/\/$/, "");
  const ts = String(Math.floor(Date.now() / 1000));
  const bodyHash = crypto.createHash("sha256").update(bodyText).digest("hex");
  const sig = crypto.createHmac("sha256", secret)
    .update(`${ts}.POST./internal/gateway/usage.${bodyHash}`).digest("hex");
  const res = await fetch(`${origin}/internal/gateway/usage`, { method: "POST",
    headers: { "content-type": "application/json", "x-gateway-ts": ts, "x-gateway-sig": sig },
    body: bodyText });
  console.log(`HTTP ${res.status}`, await res.text());
  if (!res.ok) process.exit(1);
} else {
  die("usage: gateway-ops.mjs sync-keys --records keys.json [--apply] | flush-usage --file batch.json [--apply]");
}
