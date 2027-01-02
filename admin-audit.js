// admin-audit.js — tamper-evident audit log for admin mutations.
//
// Every non-GET /api/admin/* request is recorded (success AND failure):
// who (token / session / mfa-session / anon), what (method+path), when,
// from where (ip), outcome status, and a hash chain (each entry hashes
// the previous entry's hash) so silent deletion/editing of history is
// detectable. Request bodies are NEVER stored — only the list of body
// keys plus an allowlisted `symbol` — because admin bodies can carry
// the token itself. Persistence is injected (DB insert) and
// fire-and-forget: auditing must never break the mutation it records,
// but failures are counted and surfaced, never silently swallowed.
import crypto from "node:crypto";

const MAX_RING = 1000;
const SECRET_KEY = /token|secret|password|key|auth|cookie|credential/i;

export function redactBodyKeys(body) {
  if (!body || typeof body !== "object") return [];
  // Cap key LENGTH too: failed (anon) admin posts are audited, and one
  // 200 KB key name was persisted verbatim and held in the 1000-entry
  // ring — the audit log itself became the memory/DB bloat vector.
  return Object.keys(body)
    .map((k) => (SECRET_KEY.test(k) ? "[redacted]" : k.slice(0, 64)))
    .slice(0, 32);
}

export function createAuditLog({ persist = null, now = () => Date.now() } = {}) {
  const ring = [];
  let prevHash = "genesis";
  let persistFailures = 0;
  function record({ actor, method, path, status, ip, body }) {
    const entry = {
      ts: new Date(now()).toISOString(),
      actor: String(actor || "anon").slice(0, 64),
      method: String(method || "").slice(0, 16),
      path: String(path || "").slice(0, 256),
      status: Number(status) || 0,
      ip: String(ip || "").slice(0, 64),
      bodyKeys: redactBodyKeys(body),
      symbol: typeof body?.symbol === "string" ? body.symbol.slice(0, 24) : null,
      prevHash,
    };
    entry.hash = crypto.createHash("sha256").update(JSON.stringify(entry)).digest("hex");
    prevHash = entry.hash;
    ring.push(entry);
    if (ring.length > MAX_RING) ring.splice(0, ring.length - MAX_RING);
    if (persist) {
      try {
        const p = persist(entry);
        if (p?.catch) p.catch(() => { persistFailures += 1; });
      } catch { persistFailures += 1; }
    }
    return entry;
  }
  return {
    record,
    list: (limit = 100) => ring.slice(-Math.min(Math.max(limit, 1), MAX_RING)).reverse(),
    stats: () => ({ entries: ring.length, persistFailures, headHash: prevHash }),
    verifyChain(entries = ring) {
      let prev = entries === ring ? null : "genesis";
      for (const e of entries) {
        const { hash, ...rest } = e;
        if (prev !== null && e.prevHash !== prev) return false;
        if (crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex") !== hash) return false;
        prev = hash;
      }
      return true;
    },
  };
}

// Express middleware: audit every admin mutation on response finish.
export function auditAdminMutations({ log, actorOf, ipOf }) {
  return (req, res, next) => {
    if (req.method === "GET" || !req.path.startsWith("/api/admin/")) return next();
    res.on("finish", () => {
      try {
        log.record({ actor: actorOf(req), method: req.method, path: req.path, status: res.statusCode, ip: ipOf(req), body: req.body });
      } catch { /* audit must never break the request path */ }
    });
    next();
  };
}

// CSRF/origin guard for admin mutations: cookie-authenticated POSTs are
// the CSRF surface. SameSite=Strict is the first wall; this is the
// second — a cross-site Origin or Sec-Fetch-Site is rejected outright.
// Requests with no Origin (curl, server-side) pass: they cannot be
// browser CSRF and still need the token/session.
export function adminOriginGuard({ allowedHosts = [] } = {}) {
  return (req, res, next) => {
    if (req.method === "GET" || !req.path.startsWith("/api/admin/")) return next();
    const sfs = String(req.headers["sec-fetch-site"] || "");
    if (sfs && sfs !== "same-origin" && sfs !== "same-site" && sfs !== "none")
      return res.status(403).json({ error: "cross-site admin request rejected" });
    const origin = String(req.headers.origin || "");
    if (origin) {
      let host = "";
      try { host = new URL(origin).host; } catch { return res.status(403).json({ error: "bad origin" }); }
      const self = String(req.headers.host || "");
      if (host !== self && !allowedHosts.includes(host))
        return res.status(403).json({ error: "cross-origin admin request rejected" });
    }
    next();
  };
}
