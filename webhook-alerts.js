// Webhook price alerts for API subscribers (Phase 7).
// A subscriber registers {url, symbol, dir, target}; when the price
// crosses, we POST a signed JSON event to their URL. Security model:
//  - URL must be https, no credentials, port 443 only, no IP literals,
//    no localhost/internal suffixes (stored-SSRF surface).
//  - At delivery time the hostname is DNS-resolved and EVERY answer
//    must be a public address (rebinding defence); redirects are not
//    followed (a 3xx is a failed delivery, never a hop to internal).
//  - Payload signed HMAC-SHA256 with a per-alert secret shown once at
//    creation: header `x-radar-signature: t=<unix>,v1=<hex>` over
//    `${t}.${body}` (Stripe-style), receiver verifies + freshness.
//  - Retry: up to 4 attempts, exponential backoff with jitter, 5s
//    timeout each; 4xx (except 408/429) is permanent, no retry storm.
//  - One-shot by default (like email/push alerts); repeat=true re-arms
//    after a 1h cooldown so a price hovering at target cannot spam.
import crypto from "node:crypto";
import dns from "node:dns/promises";

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
export function isPrivateIp(ip) {
  const s = String(ip || "").toLowerCase();
  if (IPV4.test(s)) {
    const [a, b] = s.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) ||
      (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  // IPv6: loopback, unspecified, link-local, unique-local, v4-mapped private
  if (s === "::1" || s === "::" || s.startsWith("fe8") || s.startsWith("fe9") ||
      s.startsWith("fea") || s.startsWith("feb") || s.startsWith("fc") || s.startsWith("fd")) return true;
  const mapped = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  // Hex-group forms a resolver/rebinding answer can carry: v4-mapped
  // ::ffff:a00:1 (=10.0.0.1) and NAT64 64:ff9b::a00:1 embedding a
  // private v4 in the low 32 bits — the dotted regex above missed both.
  const hexTail = s.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexTail) {
    const hi = parseInt(hexTail[1], 16), lo = parseInt(hexTail[2], 16);
    return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  // Multicast ff00::/8, documentation 2001:db8::/32, discard 100::/64:
  // never a public webhook receiver.
  if (s.startsWith("ff") || s.startsWith("2001:db8:") || s === "2001:db8::" ||
      s.startsWith("100::") || s.startsWith("0100:")) return true;
  // Expanded forms the prefix/regex checks above miss: a resolver answer
  // may spell ::ffff:10.0.0.1 as 0:0:0:0:0:ffff:a00:1, NAT64 as
  // 64:ff9b:0:0:0:0:a00:1, and 6to4 (2002::/16) embeds the v4 in
  // groups 1-2. Expand to 8 groups and re-check the embedded v4.
  const groups = expandIpv6(s);
  if (groups) {
    const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    const head = groups.slice(0, 5).every((g) => g === 0);
    if (head && groups[5] === 0xffff) return isPrivateIp(v4(groups[6], groups[7]));
    if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0))
      return isPrivateIp(v4(groups[6], groups[7]));
    if (groups[0] === 0x2002) return isPrivateIp(v4(groups[1], groups[2]));
    if (groups.every((g) => g === 0)) return true; // :: expanded
    if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true; // ::1 expanded
  }
  return false;
}

function expandIpv6(s) {
  if (!s.includes(":")) return null;
  let rest = s;
  const dotted = rest.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    if ([a, b, c, d].some((n) => n > 255)) return null;
    rest = rest.slice(0, dotted.index) +
      ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const halves = rest.split("::");
  if (halves.length > 2) return null;
  const parse = (part) => part === "" ? [] :
    part.split(":").map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  const left = parse(halves[0]);
  const right = halves.length === 2 ? parse(halves[1]) : [];
  if ([...left, ...right].some((g) => !Number.isFinite(g))) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const fill = 8 - left.length - right.length;
  if (fill < 1) return null;
  return [...left, ...Array(fill).fill(0), ...right];
}

export function validateWebhookUrl(u) {
  if (typeof u !== "string" || u.length < 12 || u.length > 1024) return null;
  let url;
  try { url = new URL(u); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.+$/, ""); // localhost. / x.internal. root-dot forms
  if (!host || IPV4.test(host) || host.includes(":") || host === "localhost" ||
      host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
      host.endsWith(".lan") || host.endsWith(".home") || !host.includes(".")) return null;
  return url.toString();
}

export async function assertPublicHost(hostname, lookup = dns.lookup) {
  const answers = await lookup(hostname, { all: true, verbatim: true });
  if (!answers.length) throw new Error("dns empty");
  for (const a of answers) if (isPrivateIp(a.address)) throw new Error("private address");
  return answers;
}

export const newWebhookSecret = () => "whsec_" + crypto.randomBytes(24).toString("hex");
export function signPayload(secret, body, t = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}
export function verifySignature(secret, body, header, maxAgeSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  const m = String(header || "").match(/^t=(\d+),v1=([0-9a-f]{64})$/);
  if (!m) return false;
  if (Math.abs(nowSec - Number(m[1])) > maxAgeSec) return false;
  const expect = crypto.createHmac("sha256", secret).update(`${m[1]}.${body}`).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(m[2]));
}

export async function deliverWebhook({ url, secret, event, fetchImpl = fetch, lookup, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 4 }) {
  const body = JSON.stringify(event);
  let lastStatus = null, lastError = null;
  for (let i = 0; i < attempts; i++) {
    if (i) await sleep(Math.min(30000, 1000 * 2 ** i) + Math.random() * 500);
    try {
      await assertPublicHost(new URL(url).hostname, lookup);
      const res = await fetchImpl(url, {
        method: "POST", redirect: "manual",
        signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json", "User-Agent": "RadarPrice-Webhooks/1.0",
          "x-radar-event": event.type, "x-radar-delivery": event.id,
          "x-radar-signature": signPayload(secret, body) },
        body,
      });
      lastStatus = res.status;
      try { await res.body?.cancel?.(); } catch {}
      if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status, attempts: i + 1 };
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)
        return { ok: false, status: res.status, attempts: i + 1, permanent: true };
    } catch (e) { lastError = e.message || String(e); if (/private address|dns empty/.test(lastError)) return { ok: false, status: null, attempts: i + 1, permanent: true, error: lastError }; }
  }
  return { ok: false, status: lastStatus, attempts, error: lastError };
}

export const crossed = (dir, price, target) =>
  Number.isFinite(price) && (dir === "above" ? price >= target : price <= target);
