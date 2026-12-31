import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("legal MT: 95 languages carry retention/inventory paragraphs, no stale baseline", () => {
  const en = JSON.parse(read("web/src/i18n/lang/en.json"));
  let checked = 0;
  for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"]) {
    for (const f of readdirSync(new URL(dir, root)).filter((x) => x.endsWith(".json"))) {
      const code = f.slice(0, -5);
      if (code === "en" || code === "ar") continue;
      const d = JSON.parse(read(`${dir}/${f}`));
      assert.match(d.legal.privacy[2], /180/, `${code} privacy[2] retention`);
      assert.match(d.legal.privacy[4], /24/, `${code} privacy[4] retention`);
      assert.match(d.legal.privacy[4], /support@radarprice\.org/, `${code} contact`);
      assert.match(d.legal.cookies[0], /rp_consent_v1/, `${code} storage inventory`);
      assert.notEqual(d.legal.privacy[4], en.legal.privacy[4], `${code} not English copy`);
      checked++;
    }
  }
  assert.equal(checked, 95);
  assert.match(read("web/scripts/check-i18n.mjs"), /LEGAL_STALE_ALL = new Set\(\)/);
  assert.match(read("docs/ops/legal-mt-review.md"), /native\/legal review/);
});

test("editorial top-8: six new languages wired into AssetPage", () => {
  const mod = read("web/src/lib/editorial-top8.ts");
  for (const lang of ["es", "fr", "de", "pt", "hi", "tr"])
    assert.match(mod, new RegExp(`^  ${lang}: \\{`, "m"), `${lang} editorial pack`);
  assert.match(mod, /FLAGGED for native review/);
  const page = read("web/src/components/AssetPage.astro");
  assert.match(page, /editorialTop8\(lang, view, tail/);
});

test("owner checklist Arabic: every console, order, skip consequence", () => {
  const doc = read("docs/ops/owner-checklist-ar.md");
  for (const needle of ["Render", "Cloudflare", "R2", "KV", "WAF", "GitHub",
    "AdSense", "Funding Choices", "Adsterra", "Adcash", "Clickadu", "Mondiad",
    "Bitmedia", "AdMob", "Play Console", "Apple", "Firebase", "APNs",
    "PayPal", "Resend", "DMARC", "Search Console", "Bing", "Passkey",
    "لو تخطيتها", "SNAPSHOT_R2_BUCKET", "GATEWAY_SECRET", "MAIL_FROM",
    "CF_DEPLOY_HOOK", "PAYPAL_PLAN_STARTER_MONTHLY", "ADMIN_MFA_REQUIRED"])
    assert.ok(doc.includes(needle), `owner checklist missing ${needle}`);
});
