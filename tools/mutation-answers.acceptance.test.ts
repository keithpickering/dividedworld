/**
 * Acceptance tests for an answer without a rerun (Task 3): `recheck` and `answers` on literals, and `checkMutants` with
 * `survivorsOut`, driven through its `stryker` option with a stand-in script on a scratch git repository. Boundary:
 * tools/mutation-answers.mjs and tools/check-mutants.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { HEADING, answers, recheck } from './mutation-answers.mjs';
import { answers as checkAnswers, checkMutants, enumerateMutants, sampleMutants } from './check-mutants.mjs';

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

/* ---- recheck ---- */

const saved = { version: 1, head: 'abc', sample: ['engine/a.ts:7:3 EqualityOperator', 'engine/a.ts:9:1 BlockStatement'], survivors: ['engine/a.ts:7:3 EqualityOperator'] };
const ANSWERED = '## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: same either way\n';

test('recheck: an answered survivor is ok', () => {
  assert.deepEqual(recheck(saved, ANSWERED, 'abc'), { ok: true, survivors: [{ key: 'engine/a.ts:7:3 EqualityOperator', answer: 'same either way' }], stale: [], problems: [] });
});

test('recheck: an unanswered survivor is not ok', () => {
  const r = recheck(saved, '', 'abc');
  assert.equal(r.ok, false);
  assert.deepEqual(r.survivors, [{ key: 'engine/a.ts:7:3 EqualityOperator', answer: null }]);
  assert.deepEqual(r.stale, []);
  assert.deepEqual(r.problems, []);
});

test('recheck: an answer that names no saved survivor is stale', () => {
  const r = recheck(saved, '## Equivalent mutants\n- engine/a.ts:9:1 BlockStatement: r\n', 'abc');
  assert.equal(r.ok, false);
  assert.deepEqual(r.survivors, [{ key: 'engine/a.ts:7:3 EqualityOperator', answer: null }]);
  assert.deepEqual(r.stale, ['engine/a.ts:9:1 BlockStatement: r']);
});

test('recheck: a result saved for another head is a problem that holds both heads', () => {
  const r = recheck(saved, ANSWERED, 'def');
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => p.includes('abc') && p.includes('def')), JSON.stringify(r.problems));
});

test('recheck: an answer with no reason is a problem that says so', () => {
  const r = recheck(saved, '## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator:\n', 'abc');
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => p.includes('no reason')), JSON.stringify(r.problems));
});

test('recheck: survivors are sorted by id', () => {
  const two = { ...saved, survivors: ['engine/b.ts:1:1 StringLiteral', 'engine/a.ts:7:3 EqualityOperator'] };
  const r = recheck(two, '', 'abc');
  assert.deepEqual(r.survivors.map((s) => s.key), ['engine/a.ts:7:3 EqualityOperator', 'engine/b.ts:1:1 StringLiteral']);
});

test('recheck: a saved result that is not the saved shape is one problem and no survivors', () => {
  for (const bad of [null, {}, { ...saved, version: 2 }, { ...saved, survivors: [7] }, { ...saved, sample: 'x' }, { ...saved, head: 5 }, { ...saved, sample: [1] }, 'text', 7]) {
    const r = recheck(bad, ANSWERED, 'abc');
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.equal(r.problems.length, 1, JSON.stringify(bad));
    assert.deepEqual(r.survivors, [], JSON.stringify(bad));
  }
});

/* ---- answers ---- */

test('answers: the module\'s answers and check-mutants\' are the same function', () => {
  assert.equal(answers, checkAnswers);
});

test('answers: the heading, a bullet, backticks, and a refusal of a malformed line', () => {
  assert.equal(HEADING, '## Equivalent mutants');
  assert.deepEqual([...answers('intro\n## Equivalent mutants\n- `engine/a b.ts:7:3 EqualityOperator`: same\n* engine/c.ts:1:2 BlockStatement: r\n\n## Next\nnot an answer\n')], [['engine/a b.ts:7:3 EqualityOperator', 'same'], ['engine/c.ts:1:2 BlockStatement', 'r']]);
  assert.deepEqual([...answers('### Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: same\n')], []);
  assert.throws(() => answers('## Equivalent mutants\nnot an answer\n'));
});

/* ---- checkMutants with survivorsOut ---- */

test('checkMutants: survivorsOut is written when there is no problem, and recheck reads it back to the same result', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  const [a, b] = x.picks.map(idOf);
  const base = { 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') };
  await withRepo(base, { 'engine/g.ts': G_TS }, behaviorFor(x, { statuses: { [b]: 'Survived' } }), async ({ dir, root, sha, stryker }) => {
    for (const answersText of ['', `## Equivalent mutants\n- ${b}: same either way\n- ${a}: killed anyway\n`]) {
      const out = path.join(dir, 'survivors.json');
      const r = await checkMutants({ base: sha, root, stryker, answersText, survivorsOut: out, log: () => {} });
      assert.deepEqual(r.problems, []);
      assert.deepEqual(r.survivors.map((s: { key: string }) => s.key), [b]);
      const file = JSON.parse(fs.readFileSync(out, 'utf8'));
      assert.deepEqual(file, { version: 1, head: sha, sample: r.sample, survivors: [b] });
      assert.deepEqual(r.sample, x.picks.map(idOf).sort());
      const again = recheck(file, answersText, sha);
      assert.deepEqual({ ok: again.ok, survivors: again.survivors, stale: again.stale }, { ok: r.ok, survivors: r.survivors, stale: r.stale });
      assert.deepEqual(again.problems, []);
      fs.rmSync(out);
    }
  });
});

test('checkMutants: survivorsOut holds the head it is given', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x), async ({ dir, root, sha, stryker }) => {
    const out = path.join(dir, 'survivors.json');
    await checkMutants({ base: sha, root, stryker, head: 'deadbeef', survivorsOut: out, log: () => {} });
    const file = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(file.head, 'deadbeef');
    assert.deepEqual(file.survivors, []);
    assert.equal(recheck(file, '', 'deadbeef').ok, true);
  });
});

test('checkMutants: with a problem, nothing is written to survivorsOut', async () => {
  const x = await picksOf({ 'engine/g.ts': G_TS });
  await withRepo({ 'engine/g.ts': OLD, 'engine/g.test.ts': importer('g') }, { 'engine/g.ts': G_TS }, behaviorFor(x, { omit: [idOf(x.picks[0])] }), async ({ dir, root, sha, stryker }) => {
    const out = path.join(dir, 'survivors.json');
    const r = await checkMutants({ base: sha, root, stryker, survivorsOut: out, log: () => {} });
    assert.ok(r.problems.length > 0);
    assert.equal(fs.existsSync(out), false);
  });
});
