#!/usr/bin/env node
// Backup cycle automation (Phase 10): backup -> verify (hash + pg_restore
// --list via restore-drill.mjs) -> report file -> webhook alert on failure.
// Schedule daily (cron / GitHub Actions / external pinger host); the drill
// half runs every cycle, so a corrupt backup is caught the day it happens,
// not at the monthly drill. Exit 0 ok, 1 failed, 2 misconfigured.
// Env: DATABASE_URL (required by backup.mjs), BACKUP_DIR, BACKUP_KEEP,
// OPS_ALERT_WEBHOOK_URL (optional, https only), BACKUP_REPORT (path).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
const reportPath = process.env.BACKUP_REPORT || path.join(dir, "last-cycle.json");
const startedAt = new Date().toISOString();

async function alert(text) {
  const url = process.env.OPS_ALERT_WEBHOOK_URL || "";
  if (!url.startsWith("https://")) return;
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, incident: "backup-cycle", at: startedAt }),
      signal: AbortSignal.timeout(10000) });
  } catch { /* alerting must never mask the real exit code */ }
}
function finish(ok, detail) {
  const report = { ok, startedAt, finishedAt: new Date().toISOString(), ...detail };
  try { fs.mkdirSync(path.dirname(reportPath), { recursive: true }); fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); } catch {}
  console.log(JSON.stringify(report));
  return ok ? 0 : 1;
}
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL not set"); process.exit(2); }
let backupOut;
try {
  backupOut = execFileSync("node", [path.join(here, "backup.mjs")], { encoding: "utf8", env: process.env });
} catch (e) {
  await alert(`Radar Price backup FAILED: ${String(e.message).slice(0, 200)}`);
  process.exit(finish(false, { stage: "backup", error: String(e.message).slice(0, 300) }));
}
const backup = JSON.parse(backupOut.trim().split("\n").at(-1));
const dumpPath = path.join(dir, backup.file);
try {
  const drillOut = execFileSync("node", [path.join(here, "restore-drill.mjs"), dumpPath], { encoding: "utf8", env: process.env });
  const drill = JSON.parse(drillOut.trim().split("\n").at(-1));
  if (!drill.verified) throw new Error("drill did not verify");
  process.exit(finish(true, { stage: "verified", file: backup.file, bytes: backup.bytes, sha256: backup.sha256, tableDataEntries: drill.tableDataEntries }));
} catch (e) {
  await alert(`Radar Price backup VERIFY FAILED for ${backup.file}: ${String(e.message).slice(0, 200)}`);
  process.exit(finish(false, { stage: "verify", file: backup.file, error: String(e.message).slice(0, 300) }));
}
