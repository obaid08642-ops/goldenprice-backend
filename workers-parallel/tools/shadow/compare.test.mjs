import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  compareValues,
  makeContext,
  parseArgs,
  redactUrl,
  validateOptions,
  EXIT_MATCH,
  EXIT_DIFF,
  EXIT_ERROR,
} from './compare.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, 'compare.mjs');

function ctx(overrides = {}) {
  return makeContext(
    {
      toleranceAbs: 1e-6,
      toleranceRel: 1e-9,
      tolerancePaths: [],
      ignore: [],
      unorderedArrays: false,
      normalizeHosts: false,
      ...overrides,
    },
    overrides.secretValues ?? [],
  );
}

test('numeric tolerance: inside abs/rel passes, outside fails', () => {
  assert.equal(compareValues({ p: 100.0 }, { p: 100.0000005 }, '$', ctx()).length, 0);
  // rel tolerance: 1e9 * 1e-9 = 1, so a difference of 0.5 passes…
  assert.equal(compareValues({ p: 1e9 }, { p: 1e9 + 0.5 }, '$', ctx()).length, 0);
  // …but a difference of 5 does not.
  const diffs = compareValues({ p: 1e9 }, { p: 1e9 + 5 }, '$', ctx());
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].path, '$.p');
  assert.equal(diffs[0].kind, 'number');
});

test('per-path tolerance applies only to the named field', () => {
  const c = ctx({ tolerancePaths: [{ pattern: '$.price', abs: 0.01 }] });
  assert.equal(compareValues({ price: 10.0, fee: 1.0 }, { price: 10.009, fee: 1.0 }, '$', c).length, 0);
  const diffs = compareValues({ price: 10.0, fee: 1.0 }, { price: 10.009, fee: 1.009 }, '$', c);
  assert.deepEqual(diffs.map((d) => d.path), ['$.fee']);
});

test('field-by-field: missing, extra, type and value diffs are named', () => {
  const diffs = compareValues(
    { a: 1, gone: 'x', n: 5, s: 'same', nested: { v: 1 } },
    { a: 1, extra: true, n: '5', s: 'different', nested: { v: 2 } },
    '$',
    ctx(),
  );
  const byPath = Object.fromEntries(diffs.map((d) => [d.path, d.kind]));
  assert.equal(byPath['$.gone'], 'missing-in-shadow');
  assert.equal(byPath['$.extra'], 'missing-in-origin');
  assert.equal(byPath['$.n'], 'type'); // numeric string is not a number
  assert.equal(byPath['$.s'], 'value');
  assert.equal(byPath['$.nested.v'], 'number');
  assert.equal(diffs.length, 5);
});

test('ignore globs: exact, **.field and items[*].field', () => {
  const c = ctx({ ignore: ['$.meta.requestId', '**.updatedAt', '$.items[*].fetchedAt'] });
  const a = {
    meta: { requestId: 'aaa', updatedAt: 1 },
    items: [{ fetchedAt: 1, price: 3 }, { fetchedAt: 2, price: 4 }],
  };
  const b = {
    meta: { requestId: 'bbb', updatedAt: 999 },
    items: [{ fetchedAt: 50, price: 3 }, { fetchedAt: 60, price: 4 }],
  };
  assert.equal(compareValues(a, b, '$', c).length, 0);
  // A non-ignored sibling still diffs.
  b.items[1].price = 44;
  const diffs = compareValues(a, b, '$', c);
  assert.deepEqual(diffs.map((d) => d.path), ['$.items[1].price']);
});

test('arrays: length diff reported; unordered mode ignores order', () => {
  const ordered = compareValues({ xs: [1, 2] }, { xs: [2, 1] }, '$', ctx());
  assert.equal(ordered.length, 2);
  assert.equal(
    compareValues({ xs: [1, 2] }, { xs: [2, 1] }, '$', ctx({ unorderedArrays: true })).length,
    0,
  );
  const len = compareValues({ xs: [1, 2, 3] }, { xs: [1, 2] }, '$', ctx());
  assert.equal(len[0].kind, 'array-length');
});

test('redaction: sensitive fields and URLs never leak values', () => {
  const diffs = compareValues(
    { api_token: 'origin-secret-value', nested: { password: 'hunter2-origin' } },
    { api_token: 'shadow-secret-value', nested: { password: 'hunter2-shadow' } },
    '$',
    ctx(),
  );
  const printed = JSON.stringify(diffs);
  assert.ok(!printed.includes('origin-secret-value'));
  assert.ok(!printed.includes('shadow-secret-value'));
  assert.ok(!printed.includes('hunter2'));
  assert.ok(printed.includes('[redacted]'));

  const url = redactUrl('https://user:p4ss@example.com/x?api_key=abc123&ok=1');
  assert.ok(!url.includes('p4ss') && !url.includes('abc123'));
  assert.ok(url.includes('ok=1'));
});

test('validation: mutating methods and credential URLs are refused', () => {
  const base = parseArgs(['--origin', 'https://a.example', '--shadow', 'https://b.example', '--path', '/x']);
  assert.doesNotThrow(() => validateOptions(base));
  assert.throws(
    () => validateOptions({ ...base, method: 'POST' }),
    /read-only/,
  );
  assert.throws(
    () => validateOptions({ ...base, origin: 'https://user:pass@a.example' }),
    /must not embed credentials/,
  );
  assert.throws(() => validateOptions({ ...base, paths: [] }), /no paths/);
  assert.throws(() => validateOptions({ ...base, paths: ['https://evil.example/x'] }), /single '\/'/);
});

// ---- CLI integration against two local servers ---------------------------

function serve(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` }),
    );
  });
}

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      env: { ...process.env, ...env },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

test('CLI exit 0: match within tolerance, ignored timestamp, secret header not logged', async (t) => {
  const origin = await serve((req, res) =>
    json(res, 200, { price: 100.0, updatedAt: 111, self: `${origin.base}/price` }));
  const shadow = await serve((req, res) =>
    json(res, 200, { price: 100.004, updatedAt: 222, self: `${shadow.base}/price` }));
  t.after(() => { origin.server.close(); shadow.server.close(); });

  const { code, stdout, stderr } = await runCli(
    [
      '--origin', origin.base,
      '--shadow', shadow.base,
      '--path', '/price?api_key=should-not-appear',
      '--ignore', '**.updatedAt',
      '--tolerance-path', '$.price=0.01',
      '--header-env', 'Authorization=SHADOW_TEST_AUTH',
    ],
    { SHADOW_TEST_AUTH: 'Bearer super-secret-test-value' },
  );
  assert.equal(code, EXIT_MATCH, stdout + stderr);
  assert.match(stdout, /MATCH/);
  assert.match(stdout, /tolerance: abs=/); // tolerance is declared in the report
  assert.ok(!stdout.includes('super-secret-test-value'));
  assert.ok(!stdout.includes('should-not-appear'));
});

test('CLI exit 1: real diff reported field by field, body secret redacted', async (t) => {
  const origin = await serve((req, res) =>
    json(res, 200, { price: 100, token: 'origin-body-secret' }));
  const shadow = await serve((req, res) =>
    json(res, 500, { price: 101, token: 'shadow-body-secret' }));
  t.after(() => { origin.server.close(); shadow.server.close(); });

  const { code, stdout } = await runCli([
    '--origin', origin.base, '--shadow', shadow.base, '--path', '/price', '--json',
  ]);
  assert.equal(code, EXIT_DIFF, stdout);
  const report = JSON.parse(stdout);
  assert.equal(report.summary.mismatched, 1);
  const kinds = report.results[0].diffs.map((d) => `${d.path}:${d.kind}`);
  assert.ok(kinds.includes('$status:status'));
  assert.ok(kinds.includes('$.price:number'));
  assert.ok(!stdout.includes('origin-body-secret'));
  assert.ok(!stdout.includes('shadow-body-secret'));
});

test('CLI exit 2: unreachable side and refused method are errors, not passes', async (t) => {
  const origin = await serve((req, res) => json(res, 200, { ok: true }));
  t.after(() => origin.server.close());

  const unreachable = await runCli([
    '--origin', origin.base,
    '--shadow', 'http://127.0.0.1:1',
    '--path', '/x',
    '--timeout-ms', '2000',
  ]);
  assert.equal(unreachable.code, EXIT_ERROR, unreachable.stdout);
  assert.match(unreachable.stdout, /ERROR/);

  const post = await runCli([
    '--origin', origin.base, '--shadow', origin.base, '--path', '/x', '--method', 'POST',
  ]);
  assert.equal(post.code, EXIT_ERROR);
  assert.match(post.stderr, /read-only/);
});
