/* Reads its module's source as a plain literal, as tools/check-flags.mjs reads a flag registry (layout aside, as a parser
   reads it): a copy whose registry line is instrumented fails it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { REGISTRY } from './registry.ts';

test('the registry is a plain literal in its source, and reads as written', () => {
  const src = fs.readFileSync(new URL('./registry.ts', import.meta.url), 'utf8');
  assert.ok(src.replace(/\s+/g, '').includes('Object.freeze({toy:{plan:1}})'), src);
  assert.equal(REGISTRY.toy.plan, 1);
});
