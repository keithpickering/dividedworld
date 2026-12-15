/**
 * Acceptance tests for the test budget (Task 2): `rankTests`, `budgetTests`, the budgets' values, and `checkMutants`
 * with its `testBudget` option, driven through its `stryker` option with a stand-in script on a scratch git repository.
 * Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NODE_TEST_BUDGET, VITEST_TEST_BUDGET, budgetTests, checkMutants, enumerateMutants, globEscape, rankTests, sampleMutants } from './check-mutants.mjs';

type Candidate = { file: string; line: number; column: number; endLine: number; endColumn: number; mutatorName: string; replacement: string };
type Behavior = {
  /** every candidate the instrumenter lists for the changed files (the stand-in reports the ones at a sampled location) */
  candidates: Candidate[];
  /** the picks' ids, `path:line:column mutator` */
  pickIds: string[];
  /**
   * A pick's status, by id; Killed when absent. 'Static' is reported as `status: 'Ignored', static: true`; 'IgnoredNoStatic'
   * as `status: 'Ignored'` with no `static`; 'IgnoredNotStatic' as `status: 'Ignored', static: false`.
   */
  statuses?: Record<string, string>;
  /** a pick's status by the run's first testFile (unescaped), winning over `statuses` */
  byFirstTest?: Record<string, Record<string, string>>;
  /** a pick's status by the run's testRunner ('vitest' or 'command'), winning over `byFirstTest` and `statuses` */
  byRunner?: Record<string, Record<string, string>>;
};
type Run = { cfg: any; start: number };

/* The stand-in for Stryker: `node <this file> run <config.json>`. It records each run's config and writes a report for
   the picks in its STRYKER_SAMPLE_FILE. A report's mutant may carry `static: true`, with status `Ignored`. */
const STAND_IN = (rec: string) => `
import fs from 'node:fs';
const REC = ${JSON.stringify(rec)};
const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const b = JSON.parse(fs.readFileSync(REC + '/behavior.json', 'utf8'));
const id = process.pid + '-' + Date.now();
const unesc = (s) => s.replace(/\\[([\\[\\]*?{}!])\\]/g, '$1');
let sample = null;
try { sample = JSON.parse(fs.readFileSync(process.env.STRYKER_SAMPLE_FILE, 'utf8')); } catch { /* none */ }
fs.appendFileSync(REC + '/runs.jsonl', JSON.stringify({ id, cfg, start: Date.now() }) + '\\n');
if (cfg.dryRunOnly || cfg.logLevel === 'debug') { console.error('stand-in: a run that is not a real run'); process.exit(1); }
const first = cfg.testFiles ? unesc(cfg.testFiles[0]) : null;
const files = [...new Set(cfg.mutate.map((e) => unesc(e.replace(/:\\d+(?::\\d+)?-\\d+(?::\\d+)?$/, ''))))];
const status = (key) => (b.byRunner?.[cfg.testRunner]?.[key] ?? (first && b.byFirstTest?.[first]?.[key]) ?? b.statuses?.[key] ?? 'Killed');
const out = { files: {} };
for (const f of files) {
  const mutants = [];
  for (const s of (sample ?? []).filter((x) => x.file === f)) {
    const line = s.start.line;
    const column = s.start.column + 1;
    for (const c of b.candidates.filter((x) => x.file === f && x.line === line && x.column === column)) {
      const key = f + ':' + line + ':' + column + ' ' + c.mutatorName;
      const pick = (b.pickIds ?? []).includes(key);
      const st = pick ? status(key) : 'Survived';
      const m = { mutatorName: c.mutatorName, replacement: c.replacement, status: st, location: { start: { line, column } } };
      if (st === 'Static') { m.status = 'Ignored'; m.static = true; }
      if (st === 'IgnoredNoStatic') m.status = 'Ignored';
      if (st === 'IgnoredNotStatic') { m.status = 'Ignored'; m.static = false; }
      mutants.push(m);
    }
  }
  out.files[f] = { mutants };
}
fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify(out));
process.exit(0);
`;

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

type Ctx = { dir: string; root: string; sha: string; stryker: string; runs: () => Run[] };

/** A scratch repository: `base` committed, then `head` written over it (the working-tree change checkMutants diffs). */
async function withRepo<T>(base: Record<string, string>, head: Record<string, string>, behavior: Behavior, fn: (c: Ctx) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-pick-cost-'));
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
      return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).sort((a, b) => a.start - b.start);
    };
    return await fn({ dir, root, sha, stryker, runs });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const G_TS = [
  "export const NAME = 'kay';",
  'export const LOUD = `${NAME}!`;',
  'export function greet(age: number): string {',
  "  return age >= 18 ? 'hello' : 'hi';",
  '}',
  "export class Box { label = 'box'; }",
  '',
].join('\n');
const H_TS = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n';
/** only module-level strings */
const S_TS = "export const NAME = 'kay';\nexport const LOUD = `${NAME}!`;\n";
const OLD = '// old\n';
const importer = (mod: string) => `import { x } from './${mod}';\nexport const used = 1;\n`;
const lines = (text: string) => text.split('\n').length - 1;

/** The check's own picks for files that are written whole (so each is one changed range, 1 to its last line). */
async function picksOf(files: Record<string, string>): Promise<{ candidates: Candidate[]; picks: Candidate[] }> {
  const read = (f: string) => files[f] ?? null;
  const r = await enumerateMutants(Object.keys(files).map((file) => ({ file, ranges: [[1, lines(files[file])]] as [number, number][] })), read);
  assert.ok('candidates' in r, JSON.stringify(r));
  return { candidates: r.candidates, picks: sampleMutants(r.candidates, read) };
}
const idOf = (c: Candidate) => `${c.file}:${c.line}:${c.column} ${c.mutatorName}`;
const behaviorFor = (x: { candidates: Candidate[]; picks: Candidate[] }, more: Partial<Behavior> = {}): Behavior => ({ candidates: x.candidates, pickIds: x.picks.map(idOf), ...more });

const NO_LOG = () => {};
const shuffled = <T>(xs: T[], seed: number): T[] => xs.map((x, i) => [x, Math.sin(i * 12.9898 + seed) * 43758.5453 % 1] as const).sort((p, q) => p[1] - q[1]).map((p) => p[0]);

/* ---- the budgets ---- */

test('[holds] the budgets are 120 vitest test files and 40 node test files', () => {
  assert.equal(VITEST_TEST_BUDGET, 120);
  assert.equal(NODE_TEST_BUDGET, 40);
});

/* ---- rankTests ---- */

test('rankTests: a namesake first, then more shared leading folders, then path order', () => {
  const tests = ['web/src/App.test.tsx', 'engine/ui/data/api.test.ts', 'engine/ui/log/Log.test.tsx', 'engine/ui/data/fake.test.ts', 'engine/rules/api.acceptance.test.ts', 'engine/ui/board/Board.test.tsx'];
  const want = ['engine/ui/data/api.test.ts', 'engine/rules/api.acceptance.test.ts', 'engine/ui/data/fake.test.ts', 'engine/ui/board/Board.test.tsx', 'engine/ui/log/Log.test.tsx', 'web/src/App.test.tsx'];
  assert.deepEqual(rankTests('engine/ui/data/api.ts', tests), want);
  assert.deepEqual(rankTests('engine/ui/data/api.ts', shuffled(tests, 1)), want);
  assert.deepEqual(rankTests('engine/ui/data/api.ts', [...tests].reverse()), want);
});

test('rankTests: no tests, no result', () => {
  assert.deepEqual(rankTests('engine/ui/data/api.ts', []), []);
});

test('rankTests: tests with no folder share no folder with the file, so they go in path order', () => {
  assert.deepEqual(rankTests('engine/ui/data/api.ts', ['b.test.ts', 'a.test.ts']), ['a.test.ts', 'b.test.ts']);
});

test('rankTests: namesakes are ranked among themselves by shared folders, then path; duplicates are dropped', () => {
  const tests = ['web/api.test.ts', 'engine/ui/api.test.ts', 'engine/ui/data/api.test.ts', 'engine/ui/data/api.test.ts', 'engine/x/api.acceptance.test.ts', 'engine/ui/data/other.test.ts'];
  assert.deepEqual(rankTests('engine/ui/data/api.ts', tests), [
    'engine/ui/data/api.test.ts', 'engine/ui/api.test.ts', 'engine/x/api.acceptance.test.ts', 'web/api.test.ts', 'engine/ui/data/other.test.ts',
  ]);
});

test('rankTests: a namesake is judged by the base name up to its first dot', () => {
  assert.deepEqual(rankTests('engine/a/api.ts', ['engine/a/apis.test.ts', 'engine/a/z/api.x.y.test.ts', 'engine/a/api2.test.ts']), [
    'engine/a/z/api.x.y.test.ts', 'engine/a/api2.test.ts', 'engine/a/apis.test.ts',
  ]);
});

/* ---- budgetTests ---- */

const A = ['web/w.test.ts', 'engine/x2.test.ts', 'engine/a.test.ts', 'engine/x1.test.ts', 'engine/x3.test.ts'];
const B = ['web/w.test.ts', 'engine/b.test.ts', 'web/v.test.ts', 'engine/x1.test.ts'];
const LISTS = [{ file: 'engine/a.ts', tests: A }, { file: 'engine/b.ts', tests: B }];
const run = (prTests: string[], budget: number, lists = LISTS) => budgetTests(lists, prTests, budget);

test('budgetTests: a PR test in a list is chosen first, then each file adds its first, then round-robin (budget 4)', () => {
  assert.deepEqual(run(['web/v.test.ts'], 4), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/x1.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'engine/x1.test.ts', 'web/v.test.ts'] },
  ]);
});

test('budgetTests: the PR\'s tests and each file\'s first hold past the budget (budget 1)', () => {
  assert.deepEqual(run(['web/v.test.ts'], 1), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'web/v.test.ts'] },
  ]);
});

test('budgetTests: no PR tests, budget 2: each file has its first test', () => {
  assert.deepEqual(run([], 2), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts'] },
  ]);
});

test('budgetTests: no PR tests, budget 3: the round-robin adds one test, which both files that list it share', () => {
  assert.deepEqual(run([], 3), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/x1.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'engine/x1.test.ts'] },
  ]);
});

test('budgetTests: a budget of 100 chooses every test, in rank order', () => {
  assert.deepEqual(run([], 100), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/x1.test.ts', 'engine/x2.test.ts', 'engine/x3.test.ts', 'web/w.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'engine/x1.test.ts', 'web/v.test.ts', 'web/w.test.ts'] },
  ]);
});

test('budgetTests: a PR test in no list is not chosen', () => {
  assert.deepEqual(run(['tools/elsewhere.test.ts'], 2), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts'] },
  ]);
});

test('budgetTests: a file with no tests gets [], and no lists give []', () => {
  assert.deepEqual(run([], 5, [{ file: 'engine/a.ts', tests: A }, { file: 'engine/z.ts', tests: [] }]).map((e) => e.file), ['engine/a.ts', 'engine/z.ts']);
  assert.deepEqual(run([], 5, [{ file: 'engine/a.ts', tests: A }, { file: 'engine/z.ts', tests: [] }])[1], { file: 'engine/z.ts', tests: [] });
  assert.deepEqual(budgetTests([], [], 5), []);
  assert.deepEqual(budgetTests([], ['web/v.test.ts'], 0), []);
});

test('budgetTests: the result does not depend on the order of the lists, of each tests, or of prTests', () => {
  const want = run(['web/v.test.ts', 'web/w.test.ts'], 4);
  assert.deepEqual(want.map((e) => e.file), ['engine/a.ts', 'engine/b.ts']);
  for (const seed of [1, 2, 3]) {
    const lists = shuffled([{ file: 'engine/a.ts', tests: shuffled(A, seed) }, { file: 'engine/b.ts', tests: shuffled(B, seed + 7) }], seed);
    assert.deepEqual(budgetTests(lists, shuffled(['web/v.test.ts', 'web/w.test.ts'], seed), 4), want);
  }
});

test('budgetTests: a budget of 2.9 acts as 2; NaN and -1 act as 0', () => {
  const two = run([], 2);
  assert.deepEqual(two, [{ file: 'engine/a.ts', tests: ['engine/a.test.ts'] }, { file: 'engine/b.ts', tests: ['engine/b.test.ts'] }]);
  assert.deepEqual(run([], 2.9), two);
  const three = run([], 3);
  assert.notDeepEqual(three, two);
  assert.deepEqual(run([], NaN), two);
  assert.deepEqual(run([], -1), two);
  assert.deepEqual(run([], 0), two);
  assert.deepEqual(run([], 3.9), three);
});

test('budgetTests: round-robin takes one test from each file in each round, in path order', () => {
  const lists = [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/a1.test.ts', 'engine/a2.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'engine/b1.test.ts', 'engine/b2.test.ts'] },
  ];
  assert.deepEqual(budgetTests(lists, [], 4), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/a1.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts', 'engine/b1.test.ts'] },
  ]);
  assert.deepEqual(budgetTests(lists, [], 3), [
    { file: 'engine/a.ts', tests: ['engine/a.test.ts', 'engine/a1.test.ts'] },
    { file: 'engine/b.ts', tests: ['engine/b.test.ts'] },
  ]);
});

/* ---- checkMutants ---- */

const imports = (from: string, mod: string) => {
  const rel = path.posix.relative(path.posix.dirname(from), mod.replace(/\.ts$/, ''));
  return `import { x } from '${rel.startsWith('.') ? rel : `./${rel}`}';\nexport const used = 1;\n`;
};
const sorted = (xs: string[]) => [...xs].sort();

test('checkMutants: a vitest budget of 2 runs the namesake and the nearest other test, and the log says 2 of 5', async () => {
  const x = await picksOf({ 'engine/m/core.ts': G_TS });
  const tests = ['engine/m/core.test.tsx', 'engine/m/a.test.tsx', 'engine/m/b.test.tsx', 'engine/n/c.test.tsx', 'web/d.test.tsx'];
  const base = { 'engine/m/core.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, imports(t, 'engine/m/core.ts')])) };
  const logs: string[] = [];
  await withRepo(base, { 'engine/m/core.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, testBudget: { vitest: 2, node: 40 }, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 1);
    assert.deepEqual(sorted(all[0].cfg.testFiles), sorted(['engine/m/core.test.tsx', 'engine/m/a.test.tsx'].map(globEscape)));
    assert.ok(logs.some((l) => l.includes('engine/m/core.ts') && l.includes('2 of 5')), logs.join('\n'));
  });
});

test('checkMutants: a test the PR changes is chosen first, then the namesake', async () => {
  const x = await picksOf({ 'engine/m/core.ts': G_TS });
  const tests = ['engine/m/core.test.tsx', 'engine/m/a.test.tsx', 'engine/m/b.test.tsx', 'engine/n/c.test.tsx', 'web/d.test.tsx'];
  const base = { 'engine/m/core.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, imports(t, 'engine/m/core.ts')])), 'web/d.test.tsx': OLD };
  await withRepo(base, { 'engine/m/core.ts': G_TS, 'web/d.test.tsx': imports('web/d.test.tsx', 'engine/m/core.ts') }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, testBudget: { vitest: 2, node: 40 }, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 1);
    assert.deepEqual(sorted(all[0].cfg.testFiles), sorted(['web/d.test.tsx', 'engine/m/core.test.tsx'].map(globEscape)));
  });
});

test('checkMutants: each file with tests keeps one past the budget; the test that only both import is left out', async () => {
  const files = { 'engine/m/core.ts': G_TS, 'engine/m/other.ts': H_TS };
  const x = await picksOf(files);
  const both = "import { x } from './core';\nimport { y } from './other';\nexport const used = 1;\n";
  const base = { 'engine/m/core.ts': OLD, 'engine/m/other.ts': OLD, 'engine/m/core.test.tsx': importer('core'), 'engine/m/other.test.tsx': importer('other'), 'engine/m/x.test.tsx': both };
  await withRepo(base, files, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, testBudget: { vitest: 1, node: 40 }, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 1);
    assert.deepEqual(sorted(all[0].cfg.testFiles), ['engine/m/core.test.tsx', 'engine/m/other.test.tsx']);
  });
});

test('checkMutants: a node budget of 1 runs the namesake and neither other node test, and says so in the log', async () => {
  const x = await picksOf({ 'engine/m/rule.ts': H_TS });
  const base = {
    'engine/m/rule.ts': OLD,
    'engine/m/rule.test.ts': imports('engine/m/rule.test.ts', 'engine/m/rule.ts'),
    'engine/m/x.test.ts': imports('engine/m/x.test.ts', 'engine/m/rule.ts'),
    'tools/y.test.ts': imports('tools/y.test.ts', 'engine/m/rule.ts'),
  };
  const logs: string[] = [];
  await withRepo(base, { 'engine/m/rule.ts': H_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, testBudget: { vitest: 120, node: 1 }, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 1);
    assert.equal(all[0].cfg.testRunner, 'command');
    const command: string = all[0].cfg.commandRunner.command;
    assert.ok(command.includes('engine/m/rule.test.ts'), command);
    assert.ok(!command.includes('engine/m/x.test.ts') && !command.includes('tools/y.test.ts'), command);
    assert.ok(logs.some((l) => l.includes('engine/m/rule.ts') && l.includes('1 of 3')), logs.join('\n'));
    const budget = logs.filter((l) => l.startsWith('budget:'));
    assert.equal(budget.length, 1, logs.join('\n'));
    assert.ok(budget[0].includes('of') && budget[0].includes('NODE_TEST_BUDGET'), budget[0]);
  });
});

test('checkMutants: a budget that leaves vitest tests out is said on one line that starts with "budget:", naming VITEST_TEST_BUDGET', async () => {
  const x = await picksOf({ 'engine/m/core.ts': G_TS });
  const tests = ['engine/m/core.test.tsx', 'engine/m/a.test.tsx', 'engine/m/b.test.tsx'];
  const base = { 'engine/m/core.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, imports(t, 'engine/m/core.ts')])) };
  const logs: string[] = [];
  await withRepo(base, { 'engine/m/core.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker }) => {
    await checkMutants({ base: sha, root, stryker, workers: 1, testBudget: { vitest: 1, node: 40 }, log: (l: string) => logs.push(l) });
    const budget = logs.filter((l) => l.startsWith('budget:'));
    assert.equal(budget.length, 1, logs.join('\n'));
    assert.ok(budget[0].includes('of') && budget[0].includes('VITEST_TEST_BUDGET'), budget[0]);
    assert.ok(!budget[0].includes('NODE_TEST_BUDGET'), budget[0]);
  });
});

test('[holds] checkMutants: without testBudget, a file that 3 vitest test files import runs against all 3, and no log line starts with "budget:"', async () => {
  const x = await picksOf({ 'engine/m/core.ts': G_TS });
  const tests = ['engine/m/core.test.tsx', 'engine/m/a.test.tsx', 'engine/m/b.test.tsx'];
  const base = { 'engine/m/core.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, imports(t, 'engine/m/core.ts')])) };
  const logs: string[] = [];
  await withRepo(base, { 'engine/m/core.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 1);
    assert.deepEqual(sorted(all[0].cfg.testFiles), sorted(tests));
    assert.ok(!logs.some((l) => l.startsWith('budget:')), logs.join('\n'));
  });
});
