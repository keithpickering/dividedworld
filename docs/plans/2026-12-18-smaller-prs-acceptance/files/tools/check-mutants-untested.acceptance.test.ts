/**
 * Acceptance tests for the node half running beside the vitest groups, and for a capped pick being untested (Task 4):
 * `checkMutants` driven through its `stryker` option with a stand-in script, on a scratch git repository. The candidates come
 * from Stryker's real instrumenter inside the check. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkMutants, enumerateMutants, sampleMutants, testProcesses, vitestGroups } from './check-mutants.mjs';

type Candidate = { file: string; line: number; column: number; endLine: number; endColumn: number; mutatorName: string; replacement: string };
type Behavior = {
  /** every candidate the instrumenter lists for the changed files (the stand-in reports the ones at a sampled location) */
  candidates: Candidate[];
  /** the picks' ids, `path:line:column mutator`: a pick takes its status from here, any other mutant of the node is Survived */
  pickIds: string[];
  /** a pick's status, by id; Killed when absent */
  statuses?: Record<string, string>;
  /** a pick's status by the run's first testFile (unescaped), winning over `statuses` */
  byFirstTest?: Record<string, Record<string, string>>;
  /** ids the report leaves out */
  omit?: string[];
  /** the runs whose first testFile is one of these write no report */
  noReportIfFirstTest?: string[];
  /** the runs of these testRunners ('vitest' or 'command') write no report */
  noReportIfRunner?: string[];
  /** every run sleeps this long before it writes its report */
  sleepMs?: number;
  /** every sampled location also gets a mutant of another mutator, Survived */
  siblings?: boolean;
};
type Run = { cfg: any; env: { TZ: string | null; sampleFile: string | null }; sample: any; start: number; end: number | null };

/* The stand-in for Stryker: `node <this file> run <config.json>`. It records each run's config, environment and the
   contents of its STRYKER_SAMPLE_FILE, and writes a report for the picks in the sample file. */
const STAND_IN = (rec: string) => `
import fs from 'node:fs';
const REC = ${JSON.stringify(rec)};
const cfg = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const b = JSON.parse(fs.readFileSync(REC + '/behavior.json', 'utf8'));
const id = process.pid + '-' + Date.now();
const start = Date.now();
const unesc = (s) => s.replace(/\\[([\\[\\]*?{}!])\\]/g, '$1');
const sampleFile = process.env.STRYKER_SAMPLE_FILE ?? null;
let sample = null;
try { sample = JSON.parse(fs.readFileSync(sampleFile, 'utf8')); } catch { /* none */ }
const rec = (o) => fs.appendFileSync(REC + '/runs.jsonl', JSON.stringify({ id, ...o }) + '\\n');
rec({ kind: 'start', cfg, env: { TZ: process.env.TZ ?? null, sampleFile }, sample, start });
const done = (code) => { rec({ kind: 'end', end: Date.now() }); process.exit(code); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (cfg.dryRunOnly || cfg.logLevel === 'debug') { console.error('stand-in: a run that is not a real run'); done(1); }
if (b.sleepMs) await sleep(b.sleepMs);
const first = cfg.testFiles ? unesc(cfg.testFiles[0]) : null;
if (first && (b.noReportIfFirstTest ?? []).includes(first)) done(0);
if ((b.noReportIfRunner ?? []).includes(cfg.testRunner)) done(0);
const files = [...new Set(cfg.mutate.map((e) => unesc(e.replace(/:\\d+(?::\\d+)?-\\d+(?::\\d+)?$/, ''))))];
const status = (key) => ((first && b.byFirstTest?.[first]?.[key]) ?? b.statuses?.[key] ?? 'Killed');
const out = { files: {} };
for (const f of files) {
  const mutants = [];
  for (const s of (sample ?? []).filter((x) => x.file === f)) {
    const line = s.start.line;
    const column = s.start.column + 1;
    for (const c of b.candidates.filter((x) => x.file === f && x.line === line && x.column === column)) {
      const key = f + ':' + line + ':' + column + ' ' + c.mutatorName;
      if ((b.omit ?? []).includes(key)) continue;
      /* a mutator that is not a pick (the same node) is reported Survived, to be left out of the survivors */
      const pick = (b.pickIds ?? []).includes(key);
      const st = pick ? status(key) : 'Survived';
      const m = { mutatorName: c.mutatorName, replacement: c.replacement, status: st, location: { start: { line, column } } };
      if (st === 'Static') { m.status = 'Ignored'; m.static = true; }
      mutants.push(m);
    }
    if (b.siblings) mutants.push({ mutatorName: 'SiblingMutator', replacement: 'x', status: 'Survived', location: { start: { line, column } } });
  }
  out.files[f] = { mutants };
}
fs.writeFileSync(cfg.jsonReporter.fileName, JSON.stringify(out));
done(0);
`;

const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync('git', ['-c', 'user.email=t@example.test', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

type Ctx = { dir: string; root: string; sha: string; stryker: string; runs: () => Run[] };

/** A scratch repository: `base` committed, then `head` written over it (the working-tree change checkMutants diffs). */
async function withRepo<T>(base: Record<string, string>, head: Record<string, string>, behavior: Behavior, fn: (c: Ctx) => Promise<T>): Promise<T> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-untested-'));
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
      const byId = new Map<string, Run>();
      for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) {
        const o = JSON.parse(l);
        if (o.kind === 'start') byId.set(o.id, { cfg: o.cfg, env: o.env, sample: o.sample, start: o.start, end: null });
        else if (byId.has(o.id)) byId.get(o.id)!.end = o.end;
      }
      return [...byId.values()].sort((a, b) => a.start - b.start);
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
/** only a type */
const T_TS = 'export type Shape = { a: string };\n';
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
const overlap = (a: Run, b: Run) => a.start < (b.end ?? Infinity) && b.start < (a.end ?? Infinity);

const G = 2 ** 30;

const T2 = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
const vitestTests = Object.fromEntries(T2.map((t) => [t, importer('g')]));
const NO_LOG = () => {};
const sorted = (xs: string[]) => [...xs].sort();

/* ---- the node run starts beside the vitest runs ---- */

test('checkMutants: the node run starts before any vitest run has exited, and each vitest run leaves a process of the pool for it', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  const cores = 8;
  const memoryBytes = 16 * G;
  await withRepo(base, both, behaviorFor(x, { sleepMs: 700 }), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, cores, memoryBytes, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    const all = runs();
    const vitest = all.filter((run) => run.cfg.testRunner === 'vitest');
    const command = all.filter((run) => run.cfg.testRunner === 'command');
    assert.equal(vitest.length, 2);
    assert.equal(command.length, 1);
    const firstExit = Math.min(...vitest.map((v) => v.end ?? Infinity));
    assert.ok(command[0]!.start < firstExit, `the node run started at ${command[0]!.start}, after a vitest run exited at ${firstExit}`);
    for (const v of vitest) assert.ok(overlap(command[0]!, v), 'the node run and a vitest run do not overlap');
    assert.equal('concurrency' in command[0]!.cfg, false);
    for (const v of vitest) assert.equal(v.cfg.concurrency, Math.max(1, Math.floor((testProcesses(cores, memoryBytes) - 1) / 2)));
  });
});

test('checkMutants: with a node run, a vitest run\'s concurrency is the pool less one, divided by the groups, and at least 1', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  for (const [cores, memoryBytes, groups] of [[4, 16 * G, 2], [8, 64 * G, 1], [16, 64 * G, 2]] as const) {
    await withRepo(base, both, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
      await checkMutants({ base: sha, root, stryker, workers: groups, cores, memoryBytes, log: NO_LOG });
      const vitest = runs().filter((run) => run.cfg.testRunner === 'vitest');
      assert.equal(vitest.length, groups);
      for (const v of vitest) assert.equal(v.cfg.concurrency, Math.max(1, Math.floor((testProcesses(cores, memoryBytes) - 1) / groups)), `cores ${cores}, ${groups} groups`);
    });
  }
});

test('[holds] checkMutants: with a node run and a pool of one process, a vitest run\'s concurrency is 1', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  await withRepo(base, both, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, cores: 1, memoryBytes: G, log: NO_LOG });
    const vitest = runs().filter((run) => run.cfg.testRunner === 'vitest');
    assert.equal(vitest.length, 2);
    for (const v of vitest) assert.equal(v.cfg.concurrency, 1);
  });
});

test('[holds] checkMutants: with no node run, a vitest run\'s concurrency is the whole pool divided by the groups', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const cores = 8;
  const memoryBytes = 16 * G;
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, cores, memoryBytes, log: NO_LOG });
    const all = runs();
    assert.equal(all.length, 2);
    for (const v of all) assert.equal(v.cfg.concurrency, Math.max(1, Math.floor(testProcesses(cores, memoryBytes) / 2)));
  });
});

/* ---- untested picks ---- */

test('checkMutants: a pick whose every run left no report is untested: listed sorted, logged, in no survivors and no static', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const ids = sorted(x.picks.map(idOf));
  const groups = vitestGroups(T2, 2);
  const logs: string[] = [];
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x, { noReportIfFirstTest: [groups[0]![0]!, groups[1]![0]!] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: (l: string) => logs.push(l) });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('vitest 1/2')) && r.problems.some((p: string) => p.includes('vitest 2/2')), JSON.stringify(r.problems));
    assert.deepEqual(r.untested, ids);
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.static, []);
    for (const id of ids) assert.ok(logs.some((l) => l.startsWith('  untested  ') && l.includes(id)), `no "  untested  " line for ${id}: ${logs.join('\n')}`);
  });
});

test('checkMutants: an untested pick needs no answer, and an answer naming it is stale', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const ids = sorted(x.picks.map(idOf));
  const groups = vitestGroups(T2, 2);
  const answersText = `## Equivalent mutants\n- ${ids[0]}: because\n`;
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x, { noReportIfFirstTest: [groups[0]![0]!, groups[1]![0]!] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, answersText, log: NO_LOG });
    assert.deepEqual(r.untested, ids);
    assert.deepEqual(r.stale, [`${ids[0]}: because`]);
    assert.deepEqual(r.survivors, []);
  });
});

test('checkMutants: a pick some run tested is judged by the runs that tested it, though another run of its file was ended', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const [a, b, c] = x.picks.map(idOf);
  const groups = vitestGroups(T2, 2);
  const byFirstTest = { [groups[1]![0]!]: { [a!]: 'Survived', [b!]: 'Killed', [c!]: 'Killed' } };
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x, { byFirstTest, noReportIfFirstTest: [groups[0]![0]!] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.untested, []);
    assert.deepEqual(r.survivors, [{ key: a, answer: null }]);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('vitest 1/2')), JSON.stringify(r.problems));
    assert.ok(!r.problems.some((p: string) => p.includes('vitest 2/2')), JSON.stringify(r.problems));
  });
});

test('checkMutants: the picks of a file whose only run was ended are untested, and the picks of another file are judged', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const hIds = sorted(x.picks.filter((c) => c.file === 'engine/h.ts').map(idOf));
  assert.ok(hIds.length > 0 && x.picks.some((c) => c.file === 'engine/g.ts'));
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  await withRepo(base, both, behaviorFor(x, { noReportIfRunner: ['command'] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.untested, hIds);
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.static, []);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('node')), JSON.stringify(r.problems));
    assert.deepEqual(sorted(r.sample), sorted(x.picks.map(idOf)));
  });
});

test('checkMutants: a pick a vitest run tested is judged by it, though the node run of its file was ended', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const [a] = x.picks.map(idOf);
  const base = { 'engine/g.ts': OLD, 'engine/t1.test.tsx': importer('g'), 'engine/g.test.ts': importer('g') };
  await withRepo(base, { 'engine/g.ts': G_TS }, behaviorFor(x, { statuses: { [a!]: 'Survived' }, noReportIfRunner: ['command'] }), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 1, log: NO_LOG });
    assert.deepEqual(sorted(runs().map((run) => run.cfg.testRunner)), ['command', 'vitest']);
    assert.deepEqual(r.untested, []);
    assert.deepEqual(r.survivors, [{ key: a, answer: null }]);
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('node')), JSON.stringify(r.problems));
  });
});

test('[holds] checkMutants: a pick that every run tested is judged as before, and has an empty untested', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const [a, b] = x.picks.map(idOf);
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x, { statuses: { [a!]: 'Survived', [b!]: 'NoCoverage' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.problems, []);
    assert.deepEqual(sorted(r.survivors.map((s: { key: string }) => s.key)), sorted([a!, b!]));
  });
});

/* ---- the limit ---- */

const SPLIT = /split/i;
const TASKS = /tasks/i;

test('checkMutants: runs ended at the limit are problems that name the run and the limit and say the PR is split along its plan\'s tasks, and their picks are untested', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  await withRepo(base, both, behaviorFor(x, { sleepMs: 10_000 }), async ({ root, sha, stryker }) => {
    const t0 = Date.now();
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, limitMinutes: 0.05, log: NO_LOG });
    assert.ok(Date.now() - t0 < 20_000, `took ${Date.now() - t0} ms`);
    assert.equal(r.ok, false);
    for (const run of ['vitest 1/2', 'vitest 2/2', 'node']) {
      const p = r.problems.find((q: string) => q.includes(run));
      assert.ok(p, `no problem names ${run}: ${JSON.stringify(r.problems)}`);
      assert.ok(/limit/.test(p!) && SPLIT.test(p!) && TASKS.test(p!), p);
      assert.ok(!/merge/i.test(p!), p);
    }
    assert.deepEqual(r.untested, sorted(x.picks.map(idOf)));
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.static, []);
  });
});

test('checkMutants: runs not started for the limit are problems of the same kind, and their picks are untested', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  const logs: string[] = [];
  await withRepo(base, both, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, limitMinutes: 0, log: (l: string) => logs.push(l) });
    assert.equal(runs().length, 0, 'a run was started with no minute left');
    assert.equal(r.ok, false);
    assert.ok(r.problems.length >= 3, JSON.stringify(r.problems));
    for (const p of r.problems) {
      assert.ok(/limit/.test(p) && SPLIT.test(p) && TASKS.test(p), p);
      assert.ok(!/merge/i.test(p), p);
    }
    assert.deepEqual(r.untested, sorted(x.picks.map(idOf)));
    for (const id of r.untested) assert.ok(logs.some((l) => l.startsWith('  untested  ') && l.includes(id)), id);
  });
});

test('[holds] checkMutants: a run ended at the limit is still a problem naming the run and the limit, so ok is false', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { sleepMs: 10_000 }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, limitMinutes: 0.05, log: NO_LOG });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('node') && p.includes('limit')), JSON.stringify(r.problems));
  });
});

/* ---- every shape has `untested` ---- */

test('checkMutants: every result shape has untested, [] where nothing ran', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  /* an early refusal: a base that is no commit */
  await withRepo({ 'engine/g.ts': OLD }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, stryker }) => {
    const r = await checkMutants({ base: 'no-such-ref', root, stryker, log: NO_LOG });
    assert.equal(r.ok, false);
    assert.deepEqual(r.untested, []);
  });
  /* no changed lines */
  await withRepo({ 'engine/g.ts': G_TS }, {}, behaviorFor(x), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, true);
    assert.deepEqual(r.untested, []);
  });
  /* changed lines, and no pick */
  await withRepo({ 'engine/s.ts': OLD, 'engine/s.test.ts': importer('s') }, { 'engine/s.ts': S_TS }, behaviorFor({ candidates: [], picks: [] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, true);
    assert.deepEqual(r.untested, []);
  });
  /* a run that finishes, with a survivor and without one */
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, true);
    assert.deepEqual(r.untested, []);
  });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { statuses: { [idOf(x.picks[0]!)]: 'Survived' } }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: NO_LOG });
    assert.equal(r.ok, false);
    assert.deepEqual(r.untested, []);
  });
});

test('checkMutants: a pick one run lists as static while another run of its file ended is untested', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const [a, b, c] = x.picks.map(idOf);
  const groups = vitestGroups(T2, 2);
  const byFirstTest = { [groups[0]![0]!]: { [a!]: 'Static', [b!]: 'Killed', [c!]: 'Killed' } };
  await withRepo({ 'engine/g.ts': OLD, ...vitestTests }, { 'engine/g.ts': G_TS }, behaviorFor(x, { byFirstTest, noReportIfFirstTest: [groups[1]![0]!] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.untested, [a]);
    assert.deepEqual(r.static, []);
    assert.deepEqual(r.survivors, []);
    assert.equal(r.ok, false);
  });
});

test('checkMutants: where only some runs ended, the picks those runs alone were to test are untested and the rest are judged', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const gIds = sorted(x.picks.filter((c) => c.file === 'engine/g.ts').map(idOf));
  const hPick = idOf(x.picks.find((c) => c.file === 'engine/h.ts')!);
  const groups = vitestGroups(T2, 2);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, ...vitestTests, 'engine/h.test.ts': importer('h') };
  await withRepo(base, both, behaviorFor(x, { statuses: { [hPick]: 'Survived' }, noReportIfFirstTest: [groups[0]![0]!, groups[1]![0]!] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: NO_LOG });
    assert.deepEqual(r.untested, gIds);
    assert.deepEqual(r.survivors, [{ key: hPick, answer: null }]);
    assert.equal(r.ok, false);
  });
});

test('checkMutants: a run ended or not started for the limit holds the words "split the PR along its plan\'s tasks" and not "merge"', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, limitMinutes: 0, log: NO_LOG });
    assert.ok(r.problems.length >= 1);
    for (const p of r.problems) {
      assert.ok(p.includes("split the PR along its plan's tasks"), p);
      assert.ok(!/merge/i.test(p), p);
    }
  });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { sleepMs: 10_000 }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, limitMinutes: 0.05, log: NO_LOG });
    assert.ok(r.problems.length >= 1);
    for (const p of r.problems) {
      assert.ok(p.includes("split the PR along its plan's tasks"), p);
      assert.ok(!/merge/i.test(p), p);
    }
  });
});
