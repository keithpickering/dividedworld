/**
 * Tests for the guard in tools/check-query-size.mjs.
 *
 *   node tools/test-query-size.mjs
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { querySizeProblems } from './check-query-size.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-query-size.mjs');
const red = (text) => querySizeProblems([{ path: 'a.tsx', text }]);

for (const poison of [
  'if (query.size > 0) navigate(to);',
  'const none = params.size === 0;',
  'if (searchParams?.size) go();',
  'if (location.query.size > 0) go();',
  'if (url.searchParams.size) go();',
  'const n = new URLSearchParams(location.search).size;',
  'const n = new URLSearchParams({ a: String(b) }).size;',
]) {
  assert.equal(red(poison).length, 1, `not caught: ${poison}`);
  assert.match(red(poison)[0], /^a\.tsx:1: /);
}
for (const fine of [
  'if (String(query) !== \'\') go();',
  'if (seen.size > 0) go();',
  'const w = query.sizes;',
  'const text = new URLSearchParams(q).toString();',
  '// query.size is missing before Safari 17',
  '/* query.size is missing before Safari 17 */',
]) assert.deepEqual(red(fine), [], `wrongly caught: ${fine}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-query-size-'));
const run = () => execFileSync(process.execPath, [script, dir], { stdio: 'pipe' });
assert.throws(run, 'an empty tree is not a clean one');
fs.writeFileSync(path.join(dir, 'a.test.ts'), 'query.size;\n');
fs.writeFileSync(path.join(dir, 'b.ts'), 'export const a = 1;\n');
run();
fs.mkdirSync(path.join(dir, 'deep'));
fs.writeFileSync(path.join(dir, 'deep', 'c.tsx'), 'if (query.size > 0) go();\n');
assert.throws(run);
fs.rmSync(dir, { recursive: true, force: true });

console.log('ok   test-query-size');
