#!/usr/bin/env node
// Database backup: pg_dump (custom format) + sha256 manifest + retention.
// Env: DATABASE_URL (required, never printed), BACKUP_DIR (default
// ./backups), BACKUP_KEEP (default 14). Upload the result off-host
// (R2/S3) — a backup on the same disk is not a backup. See
// docs/ops/backup-dr.md. Exit 0 ok, 2 misconfigured, 1 dump failed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL || "";
if (!url) { console.error("DATABASE_URL not set — refusing to guess a target"); process.exit(2); }
const dir = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
const keep = Math.max(1, Number(process.env.BACKUP_KEEP || 14) || 14);
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(dir, `radarprice-${stamp}.dump`);
try {
  execFileSync("pg_dump", ["--format=custom", "--no-owner", "--file", file, url], { stdio: ["ignore", "inherit", "inherit"] });
} catch (e) { console.error("pg_dump failed:", e.message); process.exit(1); }
const bytes = fs.statSync(file).size;
const sha256 = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
fs.writeFileSync(file + ".json", JSON.stringify({ file: path.basename(file), bytes, sha256, createdAt: new Date().toISOString(), format: "pg-custom" }, null, 2));
const dumps = fs.readdirSync(dir).filter((f) => f.endsWith(".dump")).sort();
for (const old of dumps.slice(0, Math.max(0, dumps.length - keep))) {
  fs.rmSync(path.join(dir, old), { force: true }); fs.rmSync(path.join(dir, old + ".json"), { force: true });
}
console.log(JSON.stringify({ ok: true, file: path.basename(file), bytes, sha256, kept: Math.min(dumps.length, keep) }));
