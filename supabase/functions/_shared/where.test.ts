import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WHERE, whereOfEnv, whereOfRuntime } from './where.ts';

test('WHERE is dev under the test runner, so a flagged server path is lit in its own tests', () => {
  assert.equal((globalThis as { Deno?: unknown }).Deno, undefined);
  assert.ok(process.env.NODE_TEST_CONTEXT);
  assert.equal(WHERE, 'dev');
});

test('whereOfRuntime: Deno is governed by KAYFABB_WHERE alone; Node by the test runner, then KAYFABB_WHERE', () => {
  const deno = (value?: string) => ({ get: (k: string) => (k === 'KAYFABB_WHERE' ? value : undefined) });
  assert.equal(whereOfRuntime({ Deno: { env: deno('dev') } }), 'dev');
  assert.equal(whereOfRuntime({ Deno: { env: deno() } }), 'deployed');
  assert.equal(whereOfRuntime({ Deno: { env: deno() }, process: { env: { NODE_TEST_CONTEXT: 'child-v8' } } }), 'deployed');
  assert.equal(whereOfRuntime({ process: { env: { NODE_TEST_CONTEXT: 'child-v8' } } }), 'dev');
  assert.equal(whereOfRuntime({ process: { env: {} } }), 'deployed');
  assert.equal(whereOfRuntime({ process: { env: { KAYFABB_WHERE: 'dev' } } }), 'dev');
  assert.equal(whereOfRuntime({}), 'deployed');
});

test('poison: outside the test runner WHERE is deployed, so the test-runner leg is what lights it', () => {
  const url = pathToFileURL(fileURLToPath(new URL('./where.ts', import.meta.url))).href;
  const read = (extra: Record<string, string>) => {
    const env: Record<string, string | undefined> = { ...process.env, ...extra };
    delete env.NODE_TEST_CONTEXT;
    if (!('KAYFABB_WHERE' in extra)) delete env.KAYFABB_WHERE;
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', '--input-type=module', '-e', `import { WHERE } from ${JSON.stringify(url)}; console.log(WHERE);`], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  assert.equal(read({}), 'deployed');
  assert.equal(read({ KAYFABB_WHERE: 'dev' }), 'dev');
});

test('whereOfEnv is dev only when KAYFABB_WHERE is exactly dev, and asks for no other key', () => {
  const asked: string[] = [];
  const get = (value: string | undefined) => (key: string) => { asked.push(key); return key === 'KAYFABB_WHERE' ? value : 'dev'; };
  assert.equal(whereOfEnv(get('dev')), 'dev');
  for (const value of ['DEV', '', '1', 'true', 'deployed', undefined]) assert.equal(whereOfEnv(get(value)), 'deployed', String(value));
  assert.deepEqual([...new Set(asked)], ['KAYFABB_WHERE']);
});

test('WHERE reads KAYFABB_WHERE from Deno.env where Deno exists', async () => {
  const g = globalThis as { Deno?: unknown };
  g.Deno = { env: { get: (key: string) => (key === 'KAYFABB_WHERE' ? 'dev' : undefined) } };
  try {
    const fresh = (await import(`./where.ts?deno=${Date.now()}`)) as { WHERE: string };
    assert.equal(fresh.WHERE, 'dev');
  } finally {
    delete g.Deno;
  }
});
