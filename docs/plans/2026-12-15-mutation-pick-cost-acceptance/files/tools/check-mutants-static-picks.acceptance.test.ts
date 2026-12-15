/**
 * Acceptance tests for static picks (Task 1): `strykerConfig`'s `ignoreStatic`, and `checkMutants` driven through its
 * `stryker` option with a stand-in script, on a scratch git repository, with a report's mutant that may carry
 * `static: true` and status `Ignored`. The candidates come from Stryker's real instrumenter inside the check.
 * Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { STATIC_REASON, checkMutants, enumerateMutants, sampleMutants, strykerConfig, vitestGroups } from './check-mutants.mjs';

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

/** G_TS's three picks as ids, sorted by the check's own order of ids. */
async function g() {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  assert.equal(x.picks.length, 3);
  const ids = x.picks.map(idOf);
  return { x, ids, sorted: [...ids].sort() };
}
const BASE_G = { 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') };
const HEAD_G = { 'engine/g.ts': G_TS };
const NO_LOG = () => {};

/* ---- strykerConfig ---- */

const CFG = { mutate: ['engine/g.ts:1:0-1:5'], tests: ['engine/g.test.tsx'], scratch: '/tmp/x', name: 'n' };

test('strykerConfig: a vitest run has ignoreStatic true and perTest coverage', () => {
  const c = strykerConfig({ runner: 'vitest', ...CFG }) as any;
  assert.equal(c.ignoreStatic, true);
  assert.equal(c.coverageAnalysis, 'perTest');
});

test('[holds] strykerConfig: a node run has no ignoreStatic key, and coverage off', () => {
  const c = strykerConfig({ runner: 'node', ...CFG }) as any;
  assert.equal('ignoreStatic' in c, false);
  assert.equal(c.coverageAnalysis, 'off');
});

test('[holds] STATIC_REASON is the stated sentence', () => {
  assert.equal(STATIC_REASON, 'code that runs only as its file loads: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")');
});

/* ---- checkMutants ---- */

test('checkMutants: every vitest run\'s config has ignoreStatic true, and the node run\'s has no ignoreStatic key', async () => {
  const { x } = await g();
  const base = { ...BASE_G, 'engine/g.test.tsx': importer('g') };
  await withRepo(base, HEAD_G, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    const all = runs();
    const vitest = all.filter((run) => run.cfg.testRunner === 'vitest');
    const node = all.filter((run) => run.cfg.testRunner === 'command');
    assert.equal(vitest.length, 1);
    assert.equal(node.length, 1);
    for (const run of vitest) assert.equal(run.cfg.ignoreStatic, true);
    for (const run of node) assert.equal('ignoreStatic' in run.cfg, false);
  });
});

test('checkMutants: with two vitest groups, each run\'s config has ignoreStatic true', async () => {
  const { x } = await g();
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, HEAD_G, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    const all = runs();
    assert.equal(all.length, 2);
    for (const run of all) assert.equal(run.cfg.ignoreStatic, true);
  });
});

test('checkMutants: a pick every run reports as static Ignored is in static, not in survivors, not in a problem, and is logged', async () => {
  const { x, ids } = await g();
  const [, b] = ids;
  const logs: string[] = [];
  await withRepo(BASE_G, HEAD_G, behaviorFor(x, { statuses: { [b]: 'Static' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.static, [b]);
    assert.deepEqual(r.survivors, []);
    assert.equal(r.ok, true);
    assert.ok(logs.some((l) => l.includes(b) && l.includes('held to no test')), logs.join('\n'));
  });
});

test('checkMutants: static lists each static pick, sorted, and a static pick of two vitest groups is static', async () => {
  const { x, ids, sorted } = await g();
  const statuses = Object.fromEntries(ids.map((i) => [i, 'Static']));
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, HEAD_G, behaviorFor(x, { statuses }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.static, sorted);
    assert.deepEqual(r.survivors, []);
    assert.equal(r.ok, true);
  });
});

test('checkMutants: workers 2, group 1 static Ignored and group 2 Survived: a survivor, not static', async () => {
  const { x, ids } = await g();
  const b = ids[1];
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  const groups = vitestGroups(tests, 2);
  const byFirstTest = { [groups[0][0]]: { [b]: 'Static' }, [groups[1][0]]: { [b]: 'Survived' } };
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, HEAD_G, behaviorFor(x, { byFirstTest }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.survivors, [{ key: b, answer: null }]);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, false);
  });
});

test('checkMutants: workers 2, group 1 static Ignored and group 2 Killed: in neither survivors nor static', async () => {
  const { x, ids } = await g();
  const b = ids[1];
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  const groups = vitestGroups(tests, 2);
  const byFirstTest = { [groups[0][0]]: { [b]: 'Static' }, [groups[1][0]]: { [b]: 'Killed' } };
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, HEAD_G, behaviorFor(x, { byFirstTest }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, true);
  });
});

test('checkMutants: a file with vitest and node tests, static Ignored in the vitest runs and Survived in the node run: a survivor', async () => {
  const { x, ids } = await g();
  const b = ids[1];
  const base = { ...BASE_G, 'engine/t1.test.tsx': importer('g') };
  await withRepo(base, HEAD_G, behaviorFor(x, { byRunner: { vitest: { [b]: 'Static' }, command: { [b]: 'Survived' } } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.survivors, [{ key: b, answer: null }]);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, false);
  });
});

test('checkMutants: a file with vitest and node tests, static Ignored in the vitest runs and Killed in the node run: in neither', async () => {
  const { x, ids } = await g();
  const b = ids[1];
  const base = { ...BASE_G, 'engine/t1.test.tsx': importer('g') };
  await withRepo(base, HEAD_G, behaviorFor(x, { byRunner: { vitest: { [b]: 'Static' }, command: { [b]: 'Killed' } } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, true);
  });
});

test('[holds] checkMutants: a pick reported Ignored with no static, or with static false, is a problem that holds its id', async () => {
  const { x, ids } = await g();
  const [a, b] = ids;
  await withRepo(BASE_G, HEAD_G, behaviorFor(x, { statuses: { [a]: 'IgnoredNoStatic', [b]: 'IgnoredNotStatic' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes(a)), JSON.stringify(r.problems));
    assert.ok(r.problems.some((p: string) => p.includes(b)), JSON.stringify(r.problems));
    assert.ok(!r.survivors.some((s: { key: string }) => s.key === a || s.key === b));
  });
});

test('checkMutants: a non-static Ignored pick is not static, and a static one beside it is', async () => {
  const { x, ids } = await g();
  const [a, b, c] = ids;
  await withRepo(BASE_G, HEAD_G, behaviorFor(x, { statuses: { [a]: 'IgnoredNoStatic', [b]: 'Static', [c]: 'Killed' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, false);
    assert.deepEqual(r.static, [b]);
    assert.ok(r.problems.some((p: string) => p.includes(a)), JSON.stringify(r.problems));
    assert.ok(!r.problems.some((p: string) => p.includes(b)), JSON.stringify(r.problems));
  });
});

test('checkMutants: an answer that names a static pick is stale', async () => {
  const { x, ids } = await g();
  const b = ids[1];
  const answersText = `## Equivalent mutants\n- ${b}: loads once\n`;
  await withRepo(BASE_G, HEAD_G, behaviorFor(x, { statuses: { [b]: 'Static' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, answersText, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.static, [b]);
    assert.deepEqual(r.stale, [`${b}: loads once`]);
    assert.deepEqual(r.survivors, []);
    assert.equal(r.ok, true);
  });
});

test('checkMutants: survivorsOut leaves the static picks out of survivors and holds them in sample', async () => {
  const { x, ids, sorted } = await g();
  const [a, b, c] = ids;
  await withRepo(BASE_G, HEAD_G, behaviorFor(x, { statuses: { [a]: 'Survived', [b]: 'Static', [c]: 'Killed' } }), async ({ root, sha, stryker, dir }) => {
    const out = path.join(dir, 'survivors.json');
    const r = await checkMutants({ base: sha, root, stryker, survivorsOut: out, head: sha, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.ok(fs.existsSync(out), 'no survivors file was written');
    const written = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.deepEqual(written.survivors, [a]);
    assert.deepEqual(written.sample, sorted);
    assert.ok(written.sample.includes(b));
  });
});

test('checkMutants: static is [] when no changed line has a pick', async () => {
  await withRepo({ 'engine/s.ts': OLD, 'engine/s.test.ts': importer('s') }, { 'engine/s.ts': S_TS }, behaviorFor({ candidates: [], picks: [] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, true);
    assert.deepEqual(r.static, []);
  });
});

test('checkMutants: static is [] when there are no changed lines', async () => {
  await withRepo({ 'engine/g.ts': G_TS }, {}, behaviorFor({ candidates: [], picks: [] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, true);
    assert.deepEqual(r.static, []);
  });
});
