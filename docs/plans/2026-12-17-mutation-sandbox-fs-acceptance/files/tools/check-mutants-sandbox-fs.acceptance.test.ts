/**
 * Acceptance tests for the vitest sandbox's file access (Task 1): `VITEST_SANDBOX_CONFIG`, `writeVitestConfig`,
 * `strykerConfig`'s vitest config file, and `checkMutants` with the real Stryker on scratch git repositories whose
 * node_modules is a real directory of symlinks (as an installed project's is), so a package's files resolve outside
 * the sandbox Stryker copies the repository to. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { VITEST_SANDBOX_CONFIG, checkMutants, strykerConfig, writeVitestConfig } from './check-mutants.mjs';

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

/** This project's node_modules, found from this test file's folder (tools/) or the folder above it. */
const REAL_MODULES = (() => {
  for (const d of [path.resolve(import.meta.dirname, '..'), path.resolve(import.meta.dirname, '../..')]) {
    const m = path.join(d, 'node_modules');
    if (fs.existsSync(path.join(m, 'vitest'))) return fs.realpathSync(m);
  }
  throw new Error('no node_modules with vitest above ' + import.meta.dirname);
})();

type Ctx = { root: string; sha: string };

/**
 * A scratch git repository: `base` committed, then `head` committed on it. `node_modules` is a real directory with each
 * entry of this project's node_modules symlinked into it, plus the `extraModules` packages (name -> files), and is
 * ignored by git. The check diffs the working tree against the base commit, which the head's commit leaves clean.
 */
async function withRepo<T>(base: Record<string, string>, head: Record<string, string>, extraModules: Record<string, Record<string, string>>, fn: (c: Ctx) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-sandbox-fs-'));
  try {
    const root = path.join(dir, 'repo');
    fs.mkdirSync(root);
    const put = (files: Record<string, string>) => {
      for (const [f, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
        fs.writeFileSync(path.join(root, f), text);
      }
    };
    const modules = path.join(root, 'node_modules');
    fs.mkdirSync(modules);
    for (const entry of fs.readdirSync(REAL_MODULES)) fs.symlinkSync(path.join(REAL_MODULES, entry), path.join(modules, entry));
    for (const [pkg, files] of Object.entries(extraModules)) {
      for (const [f, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(modules, pkg, f)), { recursive: true });
        fs.writeFileSync(path.join(modules, pkg, f), text);
      }
    }
    git(root, 'init', '-q');
    put({ '.gitignore': 'node_modules\n', 'package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }), ...base });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    const sha = git(root, 'rev-parse', 'HEAD');
    put(head);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'head');
    return await fn({ root, sha });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const NO_LOG = () => {};
const TIMEOUT = 300_000;

/* ---- the wrapper config and the Stryker config ---- */

test('writeVitestConfig writes the wrapper into the scratch directory, and a second call returns the same path', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-sandbox-fs-scratch-'));
  try {
    assert.equal(VITEST_SANDBOX_CONFIG, 'vitest.sandbox.config.mjs');
    const first = writeVitestConfig(scratch);
    assert.equal(first, path.join(scratch, VITEST_SANDBOX_CONFIG));
    assert.ok(fs.statSync(first).isFile());
    assert.ok(fs.readFileSync(first, 'utf8').length > 0);
    const second = writeVitestConfig(scratch);
    assert.equal(second, first);
    assert.ok(fs.statSync(second).isFile());
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('writeVitestConfig replaces a file that is already there', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-sandbox-fs-scratch-'));
  try {
    fs.writeFileSync(path.join(scratch, VITEST_SANDBOX_CONFIG), 'STALE');
    const p = writeVitestConfig(scratch);
    assert.notEqual(fs.readFileSync(p, 'utf8'), 'STALE');
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test("strykerConfig: a vitest run's configFile is the wrapper in the scratch directory, an absolute path", () => {
  const scratch = path.join(os.tmpdir(), 'acc-sandbox-fs-cfg');
  const cfg: any = strykerConfig({ runner: 'vitest', mutate: ['web/enc.ts:1-2'], tests: ['web/enc.test.tsx'], scratch, name: 'vitest-1' });
  assert.equal(cfg.vitest.configFile, path.join(scratch, VITEST_SANDBOX_CONFIG));
  assert.ok(path.isAbsolute(cfg.vitest.configFile));
});

test('[holds] strykerConfig: a node run has no vitest key', () => {
  const cfg: any = strykerConfig({ runner: 'node', mutate: ['tools/a.ts:1-2'], tests: ['tools/a.test.ts'], scratch: path.join(os.tmpdir(), 'acc-sandbox-fs-cfg'), name: 'node' });
  assert.ok(!('vitest' in cfg));
});

/* ---- real Stryker runs ---- */

const WASM = '\0asm\x01\0\0\0';
const ENC_TS = [
  'export async function pick(flag: boolean): Promise<string> {',
  "  const mod = await import('fake-wasm/enc.wasm?url');",
  "  if (flag) return mod.default;",
  "  return 'none';",
  '}',
  '',
].join('\n');
const ENC_TEST = [
  "import { expect, test, vi } from 'vitest';",
  "vi.mock('fake-wasm/enc.wasm?url', () => ({ default: 'mocked-url' }));",
  "import { pick } from './enc';",
  "test('returns the url when flagged', async () => { expect(await pick(true)).toBe('mocked-url'); });",
  "test('returns none when not flagged', async () => { expect(await pick(false)).toBe('none'); });",
  '',
].join('\n');

test('checkMutants runs a vitest test of a module that imports a package file with ?url, without a Denied ID', { timeout: TIMEOUT }, async () => {
  const base = { 'vitest.config.ts': "import { defineConfig } from 'vitest/config';\nexport default defineConfig({ test: { environment: 'jsdom' } });\n" };
  const head = { 'web/enc.ts': ENC_TS, 'web/enc.test.tsx': ENC_TEST };
  const modules = { 'fake-wasm': { 'package.json': JSON.stringify({ name: 'fake-wasm', version: '1.0.0' }), 'enc.wasm': WASM } };
  await withRepo(base, head, modules, async ({ root, sha }) => {
    const logs: string[] = [];
    const r = await checkMutants({ base: sha, root, workers: 1, log: (l: string) => logs.push(l) });
    const why = JSON.stringify({ problems: r.problems, survivors: r.survivors, sample: r.sample }) + '\n' + logs.join('\n');
    assert.deepEqual(r.problems, [], why);
    assert.deepEqual(r.survivors, [], why);
    assert.ok(r.sample.length > 0, why);
    for (const p of r.problems) {
      assert.ok(!/Denied ID/.test(p), p);
      assert.ok(!/left no report/.test(p), p);
    }
  });
});

test("[holds] checkMutants runs the repository's own vitest config: its environment and setup file", { timeout: TIMEOUT }, async () => {
  const base = {
    'vitest.config.ts': "import { defineConfig } from 'vitest/config';\nexport default defineConfig({ test: { environment: 'jsdom', setupFiles: ['web/setup.ts'] } });\n",
    'web/setup.ts': "(globalThis as any).FIXTURE_FLAG = 'from-setup';\n",
  };
  const head = {
    'web/greet.ts': ["export function greet(loud: boolean): string {", "  if (loud) return 'HEY';", "  return 'hey';", '}', ''].join('\n'),
    'web/greet.test.tsx': [
      "import { expect, test } from 'vitest';",
      "import { greet } from './greet';",
      "test('the setup file ran in jsdom', () => { expect((globalThis as any).FIXTURE_FLAG).toBe('from-setup'); expect(typeof document).toBe('object'); });",
      "test('greets', () => { expect(greet(true)).toBe('HEY'); expect(greet(false)).toBe('hey'); });",
      '',
    ].join('\n'),
  };
  await withRepo(base, head, {}, async ({ root, sha }) => {
    const logs: string[] = [];
    const r = await checkMutants({ base: sha, root, workers: 1, log: (l: string) => logs.push(l) });
    const why = JSON.stringify({ problems: r.problems, survivors: r.survivors }) + '\n' + logs.join('\n');
    assert.deepEqual(r.problems, [], why);
    assert.deepEqual(r.survivors, [], why);
    assert.ok(r.sample.length > 0, why);
  });
});

test('[holds] checkMutants writes nothing into the repository', { timeout: TIMEOUT }, async () => {
  const base = { 'vitest.config.ts': "import { defineConfig } from 'vitest/config';\nexport default defineConfig({ test: { environment: 'jsdom' } });\n" };
  const head = { 'web/enc.ts': ENC_TS, 'web/enc.test.tsx': ENC_TEST };
  const modules = { 'fake-wasm': { 'package.json': JSON.stringify({ name: 'fake-wasm', version: '1.0.0' }), 'enc.wasm': WASM } };
  await withRepo(base, head, modules, async ({ root, sha }) => {
    await checkMutants({ base: sha, root, workers: 1, log: NO_LOG });
    assert.equal(git(root, 'status', '--porcelain'), '');
  });
});
