/* tools/test-hype.mjs's refusal for each glob on its own: one folder's tests passing never covers for the other's having none. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-hype.mjs');
const passing = "import { test } from 'node:test';\ntest('t', () => {});\n";

/** Runs test-hype over two folders, each with the files given; returns its exit status and stderr. */
function run(a, b) {
  const root = mkdtempSync(path.join(tmpdir(), 'test-hype-globs-'));
  try {
    const globs = [['a', a], ['b', b]].map(([name, files]) => {
      const dir = path.join(root, name);
      mkdirSync(dir);
      for (const [f, text] of Object.entries(files)) writeFileSync(path.join(dir, f), text);
      return `${dir}/*.test.mjs`;
    });
    /* Run as a top-level `node --test`: the context this test runs in would make the inner run report to it instead. */
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(process.execPath, [runner, ...globs], { encoding: 'utf8', env });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('two globs that both run a test pass', () => {
  assert.equal(run({ 'x.test.mjs': passing }, { 'y.test.mjs': passing }).status, 0);
});

test('a glob that matches nothing is refused even when the other glob ran its tests', () => {
  const r = run({ 'x.test.mjs': passing }, {});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no test ran for .*[/]b[/]\*\.test\.mjs/u);
});

test('a glob whose files hold no test is refused even when the other glob ran its tests', () => {
  const r = run({ 'x.test.mjs': 'export {};\n' }, { 'y.test.mjs': passing });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no test ran for .*[/]a[/]\*\.test\.mjs/u);
});
