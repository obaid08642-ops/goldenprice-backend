// Phase 1 slice B: client-IP trust, DB TLS, async-rejection safety,
// push-endpoint allowlist, public-health minimisation, CSP/HSTS.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  parseTrustProxyHops, resolveClientIp, asyncHandler, wrapAsyncHandlers,
  installRejectionGuard, isAllowedPushEndpoint, securityHeadersFor,
} from "../server-hardening.js";
import { dbSslOptions, poolOptions } from "../pool-config.js";

const serverSrc = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");

test("trust proxy hops: safe default 1, bounded, garbage falls back", () => {
  assert.equal(parseTrustProxyHops(undefined), 1);
  assert.equal(parseTrustProxyHops(""), 1);
  assert.equal(parseTrustProxyHops("2"), 2);
  assert.equal(parseTrustProxyHops("0"), 0);
  assert.equal(parseTrustProxyHops("99"), 1);
  assert.equal(parseTrustProxyHops("-1"), 1);
  assert.equal(parseTrustProxyHops("true"), 1);
});

test("client IP: forged X-Forwarded-For first hop is ignored", () => {
  // Express with trust proxy=1 sets req.ip to the address Render saw;
  // the raw header still carries the attacker's forged first entry.
  const req = {
    ip: "203.0.113.9",
    headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.9", "cf-connecting-ip": "5.6.7.8" },
    socket: { remoteAddress: "10.0.0.1" },
  };
  assert.equal(resolveClientIp(req), "203.0.113.9");
  assert.equal(resolveClientIp({ headers: { "x-forwarded-for": "1.2.3.4" }, socket: { remoteAddress: "::ffff:198.51.100.2" } }), "198.51.100.2");
  assert.equal(resolveClientIp({ ip: "not-an-ip", socket: { remoteAddress: "2001:db8::1" } }), "2001:db8::1");
  assert.equal(resolveClientIp({}), "unknown");
  assert.ok(!serverSrc.includes('headers["x-forwarded-for"]'), "server must not read raw XFF");
  assert.ok(serverSrc.includes('app.set("trust proxy", parseTrustProxyHops(process.env.TRUST_PROXY_HOPS))'));
});

test("DB TLS: verification on by default, CA + escape hatch + sslmode", () => {
  assert.deepEqual(dbSslOptions("postgres://u:p@host/db?sslmode=require", {}), { rejectUnauthorized: true });
  assert.deepEqual(dbSslOptions("postgres://u:p@host/db", {}), { rejectUnauthorized: true });
  assert.equal(dbSslOptions("postgres://u:p@localhost/db?sslmode=disable", {}), false);
  assert.deepEqual(
    dbSslOptions("postgres://u:p@host/db", { DATABASE_CA_CERT: "-----BEGIN-----\\nABC\\n-----END-----" }),
    { rejectUnauthorized: true, ca: "-----BEGIN-----\nABC\n-----END-----" });
  assert.deepEqual(
    dbSslOptions("postgres://u:p@host/db", { DATABASE_SSL_REJECT_UNAUTHORIZED: "false" }),
    { rejectUnauthorized: false });
  assert.deepEqual(poolOptions("postgres://u:p@host/db", {}).ssl, { rejectUnauthorized: true });
  const migrateSrc = fs.readFileSync(new URL("../db-migrate.js", import.meta.url), "utf8");
  assert.ok(!migrateSrc.includes("rejectUnauthorized: false"));
  assert.ok(migrateSrc.includes("dbSslOptions(connectionString)"));
});

test("async handler rejections reach next(err), never crash", async () => {
  const boom = new Error("db down");
  let seen = null;
  await asyncHandler(async () => { throw boom; })({}, {}, (e) => { seen = e; });
  assert.equal(seen, boom);
  seen = null;
  asyncHandler(() => { throw boom; })({}, {}, (e) => { seen = e; });
  assert.equal(seen, boom);
  // Error handlers (4-arity) pass through unwrapped.
  const errHandler = (err, req, res, next) => {};
  assert.equal(asyncHandler(errHandler), errHandler);
  // wrapAsyncHandlers patches registration methods incl. arrays.
  const registered = [];
  const app = { get: (...a) => registered.push(a), use: (...a) => registered.push(a) };
  wrapAsyncHandlers(app);
  app.get("/x", async () => { throw boom; });
  seen = null;
  await registered[0][1]({}, {}, (e) => { seen = e; });
  assert.equal(seen, boom);
  assert.ok(serverSrc.includes("wrapAsyncHandlers(app)"));
});

test("rejection guard logs and does not exit", () => {
  const handlers = {};
  const fakeProc = { on: (ev, fn) => { handlers[ev] = fn; } };
  const logs = [];
  installRejectionGuard((...a) => logs.push(a.join(" ")), fakeProc);
  handlers.unhandledRejection(new Error("stray"));
  assert.equal(logs.length, 1);
  assert.match(logs[0], /stray/);
  assert.ok(serverSrc.includes("installRejectionGuard()"));
});

test("push endpoint allowlist: real services only", () => {
  assert.ok(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc123:APA91b-long-token-value"));
  assert.ok(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/gAAAAAB-long-token"));
  assert.ok(isAllowedPushEndpoint("https://web.push.apple.com/QH1234567890abcdef-long-token"));
  assert.ok(isAllowedPushEndpoint("https://wns2-am2p.notify.windows.com/w/?token=AwYAAAD-long-token"));
  // SSRF shapes that the old any-https check accepted:
  assert.ok(!isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data/iam/security-credentials"));
  assert.ok(!isAllowedPushEndpoint("https://internal.example.com/admin/hook-1234567890"));
  assert.ok(!isAllowedPushEndpoint("https://fcm.googleapis.com.attacker.test/fcm/send/abc123456789"));
  assert.ok(!isAllowedPushEndpoint("https://evilfcm.googleapis.com/fcm/send/abc1234567890"));
  assert.ok(!isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc1234567890"));
  assert.ok(!isAllowedPushEndpoint("https://user:pass@fcm.googleapis.com/fcm/send/abc123456"));
  assert.ok(!isAllowedPushEndpoint("https://fcm.googleapis.com:8443/fcm/send/abc123456789"));
  assert.ok(!isAllowedPushEndpoint("https://fcm.googleapis.com/s"));
  assert.ok(serverSrc.includes("const validEndpoint = isAllowedPushEndpoint"));
});

test("public /api/health leaks no internals; detail is admin-gated", () => {
  const start = serverSrc.indexOf('app.get("/api/health"');
  const block = serverSrc.slice(start, serverSrc.indexOf("// Public freshness:", start));
  for (const leak of ["egress", "crossCheck", "flatlineReport", "dbHealth", "lastFxCheck", "lastUpdate", "touchesLastHour"]) {
    assert.ok(!block.includes(leak), `public health must not include ${leak}`);
  }
  assert.match(block, /ok: true/);
  const adminStart = serverSrc.indexOf('app.get("/api/admin/health"');
  const adminBlock = serverSrc.slice(adminStart, serverSrc.indexOf('app.get("/api/admin/stats"', adminStart));
  assert.ok(adminBlock.includes("egress: egressGuard.status()"));
  assert.ok(adminBlock.includes("crossCheck: lastCrossCheck"));
});

test("CSP/HSTS per surface; embed stays iframable", () => {
  const api = securityHeadersFor("/api/overview", { secure: true });
  assert.match(api["Strict-Transport-Security"], /max-age=31536000/);
  assert.match(api["Content-Security-Policy"], /default-src 'none'/);
  assert.equal(api["X-Frame-Options"], "DENY");
  const admin = securityHeadersFor("/admin.html", { secure: true });
  assert.match(admin["Content-Security-Policy"], /frame-ancestors 'none'/);
  assert.match(admin["Content-Security-Policy"], /connect-src 'self'/);
  const embed = securityHeadersFor("/embed/GOLD", { secure: true });
  assert.match(embed["Content-Security-Policy"], /frame-ancestors \*/);
  assert.equal(embed["X-Frame-Options"], undefined);
  // No HSTS over plain HTTP (local dev), nosniff always.
  const local = securityHeadersFor("/api/overview", { secure: false });
  assert.equal(local["Strict-Transport-Security"], undefined);
  assert.equal(local["X-Content-Type-Options"], "nosniff");
  assert.ok(serverSrc.includes("securityHeadersFor(req.path"));
});
