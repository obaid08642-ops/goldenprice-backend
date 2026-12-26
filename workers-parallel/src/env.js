// Central env/binding validation — fail-closed, no secret values ever
// returned (presence booleans and hostnames only).
//
// Audit finding (2026-12-26): each slice validated its own env lazily, so
// a half-configured deploy looked healthy: /__parallel/health always
// returned ok:true, an invalid ORIGIN_URL threw an uncaught 500 per
// request, FEED_SWEEP_ENABLED=1 without FEED_SLOTS_JSON silently did
// nothing, and WRITE_TRANSPORT=dry-run (acknowledges + drops batches)
// was reachable in any environment. validateEnv() is the single gate:
//   errors   -> readiness 503; the affected feature refuses to run.
//   warnings -> feature off / degraded but safe (the default state).
// Everything is disabled by default; enabling a feature without its
// full configuration is an error, never a silent no-op.

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function parseUrl(raw) {
  try { return new URL(raw); } catch { return null; }
}
function parseJson(raw) {
  if (raw && typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return undefined; }
}
const isBinding = (b, method) => Boolean(b) && typeof b[method] === "function";

export function validateEnv(env = {}) {
  const errors = [];
  const warnings = [];
  const err = (code, feature) => errors.push({ code, feature });
  const warn = (code, feature) => warnings.push({ code, feature });

  // ---- origin (public reads + v1 proxy depend on it) ----
  const originRaw = env.ORIGIN_URL || "https://api.radarprice.org";
  const origin = parseUrl(originRaw);
  if (!origin) err("origin-url-invalid", "origin");
  else if (origin.protocol !== "https:" && !LOCAL_HOSTS.has(origin.hostname)) {
    err("origin-url-not-https", "origin");
  }

  // ---- feed sweep ----
  const feedEnabled = env.FEED_SWEEP_ENABLED === "1";
  if (env.FEED_SWEEP_ENABLED !== undefined && !["0", "1"].includes(env.FEED_SWEEP_ENABLED)) {
    err("feed-enabled-flag-invalid", "feed");
  }
  if (feedEnabled) {
    if (!env.FEED_SLOTS_JSON) err("feed-enabled-without-slots", "feed");
    else if (parseJson(env.FEED_SLOTS_JSON) === undefined) err("feed-slots-json-invalid", "feed");
    for (const name of ["FEED_STRATEGY_JSON", "FEED_TOLERANCE_JSON"]) {
      if (env[name] && parseJson(env[name]) === undefined) err(`${name.toLowerCase().replaceAll("_", "-")}-invalid`, "feed");
    }
    if (env.FEED_TOLERANCE_PCT !== undefined &&
        (!Number.isFinite(Number(env.FEED_TOLERANCE_PCT)) || Number(env.FEED_TOLERANCE_PCT) < 0)) {
      err("feed-tolerance-invalid", "feed");
    }
  }

  // ---- batched writes ----
  const writeMode = env.WRITE_TRANSPORT || "off";
  if (!["off", "http", "service-binding", "dry-run"].includes(writeMode)) {
    err("write-transport-unknown", "write");
  } else if (writeMode === "dry-run" && env.ALLOW_DRY_RUN !== "1") {
    // dry-run acknowledges batches and drops them; only an explicit
    // local-simulation opt-in may arm it.
    err("write-dry-run-not-allowed", "write");
  } else if (writeMode === "http") {
    const u = env.WRITE_URL ? parseUrl(env.WRITE_URL) : null;
    if (!u) err("write-url-missing-or-invalid", "write");
    else {
      const local = LOCAL_HOSTS.has(u.hostname);
      if (u.protocol !== "https:" && !local) err("write-url-not-https", "write");
      if (!env.WRITE_TOKEN && !local) err("write-token-missing", "write");
    }
  } else if (writeMode === "service-binding" && !isBinding(env.WRITE_SERVICE, "fetch")) {
    err("write-service-binding-missing", "write");
  }
  if (feedEnabled && writeMode === "off") {
    warn("feed-results-not-persisted-write-off", "write");
  }

  // ---- /v1 gateway ----
  const v1Pepper = Boolean(env.V1_KEY_PEPPER);
  const v1Kv = isBinding(env.V1_KEYS, "get");
  const v1Hashes = Boolean(env.V1_KEY_HASHES);
  if (v1Hashes && parseJson(env.V1_KEY_HASHES) === undefined) err("v1-key-hashes-json-invalid", "v1");
  if ((v1Kv || v1Hashes) && !v1Pepper) err("v1-directory-without-pepper", "v1");
  if (v1Pepper && !v1Kv && !v1Hashes) err("v1-pepper-without-directory", "v1");
  if (!v1Pepper && !v1Kv && !v1Hashes) warn("v1-not-configured-fails-closed-503", "v1");
  for (const name of ["V1_DEFAULT_PER_MIN", "V1_DEFAULT_DAILY"]) {
    if (env[name] !== undefined && (!Number.isInteger(Number(env[name])) || Number(env[name]) <= 0)) {
      err(`${name.toLowerCase().replaceAll("_", "-")}-invalid`, "v1");
    }
  }

  // ---- optional bindings (absence is safe, presence must be shaped) ----
  const coordinator = isBinding(env.COORDINATOR, "idFromName") && isBinding(env.COORDINATOR, "get");
  if (env.COORDINATOR && !coordinator) err("coordinator-binding-malformed", "coordinator");
  if (!coordinator) warn("coordinator-absent-isolate-local-state", "coordinator");
  const shadowReports = isBinding(env.SHADOW_REPORTS, "put") && isBinding(env.SHADOW_REPORTS, "get");
  if (env.SHADOW_REPORTS && !shadowReports) err("shadow-reports-binding-malformed", "shadow");
  if (env.V1_KEYS && !v1Kv) err("v1-keys-binding-malformed", "v1");

  const features = {
    origin: { configured: Boolean(origin), host: origin ? origin.host : null },
    feed: { enabled: feedEnabled, slotsConfigured: Boolean(env.FEED_SLOTS_JSON) },
    write: {
      mode: writeMode,
      tokenPresent: Boolean(env.WRITE_TOKEN),
      serviceBindingPresent: isBinding(env.WRITE_SERVICE, "fetch"),
    },
    v1: { pepperPresent: v1Pepper, kvBindingPresent: v1Kv, hashesPresent: v1Hashes,
          configured: v1Pepper && (v1Kv || v1Hashes) },
    coordinator: { bindingPresent: coordinator },
    shadowReports: { bindingPresent: shadowReports },
  };
  return { ok: errors.length === 0, errors, warnings, features };
}

/** True when `feature` has no validation error (safe to run it). */
export function featureReady(validation, feature) {
  return !validation.errors.some((e) => e.feature === feature);
}
