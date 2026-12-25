#!/usr/bin/env node
/**
 * Shadow comparison: Render origin vs. parallel Workers shadow.
 *
 * No dependencies. Node >= 18 (global fetch).
 *
 * Safety properties:
 *  - Read-only: only GET / HEAD are allowed, so a comparison can never
 *    mutate production or the shadow.
 *  - Sequential requests (with optional delay): a comparison run is not
 *    a load test and must not hammer either side.
 *  - No secrets in the log: header values are taken from environment
 *    variables only (never from argv), are never printed, and are
 *    scrubbed out of every message. Sensitive body fields, URL
 *    credentials and sensitive query parameters are redacted in reports.
 *  - Credentials embedded in --origin/--shadow URLs are rejected.
 *
 * Exit codes:
 *  0  every compared path matched within the declared tolerance
 *  1  at least one real difference (status, header or body field)
 *  2  usage / configuration / transport error (the comparison itself
 *     could not be completed; this is NOT a pass and NOT a mismatch)
 *
 * Numeric tolerance (declared, printed in every report):
 *  numbers a and b match when |a-b| <= max(absTol, relTol * max(|a|,|b|))
 *  Defaults: absTol = 1e-6, relTol = 1e-9. Override with
 *  --tolerance-abs / --tolerance-rel, or per field with
 *  --tolerance-path '$.price=0.01' (repeatable; the path is a glob
 *  like the --ignore patterns). Widening tolerance is a decision that
 *  must be recorded before the run, never a way to silence a diff.
 */

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const EXIT_MATCH = 0;
export const EXIT_DIFF = 1;
export const EXIT_ERROR = 2;

export const DEFAULTS = Object.freeze({
  toleranceAbs: 1e-6,
  toleranceRel: 1e-9,
  timeoutMs: 15_000,
  retries: 0,
  delayMs: 0,
  method: 'GET',
  compareHeaders: ['content-type', 'location'],
  normalizeHosts: true,
  unorderedArrays: false,
});

const SENSITIVE_KEY =
  /(token|secret|passw(or)?d|authorization|cookie|api[-_]?key|private|credential|session|signature)/i;

export function isSensitiveKey(key) {
  return SENSITIVE_KEY.test(String(key));
}

/** Redact credentials and sensitive query parameters from a URL string. */
export function redactUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.username) u.username = '[redacted]';
    if (u.password) u.password = '[redacted]';
    for (const key of [...u.searchParams.keys()]) {
      if (isSensitiveKey(key)) u.searchParams.set(key, '[redacted]');
    }
    return u.toString();
  } catch {
    return '[invalid-url]';
  }
}

/** Remove every known secret value from a piece of text. */
export function scrubSecrets(text, secretValues = []) {
  let out = String(text);
  for (const secret of secretValues) {
    if (secret && secret.length >= 4) out = out.split(secret).join('[redacted]');
  }
  return out;
}

function displayValue(value, keyHint, secretValues) {
  if (keyHint !== undefined && isSensitiveKey(keyHint)) return '[redacted]';
  let text;
  if (typeof value === 'string') text = JSON.stringify(value);
  else if (value === undefined) text = '<missing>';
  else text = JSON.stringify(value) ?? String(value);
  text = scrubSecrets(text, secretValues);
  // Redact sensitive fields nested inside a printed object/array.
  text = text.replace(
    /"([^"]*(?:token|secret|passw(?:or)?d|authorization|cookie|api[-_]?key|private|credential|session|signature)[^"]*)"\s*:\s*("(?:[^"\\]|\\.)*"|[^,}\]]+)/gi,
    '"$1":"[redacted]"',
  );
  if (text.length > 240) text = `${text.slice(0, 240)}…[truncated ${text.length - 240} chars]`;
  return text;
}

/** Convert a path glob ($.items[*].updatedAt, **.timestamp) to a RegExp. */
export function patternToRegExp(pattern) {
  const DOUBLE = '\u0000';
  const SINGLE = '\u0001';
  const escaped = String(pattern)
    .replaceAll('**', DOUBLE)
    .replaceAll('*', SINGLE)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll(DOUBLE, '.*')
    .replaceAll(SINGLE, '[^.\\[\\]]+');
  return new RegExp(`^${escaped}$`);
}

function matchesAnyPattern(path, patterns) {
  return patterns.some((re) => re.test(path));
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function lastKeyOf(path) {
  const m = path.match(/\.([^.[\]]+)(?:\[\d+\])?$/);
  return m ? m[1] : undefined;
}

function numbersMatch(a, b, absTol, relTol) {
  if (Object.is(a, b)) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= Math.max(absTol, relTol * Math.max(Math.abs(a), Math.abs(b)));
}

/**
 * Deep-compare two parsed bodies field by field.
 * ctx: { toleranceAbs, toleranceRel, tolerancePaths: [{re, abs}],
 *        ignore: [RegExp], unorderedArrays, secretValues,
 *        normalize?: (string) => string }
 * Returns an array of diffs: { path, kind, origin, shadow } with
 * already-redacted display values.
 */
export function compareValues(origin, shadow, path = '$', ctx, diffs = []) {
  if (matchesAnyPattern(path, ctx.ignore)) return diffs;

  let a = origin;
  let b = shadow;
  if (typeof a === 'string' && ctx.normalize) a = ctx.normalize(a, 'origin');
  if (typeof b === 'string' && ctx.normalize) b = ctx.normalize(b, 'shadow');

  const push = (kind) =>
    diffs.push({
      path,
      kind,
      origin: displayValue(a, lastKeyOf(path), ctx.secretValues),
      shadow: displayValue(b, lastKeyOf(path), ctx.secretValues),
    });

  const ta = typeOf(a);
  const tb = typeOf(b);
  if (ta !== tb) {
    // A numeric string is not a number: that is a real contract change.
    push('type');
    return diffs;
  }

  if (ta === 'number') {
    const perPath = ctx.tolerancePaths.find((t) => t.re.test(path));
    const absTol = perPath ? perPath.abs : ctx.toleranceAbs;
    if (!numbersMatch(a, b, absTol, ctx.toleranceRel)) push('number');
    return diffs;
  }

  if (ta === 'array') {
    if (a.length !== b.length) {
      diffs.push({
        path,
        kind: 'array-length',
        origin: `length ${a.length}`,
        shadow: `length ${b.length}`,
      });
    }
    const left = ctx.unorderedArrays ? [...a].sort(byStableJson) : a;
    const right = ctx.unorderedArrays ? [...b].sort(byStableJson) : b;
    const n = Math.min(left.length, right.length);
    for (let i = 0; i < n; i += 1) {
      compareValues(left[i], right[i], `${path}[${i}]`, ctx, diffs);
    }
    return diffs;
  }

  if (ta === 'object') {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const key of keys) {
      const child = `${path}.${key}`;
      if (matchesAnyPattern(child, ctx.ignore)) continue;
      if (!(key in a)) {
        diffs.push({
          path: child,
          kind: 'missing-in-origin',
          origin: '<missing>',
          shadow: displayValue(b[key], key, ctx.secretValues),
        });
      } else if (!(key in b)) {
        diffs.push({
          path: child,
          kind: 'missing-in-shadow',
          origin: displayValue(a[key], key, ctx.secretValues),
          shadow: '<missing>',
        });
      } else {
        compareValues(a[key], b[key], child, ctx, diffs);
      }
    }
    return diffs;
  }

  // string | boolean | null
  if (!Object.is(a, b)) push('value');
  return diffs;
}

function byStableJson(x, y) {
  const sx = JSON.stringify(x) ?? '';
  const sy = JSON.stringify(y) ?? '';
  return sx < sy ? -1 : sx > sy ? 1 : 0;
}

export function makeContext(options, secretValues = []) {
  return {
    toleranceAbs: options.toleranceAbs,
    toleranceRel: options.toleranceRel,
    tolerancePaths: (options.tolerancePaths ?? []).map(({ pattern, abs }) => ({
      re: patternToRegExp(pattern),
      abs,
    })),
    ignore: (options.ignore ?? []).map(patternToRegExp),
    unorderedArrays: Boolean(options.unorderedArrays),
    secretValues,
    normalize: options.normalizeHosts
      ? (text, side) => {
          const base = side === 'origin' ? options.origin : options.shadow;
          return base ? text.split(base.replace(/\/$/, '')).join('<BASE>') : text;
        }
      : undefined,
  };
}

function normalizeHeader(name, value, options, side) {
  if (value === null || value === undefined) return null;
  let v = String(value).trim();
  if (name === 'content-type') v = v.toLowerCase().replace(/\s+/g, '');
  if (name === 'location' && options.normalizeHosts) {
    const base = side === 'origin' ? options.origin : options.shadow;
    if (base) v = v.split(base.replace(/\/$/, '')).join('<BASE>');
  }
  return v;
}

async function fetchSide(base, path, options, headers, secretValues) {
  const url = `${base.replace(/\/$/, '')}${path}`;
  let lastError;
  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    const started = performance.now();
    try {
      const res = await fetch(url, {
        method: options.method,
        headers,
        redirect: 'manual', // a redirect on one side only is a diff, not a follow
        signal: controller.signal,
      });
      const text = options.method === 'HEAD' ? '' : await res.text();
      return {
        ok: true,
        status: res.status,
        headers: res.headers,
        text,
        ms: Math.round(performance.now() - started),
      };
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  const reason =
    lastError?.name === 'AbortError'
      ? `timeout after ${options.timeoutMs}ms`
      : scrubSecrets(lastError?.message ?? 'fetch failed', secretValues);
  return { ok: false, error: reason };
}

function parseBody(side) {
  const text = side.text ?? '';
  if (text.trim() === '') return { kind: 'empty', value: null };
  try {
    return { kind: 'json', value: JSON.parse(text) };
  } catch {
    return { kind: 'text', value: text };
  }
}

export async function comparePath(path, options, headersBySide, secretValues) {
  const ctx = makeContext(options, secretValues);
  const [origin, shadow] = await Promise.all([
    fetchSide(options.origin, path, options, headersBySide.origin, secretValues),
    fetchSide(options.shadow, path, options, headersBySide.shadow, secretValues),
  ]);

  const result = {
    path: redactUrl(`http://placeholder${path}`).replace('http://placeholder', ''),
    diffs: [],
    errors: [],
    originStatus: origin.ok ? origin.status : null,
    shadowStatus: shadow.ok ? shadow.status : null,
    originMs: origin.ok ? origin.ms : null,
    shadowMs: shadow.ok ? shadow.ms : null,
  };

  if (!origin.ok) result.errors.push({ side: 'origin', error: origin.error });
  if (!shadow.ok) result.errors.push({ side: 'shadow', error: shadow.error });
  if (result.errors.length > 0) return result;

  if (origin.status !== shadow.status) {
    result.diffs.push({
      path: '$status',
      kind: 'status',
      origin: String(origin.status),
      shadow: String(shadow.status),
    });
  }

  for (const name of options.compareHeaders) {
    const a = normalizeHeader(name, origin.headers.get(name), options, 'origin');
    const b = normalizeHeader(name, shadow.headers.get(name), options, 'shadow');
    if (a !== b) {
      result.diffs.push({
        path: `$header.${name}`,
        kind: 'header',
        origin: displayValue(a, name, secretValues),
        shadow: displayValue(b, name, secretValues),
      });
    }
  }

  if (options.method !== 'HEAD') {
    const bodyA = parseBody(origin);
    const bodyB = parseBody(shadow);
    if (bodyA.kind !== bodyB.kind) {
      result.diffs.push({
        path: '$body',
        kind: 'body-kind',
        origin: bodyA.kind,
        shadow: bodyB.kind,
      });
    } else if (bodyA.kind === 'text') {
      const a = ctx.normalize ? ctx.normalize(bodyA.value, 'origin') : bodyA.value;
      const b = ctx.normalize ? ctx.normalize(bodyB.value, 'shadow') : bodyB.value;
      if (a !== b) {
        result.diffs.push({
          path: '$body',
          kind: 'text',
          origin: displayValue(a, undefined, secretValues),
          shadow: displayValue(b, undefined, secretValues),
        });
      }
    } else if (bodyA.kind === 'json') {
      compareValues(bodyA.value, bodyB.value, '$', ctx, result.diffs);
    }
  }
  return result;
}

export function parseArgs(argv) {
  const options = {
    ...DEFAULTS,
    compareHeaders: [...DEFAULTS.compareHeaders],
    paths: [],
    ignore: [],
    tolerancePaths: [],
    headerEnv: [], // { side: 'both'|'origin'|'shadow', name, env }
    json: false,
  };
  const need = (flag, i) => {
    if (i + 1 >= argv.length) throw new Error(`${flag} requires a value`);
    return argv[i + 1];
  };
  const num = (flag, raw, { min = 0 } = {}) => {
    const v = Number(raw);
    if (!Number.isFinite(v) || v < min) throw new Error(`${flag} must be a number >= ${min}`);
    return v;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--origin': options.origin = need(arg, i); i += 1; break;
      case '--shadow': options.shadow = need(arg, i); i += 1; break;
      case '--path': options.paths.push(need(arg, i)); i += 1; break;
      case '--paths': options.paths.push(...need(arg, i).split(',').map((s) => s.trim()).filter(Boolean)); i += 1; break;
      case '--paths-file': options.pathsFile = need(arg, i); i += 1; break;
      case '--config': options.config = need(arg, i); i += 1; break;
      case '--method': options.method = need(arg, i).toUpperCase(); i += 1; break;
      case '--tolerance-abs': options.toleranceAbs = num(arg, need(arg, i)); i += 1; break;
      case '--tolerance-rel': options.toleranceRel = num(arg, need(arg, i)); i += 1; break;
      case '--tolerance-path': {
        const raw = need(arg, i); i += 1;
        const eq = raw.lastIndexOf('=');
        if (eq <= 0) throw new Error('--tolerance-path expects PATTERN=ABS_TOLERANCE');
        options.tolerancePaths.push({
          pattern: raw.slice(0, eq),
          abs: num(arg, raw.slice(eq + 1)),
        });
        break;
      }
      case '--ignore': options.ignore.push(need(arg, i)); i += 1; break;
      case '--compare-headers':
        options.compareHeaders = need(arg, i).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        i += 1; break;
      case '--header-env':
      case '--origin-header-env':
      case '--shadow-header-env': {
        const raw = need(arg, i); i += 1;
        const eq = raw.indexOf('=');
        if (eq <= 0) throw new Error(`${arg} expects Header-Name=ENV_VAR_NAME (value comes from the environment, never argv)`);
        options.headerEnv.push({
          side: arg === '--header-env' ? 'both' : arg.startsWith('--origin') ? 'origin' : 'shadow',
          name: raw.slice(0, eq),
          env: raw.slice(eq + 1),
        });
        break;
      }
      case '--timeout-ms': options.timeoutMs = num(arg, need(arg, i), { min: 1 }); i += 1; break;
      case '--retries': options.retries = Math.trunc(num(arg, need(arg, i))); i += 1; break;
      case '--delay-ms': options.delayMs = num(arg, need(arg, i)); i += 1; break;
      case '--unordered-arrays': options.unorderedArrays = true; break;
      case '--no-normalize-hosts': options.normalizeHosts = false; break;
      case '--json': options.json = true; break;
      case '--help':
      case '-h': options.help = true; break;
      default: throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

export function validateOptions(options) {
  if (!['GET', 'HEAD'].includes(options.method)) {
    throw new Error(`refusing method ${options.method}: shadow comparison is read-only (GET/HEAD only)`);
  }
  for (const [flag, base] of [['--origin', options.origin], ['--shadow', options.shadow]]) {
    if (!base) throw new Error(`${flag} is required (or set it in --config)`);
    let u;
    try { u = new URL(base); } catch { throw new Error(`${flag} is not a valid URL`); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error(`${flag} must be http(s)`);
    if (u.username || u.password) {
      throw new Error(`${flag} must not embed credentials; pass them via --header-env instead`);
    }
    if (u.pathname !== '/' && u.pathname !== '') {
      throw new Error(`${flag} must be a base origin without a path prefix`);
    }
  }
  if (options.paths.length === 0) {
    throw new Error('no paths to compare: pass --path/--paths/--paths-file or config paths');
  }
  for (const p of options.paths) {
    if (!p.startsWith('/') || p.startsWith('//')) {
      throw new Error(`path must start with a single '/': ${redactUrl(`http://x${p}`).slice(8)}`);
    }
  }
}

async function applyConfig(options) {
  if (!options.config) return options;
  const raw = JSON.parse(await readFile(options.config, 'utf8'));
  const merged = { ...options };
  for (const key of [
    'origin', 'shadow', 'method', 'toleranceAbs', 'toleranceRel',
    'timeoutMs', 'retries', 'delayMs', 'compareHeaders',
    'normalizeHosts', 'unorderedArrays',
  ]) {
    if (raw[key] !== undefined && merged[key] === DEFAULTS[key]) merged[key] = raw[key];
    else if (raw[key] !== undefined && (key === 'origin' || key === 'shadow') && !merged[key]) {
      merged[key] = raw[key];
    }
  }
  if (Array.isArray(raw.paths)) merged.paths = [...raw.paths, ...merged.paths];
  if (Array.isArray(raw.ignore)) merged.ignore = [...raw.ignore, ...merged.ignore];
  if (Array.isArray(raw.tolerancePaths)) {
    merged.tolerancePaths = [...raw.tolerancePaths, ...merged.tolerancePaths];
  }
  if (typeof merged.method === 'string') merged.method = merged.method.toUpperCase();
  return merged;
}

async function applyPathsFile(options) {
  if (!options.pathsFile) return options;
  const text = await readFile(options.pathsFile, 'utf8');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  return { ...options, paths: [...lines, ...options.paths] };
}

function resolveHeaders(options) {
  const headersBySide = { origin: {}, shadow: {} };
  const secretValues = [];
  for (const { side, name, env } of options.headerEnv) {
    const value = process.env[env];
    if (value === undefined || value === '') {
      throw new Error(`environment variable ${env} (for header ${name}) is not set`);
    }
    secretValues.push(value);
    if (side === 'both' || side === 'origin') headersBySide.origin[name] = value;
    if (side === 'both' || side === 'shadow') headersBySide.shadow[name] = value;
  }
  return { headersBySide, secretValues };
}

export function summarize(results) {
  const summary = {
    total: results.length,
    matched: 0,
    mismatched: 0,
    errors: 0,
    diffCount: 0,
    diffsByKind: {},
  };
  for (const r of results) {
    if (r.errors.length > 0) summary.errors += 1;
    else if (r.diffs.length > 0) summary.mismatched += 1;
    else summary.matched += 1;
    summary.diffCount += r.diffs.length;
    for (const d of r.diffs) summary.diffsByKind[d.kind] = (summary.diffsByKind[d.kind] ?? 0) + 1;
  }
  return summary;
}

function printReport(options, results, summary, secretValues) {
  const lines = [];
  lines.push('shadow comparison (Render origin vs Workers shadow)');
  lines.push(`  origin: ${redactUrl(options.origin)}`);
  lines.push(`  shadow: ${redactUrl(options.shadow)}`);
  lines.push(
    `  method: ${options.method}  tolerance: abs=${options.toleranceAbs} rel=${options.toleranceRel}` +
      (options.tolerancePaths.length
        ? `  per-path: ${options.tolerancePaths.map((t) => `${t.pattern}=${t.abs}`).join(', ')}`
        : ''),
  );
  lines.push(
    `  ignore: ${options.ignore.length ? options.ignore.join(', ') : '(none)'}` +
      `  headers: ${options.compareHeaders.join(', ') || '(none)'}` +
      `  normalizeHosts: ${options.normalizeHosts}  unorderedArrays: ${options.unorderedArrays}`,
  );
  for (const r of results) {
    if (r.errors.length > 0) {
      lines.push(`ERROR ${r.path}`);
      for (const e of r.errors) lines.push(`  ${e.side}: ${e.error}`);
    } else if (r.diffs.length === 0) {
      lines.push(
        `MATCH ${r.path}  status=${r.originStatus}  origin=${r.originMs}ms shadow=${r.shadowMs}ms`,
      );
    } else {
      lines.push(
        `DIFF  ${r.path}  status origin=${r.originStatus} shadow=${r.shadowStatus}` +
          `  origin=${r.originMs}ms shadow=${r.shadowMs}ms`,
      );
      for (const d of r.diffs) {
        lines.push(`  ${d.path} [${d.kind}] origin=${d.origin} shadow=${d.shadow}`);
      }
    }
  }
  lines.push(
    `summary: total=${summary.total} matched=${summary.matched} mismatched=${summary.mismatched}` +
      ` errors=${summary.errors} diffs=${summary.diffCount}` +
      (summary.diffCount
        ? ` (${Object.entries(summary.diffsByKind).map(([k, v]) => `${k}=${v}`).join(', ')})`
        : ''),
  );
  console.log(scrubSecrets(lines.join('\n'), secretValues));
}

const HELP = `usage:
  node compare.mjs --origin https://<render-origin> --shadow https://<worker>.workers.dev \\
      --paths /path/a,/path/b [--ignore '**.timestamp'] \\
      [--tolerance-abs 0.01] [--tolerance-path '$.price=0.01'] \\
      [--header-env 'Authorization=SHADOW_AUTH'] [--json]

options:
  --path PATH               one path (repeatable); --paths a,b,c for several
  --paths-file FILE         one path per line, '#' comments allowed
  --config FILE             JSON config (origin, shadow, paths, ignore,
                            toleranceAbs/Rel, tolerancePaths, compareHeaders…)
  --method GET|HEAD         read-only only; anything else is refused
  --tolerance-abs N         default ${DEFAULTS.toleranceAbs}
  --tolerance-rel N         default ${DEFAULTS.toleranceRel}
  --tolerance-path GLOB=N   per-field absolute tolerance (repeatable)
  --ignore GLOB             ignore a field path, e.g. '$.meta.requestId',
                            '**.updatedAt', '$.items[*].fetchedAt' (repeatable)
  --compare-headers a,b     default ${DEFAULTS.compareHeaders.join(',')}
  --header-env Name=ENV     header for both sides, value from environment
  --origin-header-env / --shadow-header-env Name=ENV
  --timeout-ms N            default ${DEFAULTS.timeoutMs}
  --retries N               network-error retries per side, default 0
  --delay-ms N              pause between paths (be gentle), default 0
  --unordered-arrays        compare arrays order-insensitively
  --no-normalize-hosts      do not rewrite each side's own base URL to <BASE>
  --json                    machine-readable report (still redacted)

exit codes: 0 match · 1 differences found · 2 usage/config/transport error`;

export async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
    if (options.help) {
      console.log(HELP);
      return EXIT_MATCH;
    }
    options = await applyPathsFile(await applyConfig(options));
    validateOptions(options);
  } catch (err) {
    console.error(`error: ${err.message}\n\n${HELP}`);
    return EXIT_ERROR;
  }

  let headersBySide;
  let secretValues;
  try {
    ({ headersBySide, secretValues } = resolveHeaders(options));
  } catch (err) {
    console.error(`error: ${err.message}`);
    return EXIT_ERROR;
  }

  const results = [];
  for (const path of options.paths) {
    // Sequential on purpose: this is a correctness check, not a load test.
    results.push(await comparePath(path, options, headersBySide, secretValues));
    if (options.delayMs > 0) await new Promise((r) => setTimeout(r, options.delayMs));
  }
  const summary = summarize(results);

  if (options.json) {
    console.log(
      scrubSecrets(
        JSON.stringify(
          {
            origin: redactUrl(options.origin),
            shadow: redactUrl(options.shadow),
            method: options.method,
            toleranceAbs: options.toleranceAbs,
            toleranceRel: options.toleranceRel,
            tolerancePaths: options.tolerancePaths,
            ignore: options.ignore,
            summary,
            results,
          },
          null,
          2,
        ),
        secretValues,
      ),
    );
  } else {
    printReport(options, results, summary, secretValues);
  }

  if (summary.errors > 0) return EXIT_ERROR;
  if (summary.mismatched > 0) return EXIT_DIFF;
  return EXIT_MATCH;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main();
}
