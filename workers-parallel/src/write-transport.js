// Switchable HTTP write transport for the batched write layer (slice 2).
//
// Why HTTP: this design gives the Worker no direct TCP connection to the
// database, so a batch travels as one HTTPS POST to a write endpoint that
// executes the single statement in src/write-sql.js. The endpoint is
// switchable without code changes:
//   WRITE_TRANSPORT=off             (default) no writes, fail-closed
//   WRITE_TRANSPORT=http            POST to WRITE_URL, Bearer WRITE_TOKEN
//   WRITE_TRANSPORT=service-binding POST via the WRITE_SERVICE binding
//                                   (another Worker on the same account;
//                                   no public URL, no token needed)
//   WRITE_TRANSPORT=dry-run         local simulation only: acknowledges
//                                   without sending. NEVER in production —
//                                   it would report applied and drop data.
// Secrets: WRITE_TOKEN is read from env only (wrangler secret / dashboard).
// No token, URL credential, or provider name exists in this file.
//
// Endpoint contract (see WRITE-CONTRACT-AR.md): POST JSON batch
// {batchKey, windowStartMs, createdAtMs, rowCount, rows:[{symbol, price,
// ts, sourceSlot}]} with header Idempotency-Key: <batchKey>. Respond:
//   200 {status:"applied", applied:[symbols], duplicates:[symbols]}
//   200/409 {status:"duplicate", duplicates:[symbols]}  (key already seen)
//   207 {status:"partial", applied:[...], failed:[{symbol, reason}]}
//   408/429/5xx retryable (Retry-After honoured); other 4xx fatal.

export class TransportError extends Error {
  constructor(message, { status = null, retryable = true, retryAfterMs = null } = {}) {
    super(message);
    this.name = "TransportError";
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

function parseRetryAfter(headers, nowMs = Date.now()) {
  const v = headers && typeof headers.get === "function" ? headers.get("retry-after") : null;
  if (!v) return null;
  const secs = Number(v);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, at - nowMs) : null;
}

function classify(status, body, headers) {
  if (status === 200 || status === 201) {
    if (body && (body.status === "applied" || body.status === "duplicate" || body.status === "partial")) {
      return body;
    }
    // 2xx without the contract body: the batch may or may not have
    // landed. Retrying is safe (idempotency key), guessing is not.
    throw new TransportError("write endpoint returned 2xx without contract body", { status });
  }
  if (status === 207) {
    if (body && body.status === "partial" && Array.isArray(body.failed)) return body;
    throw new TransportError("207 without partial contract body", { status });
  }
  if (status === 409) {
    return body && body.status === "duplicate" ? body : { status: "duplicate" };
  }
  if (status === 408 || status === 429 || status >= 500) {
    throw new TransportError(`write endpoint ${status}`, {
      status, retryable: true, retryAfterMs: parseRetryAfter(headers),
    });
  }
  throw new TransportError(`write endpoint ${status} (fatal)`, { status, retryable: false });
}

// Read a contract body (a few hundred bytes) with a hard cap, racing
// the abort signal so even a body source that ignores the signal
// cannot outlive the caller's timeout.
async function readBodyCapped(res, cap, signal) {
  const read = (async () => {
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > cap) { try { await reader.cancel(); } catch {} throw new Error("body too large"); }
        chunks.push(value);
      }
      const buf = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
      return new TextDecoder().decode(buf);
    }
    if (typeof res.text === "function") {
      const text = await res.text();
      if (text.length > cap) throw new Error("body too large");
      return text;
    }
    const body = await res.json();
    return JSON.stringify(body);
  })();
  if (!signal) return read;
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  try { return await Promise.race([read, aborted]); }
  finally { signal.removeEventListener?.("abort", onAbort); }
}

export function createHttpTransport({
  url, token = null, fetchFn = fetch, timeoutMs = 10_000, kind = "http",
} = {}) {
  if (!url) throw new Error("write transport: url required");
  return {
    kind,
    async send(batch) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res;
      try {
        res = await fetchFn(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": batch.batchKey,
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(batch),
          signal: controller.signal,
        });
      } catch (e) {
        clearTimeout(timer);
        const timedOut = e && e.name === "AbortError";
        throw new TransportError(
          timedOut ? `write endpoint timeout after ${timeoutMs}ms` : `write endpoint unreachable: ${e.message || e}`,
          { retryable: true },
        );
      }
      // The timer must cover the BODY read too: it was cleared as soon
      // as headers arrived, so a slow-drip body hung the batch forever
      // past timeoutMs, and res.json() buffered it without a byte cap.
      let body = null;
      try {
        const text = await readBodyCapped(res, 64 * 1024, controller.signal);
        try { body = JSON.parse(text); } catch { body = null; }
      } catch (e) {
        if (controller.signal.aborted)
          throw new TransportError(`write endpoint timeout after ${timeoutMs}ms`, { retryable: true });
        body = null; // unreadable/oversize body: classify by status alone
      } finally {
        clearTimeout(timer);
      }
      return classify(res.status, body, res.headers);
    },
  };
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Build the transport from env/bindings. Returns null when off; throws on
// a misconfiguration so a half-configured write path fails loudly at
// startup/schedule time instead of silently dropping batches.
export function transportFromEnv(env = {}, deps = {}) {
  const mode = env.WRITE_TRANSPORT || "off";
  if (mode === "off") return null;
  if (mode === "dry-run") {
    return {
      kind: "dry-run",
      async send(batch) {
        return { status: "applied", applied: batch.rows.map((r) => r.symbol), duplicates: [], dryRun: true };
      },
    };
  }
  if (mode === "http") {
    if (!env.WRITE_URL) throw new Error("WRITE_TRANSPORT=http requires WRITE_URL");
    const u = new URL(env.WRITE_URL);
    const local = LOCAL_HOSTS.has(u.hostname);
    if (u.protocol !== "https:" && !local) {
      throw new Error("WRITE_URL must be https (http allowed only for localhost dev)");
    }
    if (!env.WRITE_TOKEN && !local) {
      throw new Error("WRITE_TRANSPORT=http requires WRITE_TOKEN secret (env only, never code)");
    }
    return createHttpTransport({
      url: env.WRITE_URL, token: env.WRITE_TOKEN || null,
      fetchFn: deps.fetch || fetch, timeoutMs: deps.timeoutMs,
    });
  }
  if (mode === "service-binding") {
    const binding = env.WRITE_SERVICE;
    if (!binding || typeof binding.fetch !== "function") {
      throw new Error("WRITE_TRANSPORT=service-binding requires WRITE_SERVICE binding");
    }
    return createHttpTransport({
      // Host is a routing label for the bound Worker, not a public URL.
      url: env.WRITE_URL || "https://write.invalid/batch",
      token: env.WRITE_TOKEN || null,
      fetchFn: (url, init) => binding.fetch(url, init),
      timeoutMs: deps.timeoutMs, kind: "service-binding",
    });
  }
  throw new Error(`unknown WRITE_TRANSPORT mode: ${mode}`);
}

// Safe status for health endpoints/logs: mode + host only, never the token.
export function writeConfigStatus(env = {}) {
  const mode = env.WRITE_TRANSPORT || "off";
  let host = null;
  if (mode === "http" && env.WRITE_URL) {
    try { host = new URL(env.WRITE_URL).host; } catch { host = "invalid-url"; }
  }
  return {
    mode,
    configured: mode !== "off",
    host,
    tokenPresent: Boolean(env.WRITE_TOKEN),
    bindingPresent: Boolean(env.WRITE_SERVICE),
  };
}
