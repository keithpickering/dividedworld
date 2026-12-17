/**
 * Acceptance tests for Task 1 (module-level strings held to no test, and each mutant counted once): `ModuleStrings`
 * through Stryker's own instrumenter, `strykerConfig` on literals, and `checkMutants` driven through its `stryker` option
 * with a stand-in script, on a scratch git repository. Boundary: tools/stryker-module-strings.mjs and
 * tools/check-mutants.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Instrumenter } from '@stryker-mutator/instrumenter';
import { MODULE_STRING_REASON, ModuleStrings, strykerPlugins } from './stryker-module-strings.mjs';
import { checkMutants, globEscape, strykerConfig } from './check-mutants.mjs';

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

/* ---- ModuleStrings, through Stryker's instrumenter ---- */

const quiet: any = { debug() {}, info() {}, warn() {}, error() {}, fatal() {}, trace() {}, isDebugEnabled: () => false, isInfoEnabled: () => false, isTraceEnabled: () => false, isWarnEnabled: () => false, isErrorEnabled: () => false, isFatalEnabled: () => false };

/** The mutants Stryker's instrumenter makes of `src` (one line, every line mutated) with ModuleStrings as the ignorer. */
async function instrument(src: string) {
  const result = await new Instrumenter(quiet).instrument([{ name: 'a.ts', content: src, mutate: true }], { ignorers: [new ModuleStrings()], excludedMutations: [], plugins: null } as any);
  return result.mutants.map((m: any) => ({ mutator: String(m.mutatorName), column: Number(m.location.start.column), status: m.status as string | undefined, reason: m.statusReason as string | undefined }));
}

/** [source, the strings left Ignored (each by the text where its mutant starts), [mutator, text where it starts] that are not Ignored] */
const ROWS: [string, string[], [string, string][]][] = [
  ["export const A = 'x';", ["'x'"], []],
  ['export const T = `a${b}`;', ['`a${b}`'], []],
  ["export function f() { return 'x'; }", [], [['StringLiteral', "'x'"]]],
  ["export const f = () => 'x';", [], [['StringLiteral', "'x'"]]],
  ["export class C { a = 'x'; m() { return 'y'; } }", [], [['StringLiteral', "'x'"], ['StringLiteral', "'y'"]]],
  ['export const R = /a+/;', [], [['Regex', '/a+/']]],
  ["export const S = { loop: true, k: 'v' };", ["'v'"], [['BooleanLiteral', 'true'], ['ObjectLiteral', '{ loop']]],
  ["slot('k', () => 'in');", ["'k'"], [['StringLiteral', "'in'"]]],
  ["if (x === 'y') run();", ["'y'"], [['ConditionalExpression', "x ==="], ['EqualityOperator', 'x ===']]],
];

for (const [src, ignored, notIgnored] of ROWS) {
  test(`ModuleStrings: ${src}`, async () => {
    const mutants = await instrument(src);
    const ignoredNow = mutants.filter((m) => m.status === 'Ignored');
    assert.deepEqual(ignoredNow.map((m) => `${m.mutator}@${m.column}`).sort(), ignored.map((s) => `StringLiteral@${src.indexOf(s)}`).sort());
    for (const m of ignoredNow) assert.equal(m.reason, MODULE_STRING_REASON);
    for (const [mutator, at] of notIgnored) {
      const m = mutants.find((x) => x.mutator === mutator && x.column === src.indexOf(at));
      assert.ok(m, `no ${mutator} mutant at ${at} in ${JSON.stringify(mutants)}`);
      assert.notEqual(m.status, 'Ignored');
    }
  });
}

test('strykerPlugins: one Ignore plugin named module-strings, the ModuleStrings class', () => {
  assert.equal(strykerPlugins.length, 1);
  const p: any = strykerPlugins[0];
  assert.equal(p.kind, 'Ignore');
  assert.equal(p.name, 'module-strings');
  assert.equal(p.injectableClass, ModuleStrings);
});

/* ---- strykerConfig ---- */

for (const runner of ['vitest', 'node'] as const) {
  test(`strykerConfig (${runner}): ignorers is module-strings, and plugins holds Stryker's own and the plugin file`, () => {
    const cfg: any = strykerConfig({ runner, mutate: ['engine/a.ts:1-2'], tests: ['engine/t.test.tsx'], scratch: '/scratch', name: 'n' });
    assert.deepEqual(cfg.ignorers, ['module-strings']);
    assert.ok(Array.isArray(cfg.plugins), `plugins: ${JSON.stringify(cfg.plugins)}`);
    assert.ok(cfg.plugins.includes('@stryker-mutator/*'), JSON.stringify(cfg.plugins));
    const own = cfg.plugins.filter((p: string) => p.endsWith('tools/stryker-module-strings.mjs'));
    assert.equal(own.length, 1, JSON.stringify(cfg.plugins));
    assert.ok(path.isAbsolute(own[0]) && fs.existsSync(own[0]), `${own[0]} is not a file`);
  });
}

/* ---- checkMutants ---- */

const tests2 = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];

test('checkMutants: every Stryker run, the count pass included, is given the module-strings ignorer and its plugin', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(tests2, 'a'), ...importers(['engine/n1.test.ts'], 'b') };
  await withRepo(base, { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 3 } }, async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    const all = runs();
    assert.ok(all.some(isCount), 'no count pass');
    assert.ok(all.some((r) => isVitest(r) && isDry(r)), 'no vitest pass one');
    assert.ok(all.some((r) => isVitest(r) && isReal(r)), 'no vitest real run');
    assert.ok(all.some((r) => isNodeRun(r) && isDry(r)), 'no node pass one');
    assert.ok(all.some((r) => isNodeRun(r) && isReal(r)), 'no node real run');
    for (const r of all) {
      assert.deepEqual(r.cfg.ignorers, ['module-strings'], `${r.cfg.testRunner} ${r.cfg.logLevel} ${r.cfg.dryRunOnly ? 'dry' : 'real'}`);
      assert.ok(Array.isArray(r.cfg.plugins) && r.cfg.plugins.includes('@stryker-mutator/*'), JSON.stringify(r.cfg.plugins));
      const own = r.cfg.plugins.filter((p: string) => p.endsWith('tools/stryker-module-strings.mjs'));
      assert.equal(own.length, 1, JSON.stringify(r.cfg.plugins));
      assert.ok(fs.existsSync(own[0]), `${own[0]} is not a file`);
    }
  });
});

const estimateLine = (lines: string[]) => lines.find((l) => l.startsWith('  estimate: '));

test('checkMutants: workers 4, two vitest test files and 7 mutants make an estimate of 7 mutants, not 14', async () => {
  const lines: string[] = [];
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests2, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 7 } }, async ({ root, sha, stryker }) => {
    await checkMutants({ base: sha, root, stryker, workers: 4, log: (l) => lines.push(l) });
  });
  const line = estimateLine(lines);
  assert.ok(line, lines.join('\n'));
  assert.ok(line.includes('7 mutants') && !line.includes('14 mutants'), line);
});

test('checkMutants: the refusal over the limit starts 7 mutants for the same run', async () => {
  await withRepo({ 'engine/a.ts': BASE_SRC, ...importers(tests2, 'a') }, { 'engine/a.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 7 } }, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 4, limitMinutes: 0, log: () => {} });
    const p = r.problems.find((x: string) => x.includes('over the limit'));
    assert.ok(p, JSON.stringify(r.problems));
    assert.ok(p.startsWith('7 mutants'), p);
  });
});

test('checkMutants: a second changed file only node tests import adds its mutants once: 12 mutants in the estimate and the refusal', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(tests2, 'a'), ...importers(['engine/n1.test.ts'], 'b') };
  const head = { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC };
  const behavior = { counts: { 'engine/a.ts': 7, 'engine/b.ts': 5 } };
  await withRepo(base, head, behavior, async ({ root, sha, stryker }) => {
    const lines: string[] = [];
    await checkMutants({ base: sha, root, stryker, workers: 4, log: (l) => lines.push(l) });
    const line = estimateLine(lines);
    assert.ok(line, lines.join('\n'));
    assert.ok(line.includes('12 mutants'), line);
    const r = await checkMutants({ base: sha, root, stryker, workers: 4, limitMinutes: 0, log: () => {} });
    const p = r.problems.find((x: string) => x.includes('over the limit'));
    assert.ok(p, JSON.stringify(r.problems));
    assert.ok(p.startsWith('12 mutants'), p);
  });
});

test('checkMutants: a mutant every run reports Ignored with the module-string reason is no survivor, no problem, and one module-level string', async () => {
  const key = 'engine/a.ts:2:1 StringLiteral';
  const report = { 'engine/a.ts': [mut('StringLiteral', 'Ignored', 2, 1, MODULE_STRING_REASON), mut('BooleanLiteral', 'Killed', 3, 1)] };
  const base = { 'engine/a.ts': BASE_SRC, 'engine/b.ts': BASE_SRC, ...importers(tests2, 'a'), ...importers(['engine/n1.test.ts'], 'b') };
  const lines: string[] = [];
  await withRepo(base, { 'engine/a.ts': HEAD_SRC, 'engine/b.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 3, 'engine/b.ts': 3 }, report: { ...report, 'engine/b.ts': [] } }, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: (l) => lines.push(l) });
    assert.deepEqual(r.survivors, []);
    assert.ok(!r.problems.some((p: string) => p.includes(key)), JSON.stringify(r.problems));
    assert.ok(!r.problems.some((p: string) => p.includes('engine/a.ts:2:1')), JSON.stringify(r.problems));
  });
  assert.ok(lines.at(-1)?.includes('1 module-level string'), lines.at(-1));
});

test('[holds] checkMutants: the refusal never names a file the count pass gave 0 mutants', async () => {
  const base = { 'engine/a.ts': BASE_SRC, 'engine/zero.ts': BASE_SRC, ...importers(tests2, 'a') };
  await withRepo(base, { 'engine/a.ts': HEAD_SRC, 'engine/zero.ts': HEAD_SRC }, { counts: { 'engine/a.ts': 7, 'engine/zero.ts': 0 } }, async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 4, limitMinutes: 0, log: () => {} });
    const p = r.problems.find((x: string) => x.includes('over the limit'));
    assert.ok(p, JSON.stringify(r.problems));
    assert.ok(p.includes('engine/a.ts'), p);
    assert.ok(!p.includes('zero.ts'), p);
  });
});
