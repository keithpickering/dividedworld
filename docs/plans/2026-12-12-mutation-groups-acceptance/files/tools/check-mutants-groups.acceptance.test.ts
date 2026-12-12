/**
 * Acceptance tests for the vitest groups (Task 2): `vitestGroups` and `estimateMinutes` on literals, and `checkMutants`
 * driven through its `stryker` option with a stand-in script, on a scratch git repository. Boundary:
 * tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMutants, defaultConcurrency, estimateMinutes, globEscape, vitestGroups } from './check-mutants.mjs';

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

/* ---- vitestGroups ---- */

test('vitestGroups: five files in two groups, round robin over the sorted list', () => {
  assert.deepEqual(vitestGroups(['c', 'a', 'b', 'e', 'd'], 2), [['a', 'c', 'e'], ['b', 'd']]);
});

test('vitestGroups: no more groups than files', () => {
  assert.deepEqual(vitestGroups(['a', 'b'], 4), [['a'], ['b']]);
});

test('vitestGroups: no files, no groups', () => {
  assert.deepEqual(vitestGroups([], 4), []);
});

test('vitestGroups: duplicates are dropped', () => {
  assert.deepEqual(vitestGroups(['b', 'a', 'a'], 1), [['a', 'b']]);
});

test('vitestGroups: workers of 0 make one group', () => {
  assert.deepEqual(vitestGroups(['a', 'b', 'c'], 0), [['a', 'b', 'c']]);
});

test('vitestGroups: sorted in JavaScript string order, capitals before lower case', () => {
  assert.deepEqual(vitestGroups(['web/a.test.tsx', 'web/Z.test.tsx', 'engine/x.test.tsx'], 3), [['engine/x.test.tsx'], ['web/Z.test.tsx'], ['web/a.test.tsx']]);
});

test('vitestGroups: a fractional workers count is floored', () => {
  assert.deepEqual(vitestGroups(['a', 'b', 'c'], 2.7), [['a', 'c'], ['b']]);
});

test('vitestGroups: negative workers make one group', () => {
  assert.deepEqual(vitestGroups(['a', 'b', 'c'], -3), [['a', 'b', 'c']]);
});

/* ---- estimateMinutes ---- */

const M = 60_000;
const one = { mutantMs: 4 * M, dryRunMs: M, spentMs: M };
const pa = { mutantMs: 4 * M, dryRunMs: 2 * M, spentMs: 3 * M, phase: 'vitest' };
const pb = { mutantMs: 8 * M, dryRunMs: 5 * M, spentMs: 6 * M, phase: 'vitest' };

test('[holds] estimateMinutes: a run with no phase is a phase of its own', () => {
  assert.equal(estimateMinutes([one], 4), 3);
});

test('estimateMinutes: runs of one phase cost the largest spent, the largest dry run, and their mutants summed over the workers', () => {
  assert.equal(estimateMinutes([pa, pb], 4), 14);
});

test('estimateMinutes: a phase and a run with no phase are summed', () => {
  assert.equal(estimateMinutes([pa, pb, one], 4), 17);
});

test('[holds] estimateMinutes: the same two runs with no phase are two phases', () => {
  assert.equal(estimateMinutes([{ ...pa, phase: undefined }, { ...pb, phase: undefined }], 4), 19);
});

test('[holds] estimateMinutes: no workers count as one', () => {
  assert.equal(estimateMinutes([one], 0), 6);
});

/* ---- checkMutants and the groups ---- */

const vitestRuns = (all: Run[], dry: boolean) => all.filter((r) => r.cfg.testRunner === 'vitest' && Boolean(r.cfg.dryRunOnly) === dry);
const groupsOf = (rs: Run[]) => rs.map((r) => JSON.stringify(r.cfg.testFiles)).sort();
const key = (g: string[][]) => g.map((x) => JSON.stringify(x.map(globEscape))).sort();
const overlap = (a: Run, b: Run) => a.start < b.end && b.start < a.end;
const importers = (names: string[], mod: string) => Object.fromEntries(names.map((n) => [n, importer(mod)]));

test('checkMutants: workers 2 and five test files make two dry runs at once, then two real runs on the same groups', async () => {
  /* sorted: [t3], t1, t2, t4, t5 ('[' sorts before 't'), so the groups are [[t3], t2, t5] and [t1, t4] */
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/[t3].test.tsx', 'engine/t4.test.tsx', 'engine/t5.test.tsx'];
  const expected = [['engine/[t3].test.tsx', 'engine/t2.test.tsx', 'engine/t5.test.tsx'], ['engine/t1.test.tsx', 'engine/t4.test.tsx']];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, vitestDrySleepMs: 600, realSleepMs: 600 }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    const all = runs();
    const dry = vitestRuns(all, true);
    const real = vitestRuns(all, false);
    assert.equal(dry.length, 2, `vitest dry runs: ${dry.length}`);
    assert.deepEqual(groupsOf(dry), key(expected));
    assert.deepEqual(dry[0].cfg.mutate, dry[1].cfg.mutate);
    assert.ok(overlap(dry[0], dry[1]), `the dry runs do not overlap: ${dry.map((r) => `${r.start}-${r.end}`).join(' ')}`);
    for (const r of dry) assert.equal(r.env.TZ, 'America/Los_Angeles');
    assert.equal(real.length, 2, `vitest real runs: ${real.length}`);
    assert.deepEqual(groupsOf(real), groupsOf(dry));
    for (const r of real) assert.deepEqual(r.cfg.mutate, dry[0].cfg.mutate);
    assert.ok(overlap(real[0], real[1]), `the real runs do not overlap: ${real.map((r) => `${r.start}-${r.end}`).join(' ')}`);
  });
});

test('checkMutants: workers 4 and two test files make two groups, not four', async () => {
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 4, log: () => {} });
    const all = runs();
    assert.equal(vitestRuns(all, true).length, 2);
    assert.equal(vitestRuns(all, false).length, 2);
    assert.deepEqual(groupsOf(vitestRuns(all, true)), key([['engine/t1.test.tsx'], ['engine/t2.test.tsx']]));
  });
});

test('checkMutants: without workers the groups number the default concurrency, at most one for each file', async () => {
  const tests = Array.from({ length: 12 }, (_, i) => `engine/t${String(i).padStart(2, '0')}.test.tsx`);
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, log: () => {} });
    assert.equal(vitestRuns(runs(), true).length, Math.min(defaultConcurrency(os.availableParallelism()), 12));
  });
});

test('checkMutants: the estimate spreads the groups\' mutants over workers, not over the number of groups', async () => {
  /* two groups of three mutants, each priced at 600,000 ms + 800 ms overhead: 3,604,800 ms over 4 workers is 15.02 minutes */
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, testMs: 600_000 }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 4, log: () => {} });
    assert.equal(vitestRuns(runs(), true).length, 2);
    assert.ok(typeof r.estimate === 'number' && r.estimate > 15 && r.estimate < 16, `estimate: ${r.estimate}`);
  });
});

const mut = (mutatorName: string, status: string, line: number, column: number): Mutant => ({ mutatorName, status, line, column });
const reportOf = (...ms: Mutant[]) => ({ 'engine/a.ts': ms });

test('checkMutants: a mutant is a survivor only if every group gives it Survived or NoCoverage', async () => {
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  const g1 = reportOf(mut('BooleanLiteral', 'Survived', 2, 1), mut('ConditionalExpression', 'Survived', 2, 5), mut('StringLiteral', 'NoCoverage', 3, 1), mut('EqualityOperator', 'Killed', 3, 5), mut('ArithmeticOperator', 'Killed', 3, 9));
  const g2 = reportOf(mut('BooleanLiteral', 'Killed', 2, 1), mut('ConditionalExpression', 'Survived', 2, 5), mut('StringLiteral', 'Survived', 3, 1), mut('EqualityOperator', 'Killed', 3, 5), mut('ArithmeticOperator', 'Survived', 3, 9));
  const behavior: Behavior = { counts: { 'engine/a.ts': 5 }, byFirstTest: { 'engine/t1.test.tsx': g1, 'engine/t2.test.tsx': g2 } };
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, behavior, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.deepEqual(r.survivors.map((s) => s.key).sort(), ['engine/a.ts:2:5 ConditionalExpression', 'engine/a.ts:3:1 StringLiteral']);
    assert.equal(r.ok, false);
    const answered = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {}, answersText: '## Equivalent mutants\n- engine/a.ts:2:5 ConditionalExpression: equivalent\n- engine/a.ts:3:1 StringLiteral: equivalent\n' });
    assert.deepEqual(answered.survivors.map((s) => s.key).sort(), ['engine/a.ts:2:5 ConditionalExpression', 'engine/a.ts:3:1 StringLiteral']);
    assert.equal(answered.ok, true);
    assert.deepEqual(answered.problems, []);
  });
});

test('checkMutants: a group whose dry run timed out is a problem naming it, and no real run starts', async () => {
  /* five files, two groups: group 2 of 2 is t2 and t4 */
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/t3.test.tsx', 'engine/t4.test.tsx', 'engine/t5.test.tsx'];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, timeoutIfTestFile: 'engine/t2.test.tsx' }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p) => p.includes('vitest 2/2') && p.includes('timed out')), JSON.stringify(r.problems));
    assert.equal(runs().filter((x) => !x.cfg.dryRunOnly).length, 0, 'a real run started');
  });
});

test('[holds] checkMutants: a changed file with node tests only is mutated in one command run, as before', async () => {
  const tests = ['engine/n1.test.ts', 'engine/n2.test.ts', 'engine/n3.test.ts'];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 3, log: () => {} });
    const later = runs().filter((x) => x.cfg.logLevel !== 'debug');
    assert.equal(later.filter((x) => x.cfg.testRunner === 'vitest').length, 0);
    assert.equal(later.filter((x) => x.cfg.testRunner === 'command' && x.cfg.dryRunOnly).length, 1);
    assert.equal(later.filter((x) => x.cfg.testRunner === 'command' && !x.cfg.dryRunOnly).length, 1);
    assert.equal(r.ok, true);
  });
});

test('checkMutants: node tests next to vitest tests stay one command run beside the vitest groups', async () => {
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/n1.test.ts'];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    const later = runs().filter((x) => x.cfg.logLevel !== 'debug');
    assert.equal(vitestRuns(later, true).length, 2);
    assert.equal(vitestRuns(later, false).length, 2);
    const command = later.filter((x) => x.cfg.testRunner === 'command');
    assert.equal(command.filter((x) => x.cfg.dryRunOnly).length, 1);
    assert.equal(command.filter((x) => !x.cfg.dryRunOnly).length, 1);
    assert.ok(command.every((x) => x.cfg.commandRunner.command.includes('n1.test.ts') && !x.cfg.commandRunner.command.includes('t1.test.tsx')));
  });
});
