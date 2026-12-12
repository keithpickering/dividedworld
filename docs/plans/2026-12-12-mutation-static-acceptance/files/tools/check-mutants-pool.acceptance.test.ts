/**
 * Acceptance tests for Task 3 (one pool of workers): `workerPool` and `runConcurrency` on literals, and `checkMutants`
 * driven through its `stryker` option with a stand-in script, on a scratch git repository. Boundary:
 * tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMutants, runConcurrency, workerPool } from './check-mutants.mjs';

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

/* ---- workerPool, runConcurrency ---- */

const GiB = 2 ** 30;

const POOLS: [number, number, number][] = [
  [4, 16 * GiB, 16],
  [8, 32 * GiB, 32],
  [8, 16 * GiB, 18],
  [16, 64 * GiB, 64],
  [2, GiB, 1],
  [1, 0, 1],
];
for (const [cores, bytes, expected] of POOLS) {
  test(`workerPool(${cores}, ${bytes / GiB} GiB) is ${expected}`, () => {
    assert.equal(workerPool(cores, bytes), expected);
  });
}

const SHARES: [number, number, number][] = [[16, 4, 4], [16, 3, 5], [2, 4, 1], [16, 0, 16]];
for (const [pool, atOnce, expected] of SHARES) {
  test(`runConcurrency(${pool}, ${atOnce}) is ${expected}`, () => {
    assert.equal(runConcurrency(pool, atOnce), expected);
  });
}

/* ---- checkMutants ---- */

const names = (n: number) => Array.from({ length: n }, (_, i) => `engine/t${i + 1}.test.tsx`);
const staticPlan = { ids: ['917'], files: { '917': 'engine/a.ts' } };

test('checkMutants: workers 4, pool 16 and four test files give each of the four groups 4 workers, in both passes', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(names(5), 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 4, pool: 16, log: () => {} });
    const groups = runs().filter(isGroupRun);
    assert.equal(groups.filter(isDry).length, 4);
    assert.equal(groups.filter(isReal).length, 4);
    for (const r of groups) assert.equal(r.cfg.concurrency, 4);
  });
});

test('checkMutants: workers 4 and a pool of 6 give each group 1 worker', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(names(4), 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 4, pool: 6, log: () => {} });
    const groups = runs().filter(isGroupRun);
    assert.equal(groups.length, 8);
    for (const r of groups) assert.equal(r.cfg.concurrency, 1);
  });
});

test('checkMutants: workers 2, pool 8 and two test files give each group 4 workers', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(names(2), 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, pool: 8, log: () => {} });
    const groups = runs().filter(isGroupRun);
    assert.equal(groups.length, 4);
    for (const r of groups) assert.equal(r.cfg.concurrency, 4);
  });
});

/** a.ts is pure static and imported by two tests (two static runs), b.ts is imported by a node test: three runs in the second stage. */
async function secondStage(workers: number, pool: number) {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(names(2), 'a'), ...importers(['engine/n1.test.ts'], 'b') };
  const behavior: Behavior = { counts: { 'engine/a.ts': 3, 'engine/b.ts': 2 }, planStatic: staticPlan };
  return withRepo(base, { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC }, behavior, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers, pool, log: () => {} });
    const all = runs();
    return { groups: all.filter(isGroupRun), statics: all.filter(isStaticRun), nodes: all.filter(isNodeRun) };
  });
}

test('checkMutants: workers 4, pool 12: the 3 runs of the second stage get 4 workers each, the 2 groups 6', async () => {
  const { groups, statics, nodes } = await secondStage(4, 12);
  assert.equal(groups.length, 4);
  assert.equal(statics.length, 4);
  assert.equal(nodes.length, 2);
  for (const r of groups) assert.equal(r.cfg.concurrency, 6);
  for (const r of statics) assert.equal(r.cfg.concurrency, 4);
  for (const r of nodes) assert.equal(r.cfg.concurrency, 4);
});

test('checkMutants: workers 2, pool 9: the second stage shares the pool over 2 runs at once, not over its 3 runs', async () => {
  const { statics, nodes } = await secondStage(2, 9);
  assert.equal(statics.length, 4);
  assert.equal(nodes.length, 2);
  for (const r of [...statics, ...nodes]) assert.equal(r.cfg.concurrency, 4);
});

test('checkMutants: every config the check writes, the count pass included, holds a concurrency', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(names(2), 'a'), ...importers(['engine/n1.test.ts'], 'b') }, { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 2 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    const all = runs();
    assert.ok(all.some(isCount) && all.some(isNodeRun) && all.some(isVitest));
    for (const r of all) assert.ok(Number.isInteger(r.cfg.concurrency) && r.cfg.concurrency >= 1, `concurrency ${r.cfg.concurrency} of ${r.cfg.testRunner}`);
  });
});
