// FCM sender: fail-closed without the owner service account, message
// shape + data.url allow-list, OAuth2 JWT exchange, UNREGISTERED
// marking for dead-token cleanup. No network: fetch is stubbed.
import crypto from "node:crypto";
import { parseServiceAccount, fcmConfigured, buildFcmMessage, sendFcmPush } from "../fcm-push.js";

let pass = 0, fail = 0;
const is = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const ok = (name, cond) => is(name, Boolean(cond), true);

is("no env -> not configured", fcmConfigured({}), false);
is("garbage env -> null", parseServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: "nope" }), null);
is("wrong shape -> null", parseServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: "x" }) }), null);

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const saJson = JSON.stringify({
  project_id: "radar-price-test",
  client_email: "fcm@radar-price-test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
const env = { FCM_SERVICE_ACCOUNT_JSON: saJson };
ok("valid service account parses", parseServiceAccount(env));
ok("base64 service account parses",
  parseServiceAccount({ FCM_SERVICE_ACCOUNT_JSON: Buffer.from(saJson).toString("base64") }));

const token = "t".repeat(64);
const msg = buildFcmMessage({ token, title: "تنبيه سعر", body: "الذهب تجاوز هدفك", url: "https://radarprice.org/ar/eg/gold/" });
is("message token", msg.message.token, token);
is("message data.url for tap deep link", msg.message.data.url, "https://radarprice.org/ar/eg/gold/");
is("android channel", msg.message.android.notification.channel_id, "price_alerts");
is("foreign url rejected", buildFcmMessage({ token, title: "x", body: "y", url: "https://evil.example/" }), null);
is("http url rejected", buildFcmMessage({ token, title: "x", body: "y", url: "http://radarprice.org/" }), null);
is("short token rejected", buildFcmMessage({ token: "short", title: "x", body: "y", url: "https://radarprice.org/" }), null);
is("empty title rejected", buildFcmMessage({ token, title: " ", body: "y", url: "https://radarprice.org/" }), null);

const dark = await sendFcmPush({ token, title: "x", body: "y", url: "https://radarprice.org/" }, { env: {} });
is("send without keys is fail-closed", dark, { ok: false, error: "fcm-not-configured" });

const seen = [];
const fetchOk = async (url, opts) => {
  seen.push({ url, opts });
  if (String(url).includes("oauth2.googleapis.com")) {
    return { ok: true, status: 200, json: async () => ({ access_token: "ya29.test", expires_in: 3600 }) };
  }
  return { ok: true, status: 200, json: async () => ({ name: "projects/radar-price-test/messages/1" }) };
};
const sent = await sendFcmPush(
  { token, title: "Price alert", body: "Gold crossed", url: "https://world.radarprice.org/ka/ge/gold/" },
  { env, fetchImpl: fetchOk },
);
is("send ok", sent, { ok: true, status: 200 });
is("token exchange first", seen[0].url, "https://oauth2.googleapis.com/token");
const jwt = new URLSearchParams(seen[0].opts.body).get("assertion");
const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
is("jwt issuer", claims.iss, "fcm@radar-price-test.iam.gserviceaccount.com");
is("jwt scope", claims.scope, "https://www.googleapis.com/auth/firebase.messaging");
is("send endpoint is project-scoped", seen[1].url,
  "https://fcm.googleapis.com/v1/projects/radar-price-test/messages:send");
is("send bearer", seen[1].opts.headers.Authorization, "Bearer ya29.test");
is("sent payload url", JSON.parse(seen[1].opts.body).message.data.url,
  "https://world.radarprice.org/ka/ge/gold/");

const fetchDead = async (url) => String(url).includes("oauth2")
  ? { ok: true, status: 200, json: async () => ({ access_token: "ya29.test", expires_in: 3600 }) }
  : { ok: false, status: 404, json: async () => ({ error: { status: "UNREGISTERED" } }) };
const dead = await sendFcmPush(
  { token, title: "x", body: "y", url: "https://radarprice.org/" },
  { env, fetchImpl: fetchDead },
);
is("dead token marked for cleanup", [dead.ok, dead.invalidToken], [false, true]);

console.log(`fcm-push ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
