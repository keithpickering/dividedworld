import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WHERE, whereOfEnv } from './where.ts';

test('WHERE read where there is no Deno is deployed, so a function that sets nothing is dark', () => {
  assert.equal((globalThis as { Deno?: unknown }).Deno, undefined);
  assert.equal(WHERE, 'deployed');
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
