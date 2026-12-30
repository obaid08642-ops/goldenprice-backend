import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import { createAuditLog, auditAdminMutations, adminOriginGuard, redactBodyKeys } from "../admin-audit.js";

test("audit: hash chain verifies, tampering detected, bodies never stored", () => {
  const log = createAuditLog();
  log.record({ actor: "token", method: "POST", path: "/api/admin/set", status: 200, ip: "1.2.3.4", body: { symbol: "GOLD", price: 1, token: "SECRET" } });
  log.record({ actor: "anon", method: "POST", path: "/api/admin/push/send", status: 401, ip: "5.6.7.8", body: { api_key: "X" } });
  const entries = log.list(10).reverse();
  assert.equal(log.verifyChain(entries), true);
  assert.equal(JSON.stringify(entries).includes("SECRET"), false);
  assert.deepEqual(entries[0].bodyKeys, ["symbol", "price", "[redacted]"]);
  assert.equal(entries[0].symbol, "GOLD");
  const tampered = entries.map((e) => ({ ...e })); tampered[0].status = 500;
  assert.equal(log.verifyChain(tampered), false);
  assert.deepEqual(redactBodyKeys(null), []);
});

test("audit: persist failure counted, never throws", async () => {
  const log = createAuditLog({ persist: async () => { throw new Error("db down"); } });
  log.record({ actor: "token", method: "POST", path: "/x", status: 200, ip: "", body: {} });
  await new Promise((r) => setImmediate(r));
  assert.equal(log.stats().persistFailures, 1);
});

function fakeReqRes({ method = "POST", path = "/api/admin/set", headers = {}, body = {} }) {
  const listeners = {};
  const req = { method, path, headers, body };
  const res = { statusCode: 200, on: (ev, fn) => { listeners[ev] = fn; },
    status(c) { this.statusCode = c; return this; }, json() { return this; } };
  return { req, res, finish: () => listeners.finish?.() };
}

test("middleware: mutations audited on finish, GETs not", () => {
  const log = createAuditLog();
  const mw = auditAdminMutations({ log, actorOf: () => "token", ipOf: () => "1.1.1.1" });
  const a = fakeReqRes({}); mw(a.req, a.res, () => {}); a.finish();
  const b = fakeReqRes({ method: "GET" }); mw(b.req, b.res, () => {}); b.finish();
  assert.equal(log.stats().entries, 1);
  assert.equal(log.list(1)[0].actor, "token");
});

test("origin guard: cross-site rejected, same-origin and no-origin pass", () => {
  const guard = adminOriginGuard({ allowedHosts: ["api.radarprice.org"] });
  const run = (headers) => { const { req, res } = fakeReqRes({ headers }); let nexted = false; guard(req, res, () => { nexted = true; }); return { nexted, code: res.statusCode }; };
  assert.equal(run({ origin: "https://evil.example", host: "api.radarprice.org" }).code, 403);
  assert.equal(run({ "sec-fetch-site": "cross-site", host: "x" }).code, 403);
  assert.equal(run({ origin: "https://api.radarprice.org", host: "api.radarprice.org" }).nexted, true);
  assert.equal(run({ host: "api.radarprice.org" }).nexted, true); // curl + token
});

test("supply chain: every package has a lockfile; dependabot covers all", () => {
  for (const d of [".", "web", "app", "gateway", "workers-parallel", "clients/npm"])
    assert.ok(fs.existsSync(`${d}/package-lock.json`), `${d} lockfile`);
  const dep = fs.readFileSync(".github/dependabot.yml", "utf8");
  for (const eco of ["npm", "github-actions", "pip"]) assert.ok(dep.includes(eco), eco);
  const patch = fs.readFileSync("docs/ops/action-pinning.patch", "utf8");
  const added = patch.split("\n").filter((l) => l.startsWith("+") && l.includes("uses:"));
  assert.ok(added.length >= 4 && added.every((l) => /@[0-9a-f]{40} /.test(l)), "all added uses: SHA-pinned");
});

test("server wiring pins: MFA gate, audit endpoint, Strict cookie", () => {
  const s = fs.readFileSync("server.js", "utf8");
  assert.ok(s.includes("ADMIN_MFA_REQUIRED") && s.includes('adminSessionKind(req) === "mfa"'));
  assert.ok(s.includes('app.get("/api/admin/audit"'));
  assert.ok(s.includes("SameSite=Strict") && s.includes("__Host-"));
  assert.ok(s.includes('signSession(ADMIN_TOKEN, adminSessionEpoch, Date.now(), "mfa"'));
});
