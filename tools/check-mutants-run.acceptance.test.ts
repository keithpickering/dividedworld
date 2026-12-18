/**
 * Acceptance tests for running only the sample (Task 2): `sampleEntry`, `testProcesses`, and `checkMutants` driven through
 * its `stryker` option with a stand-in script, on a scratch git repository. The candidates come from Stryker's real
 * instrumenter inside the check. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { CHECK_LIMIT_MINUTES, MODULE_STRING_REASON, checkMutants, enumerateMutants, globEscape, sampleEntry, sampleMutants, testProcesses, vitestGroups } from './check-mutants.mjs';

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
      mutants.push({ mutatorName: c.mutatorName, replacement: c.replacement, status: pick ? status(key) : 'Survived', location: { start: { line, column } } });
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-sample-'));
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

const STRYKER_SAMPLE_PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'stryker-sample.mjs');
const G = 2 ** 30;

/* ---- sampleEntry, testProcesses ---- */

test('sampleEntry: a pick as a mutate entry, columns 0-based, glob characters escaped', () => {
  assert.equal(sampleEntry({ file: 'engine/g.ts', line: 4, column: 10, endLine: 4, endColumn: 19, mutatorName: 'ConditionalExpression', replacement: 'true' }), 'engine/g.ts:4:9-4:18');
  assert.equal(sampleEntry({ file: 'web/[id].tsx', line: 3, column: 44, endLine: 5, endColumn: 2, mutatorName: 'BlockStatement', replacement: '{}' }), 'web/[[]id[]].tsx:3:43-5:1');
});

test('testProcesses: the pool of test processes', () => {
  assert.equal(testProcesses(4, 16 * G), 16);
  assert.equal(testProcesses(8, 16 * G), 18);
  assert.equal(testProcesses(16, 64 * G), 64);
  assert.equal(testProcesses(1, 1 * G), 1);
  assert.equal(testProcesses(2, 0.5 * G), 1);
  assert.equal(testProcesses(4, 0), 1);
});

/* ---- checkMutants ---- */

test('checkMutants: every run is a real run, mutates only the picks, and names the sample ignorer and the picks\' file', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  assert.equal(x.picks.length, 3);
  const logs: string[] = [];
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.problems, []);
    assert.equal(r.ok, true);
    assert.deepEqual(r.sample, x.picks.map(idOf).sort());
    const all = runs();
    assert.ok(all.length >= 1, 'no Stryker run started');
    for (const run of all) {
      assert.equal(run.cfg.dryRunOnly, undefined, 'a run has dryRunOnly');
      assert.notEqual(run.cfg.logLevel, 'debug');
      assert.ok(run.cfg.ignorers.includes('sample'), JSON.stringify(run.cfg.ignorers));
      assert.ok(run.cfg.plugins.includes(STRYKER_SAMPLE_PLUGIN), JSON.stringify(run.cfg.plugins));
      assert.ok(run.cfg.dryRunTimeoutMinutes <= CHECK_LIMIT_MINUTES);
      assert.equal(typeof run.env.sampleFile, 'string');
    }
    assert.equal(CHECK_LIMIT_MINUTES, 30);
    assert.equal(all.length, 1);
    assert.equal(all[0].cfg.testRunner, 'command');
    assert.deepEqual(all[0].cfg.mutate, x.picks.map(sampleEntry));
    const key = (o: any) => JSON.stringify(o);
    assert.deepEqual(all[0].sample.map(key).sort(), x.picks.map((c) => key({ file: c.file, start: { line: c.line, column: c.column - 1 }, end: { line: c.endLine, column: c.endColumn - 1 } })).sort());
  });
});

test('checkMutants: a file of only module-level strings, and one of only a type, have no pick, and their tests are not run', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const logs: string[] = [];
  const base = { 'engine/g.ts': OLD, 'engine/s.ts': OLD, 'engine/ty.ts': OLD, 'engine/g.test.ts': importer('g'), 'engine/s.test.ts': importer('s'), 'engine/ty.test.ts': importer('ty') };
  await withRepo(base, { 'engine/g.ts': G_TS, 'engine/s.ts': S_TS, 'engine/ty.ts': T_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: (l: string) => logs.push(l) });
    assert.deepEqual(r.sample, x.picks.map(idOf).sort());
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.ok(all.length >= 1);
    for (const run of all) {
      for (const e of run.cfg.mutate) assert.ok(e.startsWith('engine/g.ts:'), e);
      const text = JSON.stringify(run.cfg);
      assert.ok(!text.includes('engine/s.test.ts') && !text.includes('engine/ty.test.ts'), text);
      assert.ok(text.includes('engine/g.test.ts'), text);
    }
    for (const f of ['engine/s.ts', 'engine/ty.ts']) assert.ok(logs.some((l) => l.includes(f) && l.includes('0 sampled')), `no "0 sampled" line for ${f}: ${logs.join('\n')}`);
    assert.equal(MODULE_STRING_REASON, 'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")');
  });
});

test('checkMutants: when no changed file has a pick, no Stryker run starts, ok is true, and an answer is stale', async () => {
  const x = { candidates: [] as Candidate[], picks: [] as Candidate[] };
  const answersText = '## Equivalent mutants\n- engine/s.ts:1:1 StringLiteral: because\n';
  await withRepo({ 'engine/s.ts': OLD, 'engine/ty.ts': OLD, 'engine/s.test.ts': importer('s') }, { 'engine/s.ts': S_TS, 'engine/ty.ts': T_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, answersText, log: () => {} });
    assert.equal(runs().length, 0, 'a Stryker run started');
    assert.equal(r.ok, true);
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.survivors, []);
    assert.deepEqual(r.stale, ['engine/s.ts:1:1 StringLiteral: because']);
  });
});

test('[holds] checkMutants: with no changed lines, no Stryker run starts, and an answer is stale', async () => {
  const x = { candidates: [] as Candidate[], picks: [] as Candidate[] };
  const answersText = '## Equivalent mutants\n- engine/g.ts:4:10 ConditionalExpression: because\n';
  await withRepo({ 'engine/g.ts': G_TS }, {}, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, answersText, log: () => {} });
    assert.equal(runs().length, 0);
    assert.equal(r.ok, true);
    assert.deepEqual(r.stale, ['engine/g.ts:4:10 ConditionalExpression: because']);
  });
});

test('checkMutants: workers 2 and five vitest test files make two runs at once, on the same picks, with half the pool each', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/[t3].test.tsx', 'engine/t4.test.tsx', 'engine/t5.test.tsx'];
  const groups = vitestGroups(tests, 2);
  const cores = 8;
  const memoryBytes = 16 * G;
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, { 'engine/g.ts': G_TS }, behaviorFor(x, { sleepMs: 700 }), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, cores, memoryBytes, log: () => {} });
    assert.deepEqual(r.problems, []);
    const all = runs();
    assert.equal(all.length, 2);
    assert.ok(all.every((run) => run.cfg.testRunner === 'vitest' && run.env.TZ === 'America/Los_Angeles'));
    assert.deepEqual(all.map((run) => JSON.stringify(run.cfg.testFiles)).sort(), groups.map((g) => JSON.stringify(g.map(globEscape))).sort());
    assert.deepEqual(all[0].cfg.mutate, all[1].cfg.mutate);
    assert.deepEqual(all[0].cfg.mutate, x.picks.map(sampleEntry));
    assert.ok(overlap(all[0], all[1]), `the runs do not overlap: ${all.map((a) => `${a.start}-${a.end}`).join(' ')}`);
    for (const run of all) assert.equal(run.cfg.concurrency, Math.max(1, Math.floor(testProcesses(cores, memoryBytes) / 2)));
    assert.equal(all[0].sample.length, x.picks.length);
  });
});

test('checkMutants: a vitest run\'s concurrency is at least 1', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ root, sha, stryker, runs }) => {
    await checkMutants({ base: sha, root, stryker, workers: 2, cores: 1, memoryBytes: G, log: () => {} });
    const all = runs();
    assert.equal(all.length, 2);
    for (const run of all) assert.equal(run.cfg.concurrency, 1);
  });
});

test('checkMutants: a problem from group 2 of 2 says vitest 2/2', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx', 'engine/t3.test.tsx', 'engine/t4.test.tsx', 'engine/t5.test.tsx'];
  const groups = vitestGroups(tests, 2);
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, { 'engine/g.ts': G_TS }, behaviorFor(x, { noReportIfFirstTest: [groups[1][0]] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('vitest 2/2')), JSON.stringify(r.problems));
    assert.ok(!r.problems.some((p: string) => p.includes('vitest 1/2')), JSON.stringify(r.problems));
  });
});

test('checkMutants: a file with node tests only is mutated in one command run, started beside the vitest runs and taking one slot of the pool, with no concurrency', async () => {
  const both = { 'engine/g.ts': G_TS, 'engine/h.ts': H_TS };
  const x = await picksOf(both);
  const gPicks = x.picks.filter((c) => c.file === 'engine/g.ts');
  const hPicks = x.picks.filter((c) => c.file === 'engine/h.ts');
  assert.ok(gPicks.length > 0 && hPicks.length > 0);
  const base = { 'engine/g.ts': OLD, 'engine/h.ts': OLD, 'engine/t1.test.tsx': importer('g'), 'engine/t2.test.tsx': importer('g'), 'engine/h.test.ts': importer('h') };
  await withRepo(base, both, behaviorFor(x, { sleepMs: 500 }), async ({ root, sha, stryker, runs }) => {
    const r = await checkMutants({ base: sha, root, stryker, workers: 2, cores: 4, memoryBytes: 16 * G, log: () => {} });
    assert.deepEqual(r.problems, []);
    const all = runs();
    const vitest = all.filter((run) => run.cfg.testRunner === 'vitest');
    const command = all.filter((run) => run.cfg.testRunner === 'command');
    assert.equal(vitest.length, 2);
    assert.equal(command.length, 1);
    assert.equal('concurrency' in command[0].cfg, false);
    assert.ok(command[0].cfg.commandRunner.command.includes('engine/h.test.ts'));
    assert.ok(!command[0].cfg.commandRunner.command.includes('t1.test.tsx'));
    assert.deepEqual(command[0].cfg.mutate, hPicks.map(sampleEntry));
    for (const v of vitest) {
      assert.deepEqual(v.cfg.mutate, gPicks.map(sampleEntry));
      assert.equal(v.cfg.concurrency, Math.max(1, Math.floor((testProcesses(4, 16 * G) - 1) / 2)));
      assert.ok(overlap(command[0], v), 'the command run and a vitest run do not overlap');
    }
    const firstExit = Math.min(...vitest.map((v) => v.end ?? Infinity));
    assert.ok(command[0].start < firstExit, `the command run started at ${command[0].start}, after a vitest run exited at ${firstExit}`);
    assert.deepEqual(r.sample, x.picks.map(idOf).sort());
  });
});

test('checkMutants: a pick survives only if every group gives it Survived or NoCoverage; other mutants of its node never do', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  assert.equal(x.picks.length, 3);
  const [a, b, c] = x.picks.map(idOf);
  const tests = ['engine/t1.test.tsx', 'engine/t2.test.tsx'];
  const groups = vitestGroups(tests, 2);
  const byFirstTest = {
    [groups[0][0]]: { [a]: 'Survived', [b]: 'Survived', [c]: 'Killed' },
    [groups[1][0]]: { [a]: 'Killed', [b]: 'NoCoverage', [c]: 'Killed' },
  };
  await withRepo({ 'engine/g.ts': OLD, ...Object.fromEntries(tests.map((t) => [t, importer('g')])) }, { 'engine/g.ts': G_TS }, behaviorFor(x, { byFirstTest, siblings: true }), async ({ root, sha, stryker }) => {
    const first = await checkMutants({ base: sha, root, stryker, workers: 2, log: () => {} });
    assert.deepEqual(first.problems, []);
    assert.deepEqual(first.survivors, [{ key: b, answer: null }]);
    assert.equal(first.ok, false);
    const answersText = `## Equivalent mutants\n- ${b}: same either way\n- ${a}: killed elsewhere\n`;
    const second = await checkMutants({ base: sha, root, stryker, workers: 2, answersText, log: () => {} });
    assert.deepEqual(second.survivors, [{ key: b, answer: 'same either way' }]);
    assert.equal(second.ok, true);
    assert.deepEqual(second.stale, [`${a}: killed elsewhere`]);
  });
});

test('checkMutants: a pick that no report lists is a problem that holds its id', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const missing = idOf(x.picks[1]);
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { omit: [missing] }), async ({ root, sha, stryker }) => {
    const r = await checkMutants({ base: sha, root, stryker, log: () => {} });
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes(missing)), JSON.stringify(r.problems));
    assert.ok(!r.problems.some((p: string) => p.includes(idOf(x.picks[0]))), JSON.stringify(r.problems));
  });
});

test('checkMutants: past limitMinutes, a run is a problem naming it and the limit, and the check returns within 20 seconds', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { sleepMs: 10_000 }), async ({ root, sha, stryker, runs }) => {
    const t0 = Date.now();
    const r = await checkMutants({ base: sha, root, stryker, limitMinutes: 0.05, log: () => {} });
    const took = Date.now() - t0;
    assert.equal(r.ok, false);
    assert.ok(r.problems.some((p: string) => p.includes('node') && p.includes('limit')), JSON.stringify(r.problems));
    assert.ok(took < 20_000, `took ${took} ms`);
    const all = runs();
    assert.ok(all.length >= 1);
    for (const run of all) assert.ok(run.cfg.dryRunTimeoutMinutes <= 0.05, `dryRunTimeoutMinutes ${run.cfg.dryRunTimeoutMinutes}`);
  });
});
