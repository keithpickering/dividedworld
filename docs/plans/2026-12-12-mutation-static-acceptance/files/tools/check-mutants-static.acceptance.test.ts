/**
 * Acceptance tests for Task 2 (static mutants run against their own file's tests): `planCostMs`, `staticFiles`,
 * `decide` and `estimateMinutes` on literals, and `checkMutants` driven through its `stryker` option with a stand-in
 * script, on a scratch git repository. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMutants, decide, estimateMinutes, globEscape, MUTANT_OVERHEAD_MS, planCostMs, staticFiles, vitestGroups } from './check-mutants.mjs';

/* ---- the stand-in for Stryker, and a scratch repository ---- */

type Mutant = { mutatorName: string; status: string; line: number; column: number; statusReason?: string };
type Behavior = {
  /** mutant count of each file, for every run that lists the file in `mutate` */
  counts?: Record<string, number>;
  /** files the count pass prints no `Instrumented <path> (n mutant(s))` line for */
  omit?: string[];
  /** a vitest pass-one run whose testFiles hold this (unescaped) path prints `Initial test run timed out` */
  timeoutIfTestFile?: string;
  /** a vitest pass-one run with `ignoreStatic: false` prints `Initial test run timed out` */
  failStaticDry?: boolean;
  /** every pass-one run (the count pass excepted) sleeps this long */
  drySleepMs?: number;
  /** a real run sleeps this long before it writes its report */
  realSleepMs?: number;
  /** the time of the one test in a plan file */
  testMs?: number;
  /** the dry run's net time in the log line (its overhead is 50 ms) */
  dryNetMs?: number;
  /** ids a vitest plan holds as `static`, and its `files` (an id whose file is not in the run's `mutate` is left out) */
  planStatic?: { ids: string[]; files?: Record<string, string> };
  /** a real run's report: file -> mutants; `byFirstTest` is keyed by the run's first testFile (unescaped) and wins over `report`; `staticReport` is a vitest run's with `ignoreStatic: false` */
  report?: Record<string, Mutant[]>;
  byFirstTest?: Record<string, Record<string, Mutant[]>>;
  staticReport?: Record<string, Mutant[]>;
};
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
const dry = (total, tests) => console.log('Initial test run succeeded. Ran ' + tests + ' tests in 1 seconds (net ' + (b.dryNetMs ?? 100) + ' ms, overhead 50 ms).');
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
const isStatic = cfg.testRunner === 'vitest' && cfg.ignoreStatic === false;
if (cfg.dryRunOnly) {
  if (b.drySleepMs) await sleep(b.drySleepMs);
  if (cfg.testRunner === 'vitest') {
    if (b.timeoutIfTestFile && (cfg.testFiles ?? []).some((f) => unesc(f) === b.timeoutIfTestFile)) {
      console.error('ERROR Initial test run timed out');
      done(1);
    }
    if (isStatic && b.failStaticDry) {
      console.error('ERROR Initial test run timed out');
      done(1);
    }
    if (process.env.STRYKER_PLAN_FILE) {
      const ids = Array.from({ length: total }, (_, i) => String(i));
      const plan = { tests: [{ id: 't', timeSpentMs: b.testMs ?? 10 }], perTest: { t: ids }, static: [] };
      const ps = b.planStatic;
      if (ps) {
        const here = (id) => !ps.files || !ps.files[id] || files.includes(ps.files[id]);
        plan.static = ps.ids.filter(here);
        if (ps.files) plan.files = Object.fromEntries(Object.entries(ps.files).filter(([id]) => here(id)));
      }
      fs.writeFileSync(process.env.STRYKER_PLAN_FILE, JSON.stringify(plan));
    }
  }
  console.log('Instrumented ' + files.length + ' source file(s) with ' + total + ' mutant(s)');
  dry(total, 5);
  done(0);
}
if (b.realSleepMs) await sleep(b.realSleepMs);
const first = cfg.testFiles ? unesc(cfg.testFiles[0]) : null;
const src = (isStatic && b.staticReport) || (first && b.byFirstTest && b.byFirstTest[first]) || b.report || {};
const out = { files: {} };
for (const f of files) {
  out.files[f] = { mutants: (src[f] ?? []).map((m) => ({ mutatorName: m.mutatorName, status: m.status, ...(m.statusReason ? { statusReason: m.statusReason } : {}), location: { start: { line: m.line, column: m.column } } })) };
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
/** A test file that imports each of the modules (in `engine/`). */
const importer = (...mods: string[]) => mods.map((m, i) => `import { x as x${i} } from './${m}';\n`).join('') + 'export const used = 1;\n';
const importers = (names: string[], ...mods: string[]) => Object.fromEntries(names.map((n) => [n, importer(...mods)]));

const isCount = (r: Run) => r.cfg.logLevel === 'debug';
const isDry = (r: Run) => !isCount(r) && Boolean(r.cfg.dryRunOnly);
const isReal = (r: Run) => !r.cfg.dryRunOnly;
const isVitest = (r: Run) => r.cfg.testRunner === 'vitest';
const isNodeRun = (r: Run) => r.cfg.testRunner === 'command' && !isCount(r);
const isStaticRun = (r: Run) => isVitest(r) && r.cfg.ignoreStatic === false;
const isGroupRun = (r: Run) => isVitest(r) && r.cfg.ignoreStatic !== false;
const overlap = (a: Run, b: Run) => a.start < b.end && b.start < a.end;
const mut = (mutatorName: string, status: string, line: number, column: number, statusReason?: string): Mutant => ({ mutatorName, status, line, column, ...(statusReason ? { statusReason } : {}) });
const groupsKey = (g: string[][]) => g.map((x) => JSON.stringify(x.map(globEscape))).sort();
const testFilesOf = (rs: Run[]) => rs.map((r) => JSON.stringify(r.cfg.testFiles)).sort();

/* ---- planCostMs ---- */

const O = MUTANT_OVERHEAD_MS;
const plan = (staticIds: string[]) => ({ tests: [{ id: 't1', timeSpentMs: 10 }, { id: 't2', timeSpentMs: 20 }], perTest: { t1: ['1', '2'], t2: ['2'] }, static: staticIds });

test('[holds] planCostMs: no static mutant is priced from its tests', () => {
  assert.deepEqual(planCostMs(plan([]), 1000, false), { mutantMs: 10 + 30 + 2 * O, covered: 2 });
});

test('[holds] planCostMs: a pure static mutant costs the dry run when ignoreStatic is false', () => {
  assert.deepEqual(planCostMs(plan(['3']), 1000, false), { mutantMs: 10 + 30 + 1000 + 3 * O, covered: 3 });
});

test('planCostMs: a pure static mutant is not priced or counted when ignoreStatic is true', () => {
  assert.deepEqual(planCostMs(plan(['3']), 1000, true), { mutantMs: 10 + 30 + 2 * O, covered: 2 });
});

test('planCostMs: a hybrid mutant costs its tests when ignoreStatic is true, a pure static one nothing', () => {
  assert.deepEqual(planCostMs(plan(['2', '3']), 1000, true), { mutantMs: 10 + 30 + 2 * O, covered: 2 });
});

test('[holds] planCostMs: with ignoreStatic false a static mutant costs the dry run, hybrid or not (as today)', () => {
  assert.deepEqual(planCostMs(plan(['2', '3']), 1000, false), { mutantMs: 10 + 1000 + 1000 + 3 * O, covered: 3 });
});

test('[holds] planCostMs: an omitted third argument is false', () => {
  assert.deepEqual(planCostMs(plan(['3']), 1000), { mutantMs: 10 + 30 + 1000 + 3 * O, covered: 3 });
  assert.deepEqual(planCostMs(plan(['2', '3']), 1000), { mutantMs: 10 + 1000 + 1000 + 3 * O, covered: 3 });
});

test('[holds] planCostMs: a value that is not a plan is null', () => {
  assert.equal(planCostMs({} as any, 1000, true), null);
});

/* ---- staticFiles ---- */

const withFiles = (perTest: Record<string, string[]>, staticIds: string[], files?: Record<string, string>) => ({ tests: [{ id: 't', timeSpentMs: 1 }], perTest, static: staticIds, ...(files ? { files } : {}) });

test('staticFiles: the file of a pure static mutant', () => {
  assert.deepEqual(staticFiles([withFiles({ t: ['1'] }, ['2'], { '1': 'a.ts', '2': 'b.ts' })]), { files: ['b.ts'] });
});

test('staticFiles: a static mutant a test covers is hybrid, and names no file', () => {
  assert.deepEqual(staticFiles([withFiles({ t: ['1'] }, ['2'], { '1': 'a.ts', '2': 'b.ts' }), withFiles({ t: ['1'] }, ['1'], { '1': 'a.ts', '2': 'b.ts' })]), { files: ['b.ts'] });
});

test('staticFiles: the files of several plans, sorted, each once', () => {
  assert.deepEqual(staticFiles([withFiles({ t: ['1'] }, ['2'], { '2': 'b.ts' }), withFiles({ t: ['1'] }, ['5'], { '5': 'a.ts' }), withFiles({ t: ['1'] }, ['6'], { '6': 'b.ts' })]), { files: ['a.ts', 'b.ts'] });
});

test('staticFiles: a plan with no static mutant and no files names none', () => {
  assert.deepEqual(staticFiles([withFiles({ t: ['1'] }, [])]), { files: [] });
});

test('staticFiles: a pure static id with no file is a problem naming the id', () => {
  const r: any = staticFiles([withFiles({ t: ['1'] }, ['2'], {})]);
  assert.equal(typeof r.problem, 'string', JSON.stringify(r));
  assert.ok(r.problem.includes('2'), r.problem);
});

/* ---- decide ---- */

const REASON = 'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
const OTHER = 'a static mutant: left to a static run';
const KEY = 'a.ts:1:1 StringLiteral';
/** S Survived, K Killed, N NoCoverage, I Ignored with another reason, M Ignored with the module-string reason. */
const report = (code: string) => {
  const status = { S: 'Survived', K: 'Killed', N: 'NoCoverage', I: 'Ignored', M: 'Ignored' }[code] as string;
  const statusReason = code === 'I' ? OTHER : code === 'M' ? REASON : undefined;
  return { files: { 'a.ts': { mutants: [{ mutatorName: 'StringLiteral', status, ...(statusReason ? { statusReason } : {}), location: { start: { line: 1, column: 1 } } }] } } };
};
const DECIDE: [string, string[], string[], string[]][] = [
  ['S', [KEY], [], []],
  ['SK', [], [], []],
  ['SN', [KEY], [], []],
  ['IS', [KEY], [], []],
  ['IK', [], [], []],
  ['II', [], [], [KEY]],
  ['MM', [], [KEY], []],
  ['M', [], [KEY], []],
  ['IM', [], [], [KEY]],
];
for (const [codes, survivors, moduleStrings, undecided] of DECIDE) {
  test(`decide: reports ${codes.split('').join(', ')}`, () => {
    assert.deepEqual(decide([...codes].map(report)), { survivors, moduleStrings, undecided });
  });
}

test('decide: a report without the key leaves it to the others', () => {
  assert.deepEqual(decide([report('S'), { files: {} }, {}]), { survivors: [KEY], moduleStrings: [], undecided: [] });
  assert.deepEqual(decide([report('M'), { files: {} }]), { survivors: [], moduleStrings: [KEY], undecided: [] });
  assert.deepEqual(decide([report('I'), {}]), { survivors: [], moduleStrings: [], undecided: [KEY] });
});

test('decide: no reports decide nothing', () => {
  assert.deepEqual(decide([]), { survivors: [], moduleStrings: [], undecided: [] });
});

test('decide: each list is sorted, and the key holds the file, line, column and mutator', () => {
  const m = (mutatorName: string, status: string, line: number, column: number, statusReason?: string) => ({ mutatorName, status, ...(statusReason ? { statusReason } : {}), location: { start: { line, column } } });
  const r = {
    files: {
      'b.ts': { mutants: [m('BooleanLiteral', 'Survived', 2, 3), m('StringLiteral', 'Ignored', 1, 1, REASON), m('StringLiteral', 'Ignored', 1, 9, OTHER)] },
      'a.ts': { mutants: [m('BooleanLiteral', 'NoCoverage', 4, 5), m('StringLiteral', 'Killed', 1, 1)] },
    },
  };
  assert.deepEqual(decide([r]), { survivors: ['a.ts:4:5 BooleanLiteral', 'b.ts:2:3 BooleanLiteral'], moduleStrings: ['b.ts:1:1 StringLiteral'], undecided: ['b.ts:1:9 StringLiteral'] });
});

/* ---- estimateMinutes ---- */

const M = 60_000;
const first = { mutantMs: 0, dryRunMs: 4 * M, spentMs: 4 * M, phase: 'second' };
const eight = Array.from({ length: 8 }, () => first);

test('estimateMinutes: eight runs of one stage share the workers: spent and dry runs each sum over them', () => {
  assert.equal(estimateMinutes(eight, 4), 16);
});

test('[holds] estimateMinutes: two runs whose sums over the workers are under their largest cost the largest', () => {
  const two = { mutantMs: 4 * M, dryRunMs: M, spentMs: 2 * M, phase: 'second' };
  assert.equal(estimateMinutes([two, two], 4), 5);
});

test('estimateMinutes: nine runs of one stage, the ninth with the largest spent and dry run', () => {
  assert.equal(estimateMinutes([...eight, { mutantMs: 8 * M, dryRunMs: 10 * M, spentMs: 10 * M, phase: 'second' }], 4), 23);
});

test('[holds] estimateMinutes: a stage of one run per worker costs no more than its largest run', () => {
  assert.equal(estimateMinutes([{ mutantMs: 0, dryRunMs: 4 * M, spentMs: 4 * M, phase: 'vitest' }, { mutantMs: 0, dryRunMs: 4 * M, spentMs: 4 * M, phase: 'vitest' }], 4), 8);
});

test('[holds] estimateMinutes: eight runs with no phase are eight stages', () => {
  assert.equal(estimateMinutes(eight.map((r) => ({ ...r, phase: undefined })), 4), 64);
});

/* ---- checkMutants: the groups' config ---- */

const tests3 = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/t3.test.tsx'];

test('checkMutants: every main vitest group\'s config holds ignoreStatic true, in both passes', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests3, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 3, log: () => {} });
    const all = runs().filter(isVitest);
    assert.equal(all.filter(isDry).length, 3);
    assert.equal(all.filter(isReal).length, 3);
    for (const r of all) assert.equal(r.cfg.ignoreStatic, true, JSON.stringify(r.cfg.testFiles));
  });
});

/* ---- checkMutants: the static runs ---- */

const staticPlan = { ids: ['917'], files: { '917': 'engine/a.ts' } };

test('checkMutants: a pure static mutant of a.ts starts static runs of a.ts alone, against the tests that import it, after every group\'s pass one', async () => {
  /* t1..t3 import a.ts and b.ts; t4 imports b.ts only. Workers 2: the groups hold all four, the static runs the three. */
  const four = [...tests3, 'engine/t4.test.tsx'];
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(tests3, 'a', 'b'), ...importers(['engine/t4.test.tsx'], 'b') };
  const behavior: Behavior = { counts: { 'engine/a.ts': 3, 'engine/b.ts': 3 }, planStatic: staticPlan, drySleepMs: 150 };
  await withRepo(base, { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC }, behavior, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    const all = runs();
    const groupDry = all.filter((r) => isGroupRun(r) && isDry(r));
    const staticDry = all.filter((r) => isStaticRun(r) && isDry(r));
    assert.equal(groupDry.length, 2);
    assert.deepEqual(testFilesOf(groupDry), groupsKey(vitestGroups(four, 2)));
    for (const r of groupDry) assert.deepEqual(r.cfg.mutate, ['engine/a.ts:2-3', 'engine/b.ts:2-3']);
    assert.equal(staticDry.length, 2, `static pass-one runs: ${staticDry.length}`);
    assert.deepEqual(testFilesOf(staticDry), groupsKey(vitestGroups(tests3, 2)));
    for (const r of staticDry) assert.deepEqual(r.cfg.mutate, ['engine/a.ts:2-3']);
    assert.ok(Math.min(...staticDry.map((r) => r.start)) >= Math.max(...groupDry.map((r) => r.end)), 'a static run started before every group\'s pass one had ended');
  });
});

test('checkMutants: a static pass-one run that fails is a problem naming static k/2 and its file', async () => {
  const base = { 'engine/a.ts': BASE_SRC, ...importers(tests3, 'a') };
  await withRepo(base, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, planStatic: staticPlan, failStaticDry: true }, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => /static [12]\/2 \S*a\.ts/.test(p)), JSON.stringify(r.problems));
  });
});

test('[holds] checkMutants: with no pure static mutant in any plan no static run starts', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests3, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(runs().filter(isStaticRun).length, 0);
  });
});

test('[holds] checkMutants: a static mutant some test covers is hybrid, and starts no static run', async () => {
  /* the stand-in's tests cover mutant ids 0, 1 and 2 */
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests3, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, planStatic: { ids: ['1'], files: { '1': 'engine/a.ts' } } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(runs().filter(isStaticRun).length, 0);
  });
});

test('checkMutants: a pure static id with no file in its plan is a problem holding the id, and no real run starts', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests3, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, planStatic: { ids: ['917'], files: {} } }, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('917')), JSON.stringify(r.problems));
    assert.equal(runs().filter(isReal).length, 0, 'a real run started');
  });
});

/* ---- checkMutants: deciding what the reports leave ---- */

const KEY_C = 'engine/a.ts:2:1 ConditionalExpression';
const ignoredReport = { 'engine/a.ts': [mut('ConditionalExpression', 'Ignored', 2, 1, OTHER)] };
const t2s = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];

test('checkMutants: a key the groups give Ignored and a static run gives Killed is not a survivor', async () => {
  const behavior: Behavior = { counts: { 'engine/a.ts': 3 }, planStatic: staticPlan, report: ignoredReport, staticReport: { 'engine/a.ts': [mut('ConditionalExpression', 'Killed', 2, 1)] } };
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(t2s, 'a') }, { 'engine/a.ts': HEAD_SRC }, behavior, async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(runs().filter((x) => isStaticRun(x) && isReal(x)).length, 2, 'the static runs did not run for real');
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true);
  });
});

test('checkMutants: a key the groups give Ignored and a static run gives Survived is a survivor, and ok is false while it has no answer', async () => {
  const behavior: Behavior = { counts: { 'engine/a.ts': 3 }, planStatic: staticPlan, report: ignoredReport, staticReport: { 'engine/a.ts': [mut('ConditionalExpression', 'Survived', 2, 1)] } };
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(t2s, 'a') }, { 'engine/a.ts': HEAD_SRC }, behavior, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.deepEqual(r.survivors.map((s: { key: string }) => s.key), [KEY_C]);
    assert.equal(r.ok, false);
    const answered = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {}, answersText: `## Equivalent mutants\n- ${KEY_C}: equivalent\n` });
    assert.equal(answered.ok, true);
  });
});

test('checkMutants: a key every report gives Ignored with a reason other than the module-string one is a problem holding the key', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(t2s, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 }, report: ignoredReport }, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes(KEY_C)), JSON.stringify(r.problems));
    assert.deepEqual(r.survivors, []);
  });
});

/* ---- checkMutants: the second stage and the estimate ---- */

test('checkMutants: with workers 1, a node run and two static runs, the second stage\'s runs never overlap, and the node run starts after the groups\' pass one', async () => {
  /* a.ts and b.ts each have a pure static mutant, and one test imports both: one static run each */
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, 'engine/c.ts': BASE_SRC, ...importers(['engine/t1.test.tsx'], 'a', 'b'), ...importers(['engine/n1.test.ts'], 'c') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC, 'engine/c.ts': HEAD_SRC };
  const behavior: Behavior = { counts: { 'engine/a.ts': 3, 'engine/b.ts': 3, 'engine/c.ts': 2 }, planStatic: { ids: ['917', '918'], files: { '917': 'engine/a.ts', '918': 'engine/b.ts' } }, drySleepMs: 150, realSleepMs: 150 };
  await withRepo(base, head, behavior, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 1, log: () => {} });
    const all = runs();
    const second = all.filter((r) => isStaticRun(r) || isNodeRun(r));
    assert.equal(all.filter((r) => isStaticRun(r) && isDry(r)).length, 2, 'static pass-one runs');
    assert.equal(all.filter((r) => isStaticRun(r) && isReal(r)).length, 2, 'static real runs');
    assert.equal(all.filter((r) => isNodeRun(r) && isDry(r)).length, 1, 'node pass-one runs');
    assert.equal(all.filter((r) => isNodeRun(r) && isReal(r)).length, 1, 'node real runs');
    for (let i = 0; i < second.length; i++) for (let j = i + 1; j < second.length; j++) {
      assert.ok(!overlap(second[i]!, second[j]!), `two second-stage runs overlap: ${JSON.stringify([second[i]!.start, second[i]!.end, second[j]!.start, second[j]!.end])}`);
    }
    const groupsEnd = Math.max(...all.filter((r) => isGroupRun(r) && isDry(r)).map((r) => r.end));
    const nodeDry = all.find((r) => isNodeRun(r) && isDry(r))!;
    assert.ok(nodeDry.start >= groupsEnd, 'the node run\'s pass one started before the groups\' pass one had ended');
  });
});

test('checkMutants: the estimate is estimateMinutes over the planned runs: the groups a stage, the static runs and the node run another', async () => {
  /* Every dry run is 10 minutes; 4 groups (t1 to t4), 2 static runs of a.ts (t1 and t2), a node run of b.ts, 4 workers (and a pool of 4). */
  const four = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/t3.test.tsx', 'engine/t4.test.tsx'];
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, 'engine/c.ts': BASE_SRC, ...importers(four.slice(0, 2), 'a'), ...importers(four.slice(2), 'c'), ...importers(['engine/n1.test.ts'], 'b') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC, 'engine/c.ts': HEAD_SRC };
  const behavior: Behavior = { counts: { 'engine/a.ts': 3, 'engine/b.ts': 2, 'engine/c.ts': 3 }, planStatic: staticPlan, dryNetMs: 599_950, testMs: 1000, drySleepMs: 100 };
  await withRepo(base, head, behavior, async ({ root, sha, stryker }) => {
    const r: any = await checkMutants({ base: sha, root, stryker, workers: 4, pool: 4, limitMinutes: 1000, log: () => {} });
    const dryRunMs = 600_000;
    const group = { mutantMs: 6 * (1000 + O), dryRunMs, spentMs: 0, phase: 'vitest' };
    const staticRun = { mutantMs: 3 * (1000 + O) + dryRunMs + O, dryRunMs, spentMs: 0, phase: 'second' };
    const node = { mutantMs: 2 * dryRunMs, dryRunMs, spentMs: 0, phase: 'second' };
    const expected = estimateMinutes([group, group, group, group, staticRun, staticRun, node], 4);
    assert.ok(typeof r.estimate === 'number' && Math.abs(r.estimate - expected) < 0.2, `estimate ${r.estimate}, expected about ${expected}`);
  });
});
