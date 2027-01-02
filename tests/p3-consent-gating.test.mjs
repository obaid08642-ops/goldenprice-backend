import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const consentTs = read("web/src/lib/consent.ts");
const EEA = JSON.parse(consentTs.match(/EEA_UK_CH = (\[[\s\S]*?\]) as const/)[1].replace(/\s+/g, " ").replace(/,\s*\]/g, "]"));
const CONSENT_JS = consentTs.match(/export const CONSENT_JS = `([\s\S]*?)`;/)[1]
  .replace("${JSON.stringify(EEA_UK_CH)}", JSON.stringify(EEA))
  .replace("${JSON.stringify(CONSENT_STORAGE_KEY)}", JSON.stringify("rp_consent_v1"));

function boot({ loc = "DE", stored = null, gpc = false, traceFails = false } = {}) {
  const timers = [];
  const created = [];
  const store = new Map(stored ? [["rp_consent_v1", JSON.stringify(stored)]] : []);
  const session = new Map();
  const listeners = {};
  const el = () => ({
    style: {}, children: [], hidden: false, checked: false,
    setAttribute() {}, appendChild(c) { this.children.push(c); },
    querySelector() { return el(); }, remove() {}, focus() {},
    set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html || ""; },
    textContent: "",
  });
  const documentStub = {
    documentElement: { setAttribute() {} },
    body: { appendChild(c) { created.push(c); } },
    createElement: () => el(),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    dispatchEvent: () => true,
  };
  const windowStub = {
    gtagCalls: [],
    gtag(...a) { this.gtagCalls.push(a); },
  };
  const sandbox = {
    window: windowStub,
    document: documentStub,
    navigator: { globalPrivacyControl: gpc },
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    },
    sessionStorage: {
      getItem: (k) => session.get(k) ?? null,
      setItem: (k, v) => session.set(k, v),
    },
    fetch: () => traceFails
      ? Promise.reject(new Error("no trace"))
      : Promise.resolve({ text: () => Promise.resolve(`fl=1\nloc=${loc}\n`) }),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    setInterval: (fn) => { timers.push(fn); return timers.length; },
    clearInterval: () => {},
    clearTimeout: () => {},
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    location: { reloads: 0, reload() { this.reloads++; } },
    console,
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(CONSENT_JS, sandbox);
  return { sandbox, window: windowStub, timers, store, created };
}
const tick = () => new Promise((r) => setImmediate(r));
const runTimers = (timers) => { while (timers.length) timers.shift()(); };

test("EEA visitor, no consent: no ad/analytics loader runs", async () => {
  const { window, timers } = boot({ loc: "DE" });
  let ads = 0, analytics = 0;
  window.__rpOnConsent("ads", () => ads++);
  window.__rpOnConsent("analytics", () => analytics++);
  await tick(); runTimers(timers); await tick();
  assert.equal(ads, 0, "ad loader must not run pre-consent in EEA");
  assert.equal(analytics, 0, "analytics loader must not run pre-consent in EEA");
  assert.equal(window.rpConsent.state().decided, false);
  assert.equal(window.rpConsent.state().required, true);
});

test("EEA grant flushes queue + Consent Mode update granted", async () => {
  const { window } = boot({ loc: "FR" });
  let ads = 0;
  window.__rpOnConsent("ads", () => ads++);
  await tick();
  window.rpConsent.grant();
  assert.equal(ads, 1);
  const upd = window.gtagCalls.findLast((c) => c[0] === "consent" && c[1] === "update");
  assert.equal(upd[2].ad_storage, "granted");
  assert.equal(upd[2].analytics_storage, "granted");
});

test("EEA reject keeps queue sealed + update denied + persisted", async () => {
  const { window, store } = boot({ loc: "GB" });
  let ads = 0;
  window.__rpOnConsent("ads", () => ads++);
  await tick();
  window.rpConsent.withdraw();
  assert.equal(ads, 0);
  const upd = window.gtagCalls.findLast((c) => c[1] === "update");
  assert.equal(upd[2].ad_storage, "denied");
  assert.equal(JSON.parse(store.get("rp_consent_v1")).ads, false);
});

test("unknown region is consent-required (fail-safe)", async () => {
  const { window } = boot({ traceFails: true });
  let ads = 0;
  window.__rpOnConsent("ads", () => ads++);
  await tick(); await tick();
  assert.equal(ads, 0);
  assert.equal(window.rpConsent.state().required, true);
});

test("non-EEA default granted; GPC wins; stale stored denial re-grants outside EEA (2027-01-01 tcloaded poison)", async () => {
  const a = boot({ loc: "EG" });
  let n = 0; a.window.__rpOnConsent("ads", () => n++);
  await tick();
  assert.equal(n, 1, "non-EEA keeps previous granted behaviour");

  const b = boot({ loc: "US", gpc: true });
  let m = 0; b.window.__rpOnConsent("ads", () => m++);
  await tick();
  assert.equal(m, 0, "GPC is a refusal everywhere");

  const c = boot({ loc: "EG", stored: { v: 1, ads: false, analytics: true } });
  let ads = 0, an = 0;
  c.window.__rpOnConsent("ads", () => ads++);
  c.window.__rpOnConsent("analytics", () => an++);
  await tick();
  assert.equal(ads, 1, "known non-EEA region overrides possibly-poisoned stored denial"); assert.equal(an, 1);
});

test("static wiring: every network loader is consent-gated in Base/ads", () => {
  const base = read("web/src/layouts/Base.astro");
  assert.ok(!base.includes("ad_storage: 'granted'"), "no granted-by-default consent");
  assert.ok(base.includes("fundingchoicesmessages.google.com"), "Funding Choices CMP loaded");
  assert.ok(base.includes('__rpOnConsent("analytics", arm)'), "GA gated");
  assert.ok(base.includes('__rpOnConsent("ads", __rpAdsenseArm)'), "AdSense gated");
  assert.ok(base.includes('__rpOnConsent("ads",function(){${AD_LOADER_JS}}'), "Adsterra/Adcash loader gated");
  for (const frag of ["infolinksHtml()", "cointrafficHtml()", "hilltopTrialHtml("])
    assert.ok(base.includes(`gateAdsHtml(${frag}`), `${frag} gated`);
  assert.ok(base.includes("data-rp-consent-open"), "footer withdraw/opt-out surface");
  const ads = read("web/src/lib/ads.ts");
  assert.ok(ads.includes('__rpOnConsent("ads",function(){(adsbygoogle'), "slot push gated");
  // No direct third-party ad/analytics script src emitted ungated
  // (Funding Choices CMP itself is the consent surface, exempt).
  const srcs = [...base.matchAll(/<script[^>]+src="https:\/\/([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(srcs.filter((s) => !s.startsWith("fundingchoicesmessages")), []);
});

test("consent dictionary keys exist in all 97 languages", () => {
  const keys = ["consent_title", "consent_body", "consent_accept", "consent_reject",
    "consent_settings", "consent_save", "consent_ads", "consent_analytics", "consent_choices"];
  let count = 0;
  for (const dir of ["web/src/i18n/lang", "web/src/i18n/lang-world"]) {
    for (const f of fs.readdirSync(new URL(`../${dir}`, import.meta.url))) {
      if (!f.endsWith(".json")) continue;
      count++;
      const d = JSON.parse(read(`${dir}/${f}`));
      for (const k of keys) assert.ok(d.ui[k]?.trim(), `${f} missing ${k}`);
    }
  }
  assert.equal(count, 97);
});

test("ads.txt / app-ads.txt verified lines only", () => {
  const ads = read("web/public/ads.txt");
  assert.ok(ads.includes("google.com, pub-3802691403744261, DIRECT, f08c47fec0942fa0"));
  assert.ok(!/monetag|cointraffic/i.test(ads.replace(/^#.*$/gm, "")));
  assert.ok(read("web/public/app-ads.txt").includes("pub-3802691403744261"));
});
