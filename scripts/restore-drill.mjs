#!/usr/bin/env node
// Restore drill (local): verify a backup's manifest/hash and that
// pg_restore can list it. With --restore --confirm and
// RESTORE_DATABASE_URL set to a THROWAWAY database (refused if it equals
// DATABASE_URL), actually restores and reports table count.
// Usage: node scripts/restore-drill.mjs backups/<file>.dump [--restore --confirm]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error("usage: restore-drill.mjs <dump-file> [--restore --confirm]"); process.exit(2); }
const manifestPath = file + ".json";
let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")); } catch { console.error("manifest missing/unreadable:", manifestPath); process.exit(1); }
const bytes = fs.statSync(file).size;
const sha256 = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
if (bytes !== manifest.bytes || sha256 !== manifest.sha256) { console.error("HASH MISMATCH — backup corrupt, do not trust it"); process.exit(1); }
let listing = "";
try { listing = execFileSync("pg_restore", ["--list", file], { encoding: "utf8" }); }
catch (e) { console.error("pg_restore --list failed:", e.message); process.exit(1); }
const tables = (listing.match(/TABLE DATA/g) || []).length;
console.log(JSON.stringify({ ok: true, verified: true, bytes, sha256, tableDataEntries: tables }));

if (process.argv.includes("--restore")) {
  const target = process.env.RESTORE_DATABASE_URL || "";
  if (!process.argv.includes("--confirm") || !target) { console.error("restore needs --confirm and RESTORE_DATABASE_URL"); process.exit(2); }
  if (target === process.env.DATABASE_URL) { console.error("REFUSED: restore target equals DATABASE_URL (production)"); process.exit(2); }
  execFileSync("pg_restore", ["--no-owner", "--clean", "--if-exists", "--dbname", target, file], { stdio: "inherit" });
  console.log(JSON.stringify({ ok: true, restored: true, note: "verify row counts + app boot against the drill DB, then drop it" }));
}
