import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const html = fs.readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
const doc = fs.readFileSync(new URL("../docs/ops/deploy-owner-checklist.md", import.meta.url), "utf8");
test("dashboard links every phase surface with counts", () => {
  for (const id of ["overview","clients-sec","budget-sec","quality-sec","privacy-sec","audit-sec","partners-sec"])
    assert.ok(html.includes(`id="${id}"`) && html.includes(`href="#${id}"`), id);
  for (const ep of ["/api/admin/clients?status=all","/api/admin/privacy/requests","/api/admin/audit","/api/admin/data-quality","/api/admin/health"])
    assert.ok(html.includes(ep), ep);
  assert.ok(!html.includes("no token needed here for 30 days"));
});
test("deploy checklist names hosts and owner-only steps", () => {
  for (const s of ["Cloudflare Pages","goldenprice-backend","radarprice-api-gateway","CF_DEPLOY_HOOK","CF_WORLD_DEPLOY_HOOK","GATEWAY_SECRET","PUBLIC_SNAPSHOT_URL","ADMIN_MFA_REQUIRED"])
    assert.ok(doc.includes(s), s);
});
