import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateWebhookUrl, isPrivateIp, signPayload, verifySignature, deliverWebhook, crossed } from "../webhook-alerts.js";
import { TOOL_DEFS } from "../mcp-tools.js";

test("webhook URL SSRF gate", () => {
  assert.ok(validateWebhookUrl("https://hooks.example.com/price"));
  for (const bad of ["http://hooks.example.com/x", "https://127.0.0.1/x", "https://[::1]/x",
    "https://localhost/x", "https://api.internal/x", "https://user:pass@hooks.example.com/x",
    "https://hooks.example.com:8080/x", "https://10.0.0.5/x", "https://example/x"])
    assert.equal(validateWebhookUrl(bad), null, bad);
  for (const ip of ["10.1.2.3","172.16.0.1","192.168.1.1","169.254.169.254","::1","fd00::1","::ffff:127.0.0.1"])
    assert.ok(isPrivateIp(ip), ip);
  assert.ok(!isPrivateIp("93.184.216.34"));
});

test("signature sign/verify + tamper + stale rejected", () => {
  const body = JSON.stringify({ type: "price.alert" });
  const h = signPayload("whsec_test", body, 1000);
  assert.ok(verifySignature("whsec_test", body, h, 300, 1100));
  assert.ok(!verifySignature("whsec_test", body + "x", h, 300, 1100));
  assert.ok(!verifySignature("whsec_test", body, h, 300, 2000));
});

test("delivery retries 5xx, permanent on 4xx and private DNS, no redirect follow", async () => {
  const pub = async () => [{ address: "93.184.216.34" }];
  const priv = async () => [{ address: "10.0.0.1" }];
  let n = 0;
  const flaky = async (u, o) => { assert.equal(o.redirect, "manual"); assert.ok(o.headers["x-radar-signature"]); return { status: ++n < 3 ? 500 : 200, body: { cancel() {} } }; };
  const ok = await deliverWebhook({ url: "https://hooks.example.com/x", secret: "s", event: { id: "e1", type: "price.alert" }, fetchImpl: flaky, lookup: pub, sleep: async () => {} });
  assert.deepEqual([ok.ok, ok.attempts], [true, 3]);
  const perm = await deliverWebhook({ url: "https://hooks.example.com/x", secret: "s", event: { id: "e2", type: "price.alert" }, fetchImpl: async () => ({ status: 404, body: { cancel() {} } }), lookup: pub, sleep: async () => {} });
  assert.deepEqual([perm.ok, perm.attempts, perm.permanent], [false, 1, true]);
  let called = false;
  const ssrf = await deliverWebhook({ url: "https://hooks.example.com/x", secret: "s", event: { id: "e3", type: "price.alert" }, fetchImpl: async () => { called = true; return { status: 200 }; }, lookup: priv, sleep: async () => {} });
  assert.equal(ssrf.ok, false); assert.equal(called, false);
});

test("crossed + wiring pins: routes, caps, sweep, widget theme/size, WP 0.3.0, MCP movers", () => {
  assert.ok(crossed("above", 5, 5) && crossed("below", 4, 5) && !crossed("above", 4, 5));
  const clients = fs.readFileSync(new URL("../clients.js", import.meta.url), "utf8");
  for (const p of ["/v1/webhooks", "WEBHOOK_CAPS", "runWebhookSweep", "get_movers"]) assert.ok(clients.includes(p), p);
  const server = fs.readFileSync(new URL("../server.js", import.meta.url), "utf8");
  assert.ok(server.includes('"theme","size"') && server.includes('req.query.theme === "light"'));
  const wp = fs.readFileSync(new URL("../wordpress/radar-price-widget/radar-price-widget.php", import.meta.url), "utf8");
  assert.ok(wp.includes("0.3.0") && wp.includes("'theme' => 'dark'"));
  assert.ok(TOOL_DEFS.some((t) => t.name === "get_movers"));
});
