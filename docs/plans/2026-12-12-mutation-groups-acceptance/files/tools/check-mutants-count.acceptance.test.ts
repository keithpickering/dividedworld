/**
 * Acceptance tests for the count pass (Task 1): `mutantCounts` on literals, and `checkMutants` driven through its
 * `stryker` option with a stand-in script, on a scratch git repository. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMutants, globEscape, mutantCounts } from './check-mutants.mjs';

/* ---- the stand-in for Stryker, and a scratch repository ---- */

type Behavior = {
  /** mutant count of each file, for every run that lists the file in `mutate` */
  counts?: Record<string, number>;
  /** files the count pass prints no `Instrumented <path> (n mutant(s))` line for */
  omit?: string[];
  /** a vitest pass-one run whose testFiles hold this (unescaped) path prints `Initial test run timed out` */
  timeoutIfTestFile?: string;
  /** a vitest pass-one run sleeps this long */
  vitestDrySleepMs?: number;
  /** a real run sleeps this long before it writes its report */
  realSleepMs?: number;
  /** the time of the one test in a plan file */
  testMs?: number;
  /** a real run's report: file -> mutants; `byFirstTest` is keyed by the run's first testFile (unescaped) and wins over `report` */
  report?: Record<string, Mutant[]>;
  byFirstTest?: Record<string, Record<string, Mutant[]>>;
};
type Mutant = { mutatorName: string; status: string; line: number; column: number };
type Run = { cfg: any; env: { TZ?: string; plan: string | null }; start: number; end: number };

const STAND_IN = (rec: string) => `
import fs from 'node:fs';
const REC = ${JSON.stringify(rec)};
const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const b = JSON.parse(fs.readFileSync(REC + '/behavior.json', 'utf8'));
const start = Date.now();
const unesc = (s) => s.replace(/\\[([\\[\\]*?{}!])\\]/g, '$1');
const files = [...new Set(cfg.mutate.map((e) => unesc(e.replace(/:\\d+-\\d+$/, ''))))];
const count = (f) => (b.counts ?? {})[f] ?? 0;
const done = (code) => {
  fs.appendFileSync(REC + '/runs.jsonl', JSON.stringify({ cfg, env: { TZ: process.env.TZ, plan: process.env.STRYKER_PLAN_FILE ?? null }, start, end: Date.now() }) + '\\n');
  process.exit(code);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dry = (total, tests) => console.log('Initial test run succeeded. Ran ' + tests + ' tests in 1 seconds (net 100 ms, overhead 50 ms).');
if (cfg.logLevel === 'debug') {
  let total = 0;
  for (const f of files) {
    if ((b.omit ?? []).includes(f)) continue;
    total += count(f);
    console.log('11:00:00 (1) DEBUG Instrumenter Instrumented ' + f + ' (' + count(f) + ' mutant(s))');
  }
  console.log('11:00:00 (1) INFO Instrumenter Instrumented ' + files.length + ' source file(s) with ' + total + ' mutant(s)');
  dry(total, 1);
  done(0);
}
const total = files.reduce((n, f) => n + count(f), 0);
if (cfg.dryRunOnly) {
  if (cfg.testRunner === 'vitest') {
    if (b.vitestDrySleepMs) await sleep(b.vitestDrySleepMs);
    if (b.timeoutIfTestFile && (cfg.testFiles ?? []).some((f) => unesc(f) === b.timeoutIfTestFile)) {
      console.error('ERROR Initial test run timed out');
      done(1);
    }
    if (process.env.STRYKER_PLAN_FILE) {
      const ids = Array.from({ length: total }, (_, i) => String(i));
      fs.writeFileSync(process.env.STRYKER_PLAN_FILE, JSON.stringify({ tests: [{ id: 't', timeSpentMs: b.testMs ?? 10 }], perTest: { t: ids }, static: [] }));
    }
  }
  console.log('Instrumented ' + files.length + ' source file(s) with ' + total + ' mutant(s)');
  dry(total, 5);
  done(0);
}
if (b.realSleepMs) await sleep(b.realSleepMs);
const first = cfg.testFiles ? unesc(cfg.testFiles[0]) : null;
const src = (first && b.byFirstTest && b.byFirstTest[first]) || b.report || {};
const out = { files: {} };
for (const f of files) {
  out.files[f] = { mutants: (src[f] ?? []).map((m) => ({ mutatorName: m.mutatorName, status: m.status, location: { start: { line: m.line, column: m.column } } })) };
}
fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify(out));
done(0);
`;

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

/** A scratch repository: `base` committed, then `head` written over it (the working-tree change checkMutants diffs). */
async function withRepo<T>(base: Record<string, string>, head: Record<string, string>, behavior: Behavior, fn: (c: { root: string; sha: string; stryker: string; runs: () => Run[] }) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-mutants-'));
  try {
    const root = path.join(dir, 'repo');
    const rec = path.join(dir, 'rec');
    fs.mkdirSync(root);
    fs.mkdirSync(rec);
    const put = (files: Record<string, string>) => {
      for (const [f, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
        fs.writeFileSync(path.join(root, f), text);
      }
    };
    git(root, 'init', '-q');
    put(base);
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'base');
    const sha = git(root, 'rev-parse', 'HEAD');
    put(head);
    fs.writeFileSync(path.join(rec, 'behavior.json'), JSON.stringify(behavior));
    const stryker = path.join(dir, 'stryker.mjs');
    fs.writeFileSync(stryker, STAND_IN(rec));
    const runs = (): Run[] => {
      const f = path.join(rec, 'runs.jsonl');
      if (!fs.existsSync(f)) return [];
      return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).sort((a: Run, b: Run) => a.start - b.start);
    };
    return await fn({ root, sha, stryker, runs });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** A module whose lines 2 and 3 are the change. */
const BASE_SRC = 'export const x = 1;\n';
const HEAD_SRC = 'export const x = 1;\nexport const y = 2;\nexport const z = 3;\n';
const importer = (mod: string) => `import { x } from './${mod}';\nexport const used = x;\n`;

/* ---- mutantCounts ---- */

const wrap = (s: string) => `\u001b[32m${s}\u001b[39m`;
const lines = (...l: string[]) => l.join('\n') + '\n';

test('mutantCounts: per-file lines that add up to the total give each file its count', () => {
  const log = lines('Instrumented 2 source file(s) with 7 mutant(s)', 'Instrumented engine/a.ts (7 mutant(s))', 'Instrumented engine/b.ts (0 mutant(s))');
  assert.deepEqual(mutantCounts(log, ['engine/a.ts', 'engine/b.ts']), { counts: { 'engine/a.ts': 7, 'engine/b.ts': 0 } });
});

test('mutantCounts: a line after a log prefix is read, in any order of total and lines', () => {
  const log = lines('11:00:00 (1) DEBUG Instrumenter Instrumented engine/a.ts (7 mutant(s))', '11:00:00 (1) DEBUG Instrumenter Instrumented engine/b.ts (0 mutant(s))', '11:00:00 (1) INFO Instrumenter Instrumented 2 source file(s) with 7 mutant(s)');
  assert.deepEqual(mutantCounts(log, ['engine/a.ts', 'engine/b.ts']), { counts: { 'engine/a.ts': 7, 'engine/b.ts': 0 } });
});

test('mutantCounts: ANSI color codes around each line are ignored', () => {
  const log = lines(wrap('Instrumented 2 source file(s) with 7 mutant(s)'), wrap('Instrumented engine/a.ts (7 mutant(s))'), wrap('Instrumented engine/b.ts (0 mutant(s))'));
  assert.deepEqual(mutantCounts(log, ['engine/a.ts', 'engine/b.ts']), { counts: { 'engine/a.ts': 7, 'engine/b.ts': 0 } });
});

test('mutantCounts: a path with spaces and brackets is read whole', () => {
  const log = lines('Instrumented 1 source file(s) with 3 mutant(s)', 'Instrumented web/my dir/[id].tsx (3 mutant(s))');
  assert.deepEqual(mutantCounts(log, ['web/my dir/[id].tsx']), { counts: { 'web/my dir/[id].tsx': 3 } });
});

test('mutantCounts: counts holds exactly the keys of files, and the sum is over every per-file line in the log', () => {
  const log = lines('Instrumented 2 source file(s) with 9 mutant(s)', 'Instrumented engine/a.ts (7 mutant(s))', 'Instrumented engine/c.ts (2 mutant(s))');
  assert.deepEqual(mutantCounts(log, ['engine/a.ts']), { counts: { 'engine/a.ts': 7 } });
});

test('mutantCounts: a file with no line is a problem that names it', () => {
  const r = mutantCounts(lines('Instrumented 1 source file(s) with 7 mutant(s)', 'Instrumented engine/a.ts (7 mutant(s))'), ['engine/a.ts', 'engine/b.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
  assert.match((r as { problem: string }).problem, /engine\/b\.ts/);
});

test('mutantCounts: lines that do not add up to the total are a problem that names both sums', () => {
  const r = mutantCounts(lines('Instrumented 2 source file(s) with 9 mutant(s)', 'Instrumented engine/a.ts (7 mutant(s))', 'Instrumented engine/b.ts (0 mutant(s))'), ['engine/a.ts', 'engine/b.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
  assert.match((r as { problem: string }).problem, /7/);
  assert.match((r as { problem: string }).problem, /9/);
});

test('mutantCounts: no total line is a problem', () => {
  const r = mutantCounts(lines('Instrumented engine/a.ts (7 mutant(s))'), ['engine/a.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
});

test('mutantCounts: a line for another path that starts with the file is not the file\'s line', () => {
  const r = mutantCounts(lines('Instrumented 1 source file(s) with 2 mutant(s)', 'Instrumented engine/a.tsx (2 mutant(s))'), ['engine/a.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
  assert.match((r as { problem: string }).problem, /engine\/a\.ts/);
});

test('mutantCounts: two total lines are a problem', () => {
  const r = mutantCounts(lines('Instrumented 1 source file(s) with 2 mutant(s)', 'Instrumented 1 source file(s) with 2 mutant(s)', 'Instrumented engine/a.ts (2 mutant(s))'), ['engine/a.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
});

test('mutantCounts: a file counted twice is a problem that names it, even when the sum matches the total', () => {
  const r = mutantCounts(lines('Instrumented 1 source file(s) with 4 mutant(s)', 'Instrumented engine/a.ts (2 mutant(s))', 'Instrumented engine/a.ts (2 mutant(s))'), ['engine/a.ts']);
  assert.ok('problem' in r, JSON.stringify(r));
  assert.match((r as { problem: string }).problem, /engine\/a\.ts/);
});

/* ---- checkMutants and the count pass ---- */

const isCount = (r: Run) => r.cfg.logLevel === 'debug';

test('checkMutants: the count pass is the first run, the only debug-level one, a command run that only counts, over every changed range', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'web/my dir/[id].tsx': BASE_SRC, 'engine/ta.test.tsx': importer('a') };
  const head = { 'engine/a.ts': HEAD_SRC, 'web/my dir/[id].tsx': HEAD_SRC };
  await withRepo(base, head, { counts: { 'engine/a.ts': 3, 'web/my dir/[id].tsx': 2 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, log: () => {} });
    const all = runs();
    assert.ok(all.length >= 2, `runs: ${all.length}`);
    assert.ok(isCount(all[0]), `the first run is not the count pass: ${JSON.stringify(all[0].cfg.logLevel)}`);
    assert.equal(all.filter(isCount).length, 1);
    for (const r of all.slice(1)) assert.ok(all[0].end <= r.start, `the count pass ended at ${all[0].end}, after another run started at ${r.start}`);
    assert.equal(all[0].cfg.testRunner, 'command');
    assert.equal(all[0].cfg.dryRunOnly, true);
    assert.deepEqual([...all[0].cfg.mutate].sort(), [`${globEscape('engine/a.ts')}:2-3`, `${globEscape('web/my dir/[id].tsx')}:2-3`].sort());
  });
});

test('checkMutants: a changed file with 0 mutants, and the vitest test that imports only it, are in no later run', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, 'engine/ta.test.tsx': importer('a'), 'engine/tb.test.tsx': importer('b') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC };
  await withRepo(base, head, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 0 } }, async ({ root, sha, stryker, runs }) => {
    const out: string[] = [];
    await checkMutants({ base: sha, root, stryker, log: (l) => out.push(l) });
    const all = runs();
    assert.ok(isCount(all[0]), 'the first run is not the count pass');
    const later = all.slice(1);
    assert.ok(later.length > 0 && later.some((r) => JSON.stringify(r.cfg).includes('engine/a.ts')), 'engine/a.ts is mutated after the count pass');
    for (const r of later) {
      const text = JSON.stringify(r.cfg);
      assert.ok(!text.includes('engine/b.ts'), `engine/b.ts is in a later run's config: ${text}`);
      assert.ok(!text.includes('tb.test.tsx'), `tb.test.tsx is in a later run's config: ${text}`);
    }
    assert.ok(out.some((l) => l.includes('engine/b.ts') && l.includes('0 mutants')), `no log line holds engine/b.ts and "0 mutants":\n${out.join('\n')}`);
  });
});

test('checkMutants: a changed file with 0 mutants, and the node test that imports only it, are in no later run', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/n.ts': BASE_SRC, 'engine/ta.test.tsx': importer('a'), 'engine/n.test.ts': importer('n') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/n.ts': HEAD_SRC };
  await withRepo(base, head, { counts: { 'engine/a.ts': 3, 'engine/n.ts': 0 } }, async ({ root, sha, stryker, runs }) => {
    const out: string[] = [];
    await checkMutants({ base: sha, root, stryker, log: (l) => out.push(l) });
    const all = runs();
    assert.ok(isCount(all[0]), 'the first run is not the count pass');
    for (const r of all.slice(1)) {
      const text = JSON.stringify(r.cfg);
      assert.ok(!text.includes('engine/n.ts'), `engine/n.ts is in a later run's config: ${text}`);
      assert.ok(!text.includes('n.test.ts'), `n.test.ts is in a later run's command: ${text}`);
    }
    assert.ok(out.some((l) => l.includes('engine/n.ts') && l.includes('0 mutants')), `no log line holds engine/n.ts and "0 mutants":\n${out.join('\n')}`);
  });
});

test('checkMutants: a test file that imports a 0-mutant file and a file with mutants stays in the run, and the 0-mutant file is not mutated', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, 'engine/tab.test.tsx': 'import { x } from \'./a\';\nimport { x as y } from \'./b\';\nexport const used = [x, y];\n' };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC };
  await withRepo(base, head, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 0 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, log: () => {} });
    const all = runs();
    assert.ok(isCount(all[0]), 'the first run is not the count pass');
    const later = all.slice(1);
    assert.ok(later.length > 0);
    for (const r of later) {
      const text = JSON.stringify(r.cfg);
      assert.ok(text.includes('engine/tab.test.tsx'), `tab.test.tsx is missing from a later run: ${text}`);
      assert.ok(!text.includes('engine/b.ts'), `engine/b.ts is in a later run's config: ${text}`);
    }
  });
});

test('checkMutants: when every changed file has 0 mutants the count pass is the only run, ok, and an answer is stale', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/ta.test.tsx': importer('a') };
  const head = { 'engine/a.ts': HEAD_SRC };
  const answersText = '## Equivalent mutants\n- engine/a.ts:2:1 BooleanLiteral: it was never a mutant\n';
  await withRepo(base, head, { counts: { 'engine/a.ts': 0 } }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, answersText, log: () => {} });
    const all = runs();
    assert.equal(all.length, 1, `runs: ${all.length}`);
    assert.ok(isCount(all[0]));
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.equal(r.stale.length, 1);
    assert.match(r.stale[0], /engine\/a\.ts:2:1 BooleanLiteral/);
  });
});

test('checkMutants: a count log that fails mutantCounts is one problem naming the file, and no other run starts', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, 'engine/ta.test.tsx': importer('a'), 'engine/tb.test.tsx': importer('b') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC };
  await withRepo(base, head, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 2 }, omit: ['engine/b.ts'] }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: () => {} });
    assert.equal(r.ok, false);
    assert.equal(r.problems.length, 1, JSON.stringify(r.problems));
    assert.match(r.problems[0], /engine\/b\.ts/);
    const all = runs();
    assert.equal(all.length, 1, `runs: ${all.length}`);
    assert.ok(isCount(all[0]));
  });
});

test('[holds] checkMutants: with no changed lines no Stryker run starts', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/ta.test.tsx': importer('a') };
  await withRepo(base, {}, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: () => {} });
    assert.equal(r.ok, true);
    assert.equal(runs().length, 0);
  });
});

