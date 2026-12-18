/**
 * Acceptance tests for what the mutation check samples, and which tests it holds a file to (Task 3): SWEEPS, DOUBLES,
 * NEAREST_PER_FILE, `changedLines`, `testsFor`, `budgetTests` and `sampleMutants`. Pure functions: no Stryker, no repository.
 * Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOUBLES, NEAREST_PER_FILE, SWEEPS, budgetTests, changedLines, rankTests, sampleMutants, sampleRank, testsFor } from './check-mutants.mjs';

type Candidate = { file: string; line: number; column: number; endLine: number; endColumn: number; mutatorName: string; replacement: string };
type List = { file: string; tests: string[] };

/* ---- SWEEPS, NEAREST_PER_FILE, DOUBLES ---- */

test('SWEEPS is a frozen array of exactly the two sweeps', () => {
  assert.deepEqual([...SWEEPS], ['web/a11y-screens.test.tsx', 'web/a11y.test.tsx']);
  assert.ok(Array.isArray(SWEEPS) && Object.isFrozen(SWEEPS));
});

test('NEAREST_PER_FILE is 6', () => {
  assert.equal(NEAREST_PER_FILE, 6);
});

const isDouble = (p: string) => DOUBLES.some((re: RegExp) => { re.lastIndex = 0; return re.test(p); });
const DOUBLE_PATHS = [
  'engine/ui/data/fake.ts',
  'web/src/demo.ts',
  'web/src/data/fixtures/boards.ts',
  'engine/bbcode/phrase.fixtures.ts',
  'engine/ui/bbcode/cover-off.fixture.tsx',
  'engine/ui/test-world.tsx',
  'instances/divided-world/cards/test-kit.ts',
];
const NOT_DOUBLE_PATHS = [
  'engine/ui/data/api.ts',
  'engine/ui/data/moves.ts',
  'engine/ui/thread/Thread.tsx',
  'web/src/data/backend.ts',
  'engine/ui/router.tsx',
  'engine/rules/instance.ts',
  'instances/divided-world/system/fixtures/hype-man.ts',
];

test('DOUBLES is a frozen array of RegExps, and a path is a double when any matches it', () => {
  assert.ok(Array.isArray(DOUBLES) && Object.isFrozen(DOUBLES));
  assert.ok(DOUBLES.length > 0 && DOUBLES.every((re: unknown) => re instanceof RegExp));
  for (const p of DOUBLE_PATHS) assert.ok(isDouble(p), `${p} is a double`);
});

test('DOUBLES: these paths are not doubles, while the paths beside them are', () => {
  assert.ok(isDouble('engine/ui/data/fake.ts'), 'the anchor: a double is found');
  for (const p of NOT_DOUBLE_PATHS) assert.ok(!isDouble(p), `${p} is not a double`);
  /* a folder named `fixtures` outside web/src/data/ is not one */
  assert.ok(isDouble('web/src/data/fixtures/boards.ts') && !isDouble('instances/divided-world/system/fixtures/hype-man.ts'));
});

/* ---- changedLines ---- */

const diffOf = (files: string[]) => files.map((f) => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n@@ -1,0 +1,2 @@\n+a\n+b\n`).join('');

test('changedLines leaves out every double, as it leaves out a test file', () => {
  const kept = changedLines(diffOf([...DOUBLE_PATHS, ...NOT_DOUBLE_PATHS, 'engine/ui/thread/Thread.test.tsx'])).map((c: { file: string }) => c.file);
  assert.deepEqual(kept, NOT_DOUBLE_PATHS);
});

test('changedLines: a diff of doubles alone has no changed line', () => {
  assert.deepEqual(changedLines(diffOf(DOUBLE_PATHS)), []);
});

test('[holds] changedLines is otherwise unchanged: ranges, test files, declaration files and other folders', () => {
  const diff = [
    'diff --git a/engine/x.ts b/engine/x.ts',
    '--- a/engine/x.ts',
    '+++ b/engine/x.ts',
    '@@ -3,0 +4,2 @@',
    '+a',
    '+b',
    '@@ -9 +11 @@',
    '-c',
    '+d',
    'diff --git a/engine/x.test.ts b/engine/x.test.ts',
    '--- a/engine/x.test.ts',
    '+++ b/engine/x.test.ts',
    '@@ -1,0 +1 @@',
    '+t',
    'diff --git a/engine/x.d.ts b/engine/x.d.ts',
    '--- a/engine/x.d.ts',
    '+++ b/engine/x.d.ts',
    '@@ -1,0 +1 @@',
    '+t',
    'diff --git a/tools/y.ts b/tools/y.ts',
    '--- a/tools/y.ts',
    '+++ b/tools/y.ts',
    '@@ -1,0 +1 @@',
    '+t',
    '',
  ].join('\n');
  assert.deepEqual(changedLines(diff), [{ file: 'engine/x.ts', ranges: [[4, 5], [11, 11]] }]);
});

/* ---- testsFor ---- */

const readFrom = (files: Record<string, string>) => (f: string) => files[f] ?? null;
const imports = (...mods: string[]) => mods.map((m) => `import { x } from '${m}';`).join('\n') + '\nexport const used = 1;\n';

test('testsFor never returns a sweep that imports the file directly', () => {
  const files = {
    'engine/g.ts': 'export const x = 1;\n',
    'engine/g.test.tsx': imports('./g'),
    'web/a11y.test.tsx': imports('../engine/g'),
    'web/a11y-screens.test.tsx': imports('../engine/g'),
    'web/other.test.tsx': imports('../engine/g'),
  };
  const r = testsFor('engine/g.ts', Object.keys(files).filter((f) => f.endsWith('.test.tsx')), readFrom(files), []);
  assert.deepEqual(r, { vitest: ['engine/g.test.tsx', 'web/other.test.tsx'], node: [] });
});

test('testsFor never returns a sweep that is among the PR\'s tests and reaches the file', () => {
  const files = {
    'engine/g.ts': 'export const x = 1;\n',
    'web/hub.ts': imports('../engine/g'),
    'engine/g.test.tsx': imports('./g'),
    'web/a11y.test.tsx': imports('./hub'),
    'web/a11y-screens.test.tsx': imports('./hub'),
    'web/pr.test.tsx': imports('./hub'),
  };
  const prTests = ['web/a11y.test.tsx', 'web/a11y-screens.test.tsx', 'web/pr.test.tsx'];
  const r = testsFor('engine/g.ts', ['engine/g.test.tsx'], readFrom(files), prTests);
  assert.deepEqual(r, { vitest: ['engine/g.test.tsx', 'web/pr.test.tsx'], node: [] });
});

test('testsFor: a sweep in both the test files and the PR\'s tests is still left out, and with nothing else the file has no test', () => {
  const files = {
    'engine/g.ts': 'export const x = 1;\n',
    'web/a11y.test.tsx': imports('../engine/g'),
  };
  assert.deepEqual(testsFor('engine/g.ts', ['web/a11y.test.tsx'], readFrom(files), ['web/a11y.test.tsx']), { vitest: [], node: [] });
});

test('[holds] testsFor: tests other than the sweeps are chosen as before, split by runner', () => {
  const files = {
    'engine/g.ts': 'export const x = 1;\n',
    'engine/g.test.ts': imports('./g'),
    'engine/g.test.tsx': imports('./g'),
    'web/hub.ts': imports('../engine/g'),
    'web/pr.test.tsx': imports('./hub'),
    'web/not-pr.test.tsx': imports('./hub'),
  };
  const r = testsFor('engine/g.ts', ['engine/g.test.ts', 'engine/g.test.tsx', 'web/not-pr.test.tsx'], readFrom(files), ['web/pr.test.tsx']);
  assert.deepEqual(r, { vitest: ['engine/g.test.tsx', 'web/pr.test.tsx'], node: ['engine/g.test.ts'] });
});

/* ---- budgetTests ---- */

/** The test files `${dir}/t01.test.ts` ... as many as `n`, so that their rank for a file in `dir` is their path order. */
const tests = (dir: string, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `${dir}/t${String(from + i).padStart(2, '0')}.test.ts`);
const span = (dir: string, from: number, to: number) => tests(dir, from, to);
const chosenOf = (r: List[], file: string) => r.find((x) => x.file === file)?.tests;

/** Today's `budgetTests`, as an oracle: used where every list holds at most NEAREST_PER_FILE tests. */
function today(lists: List[], prTests: string[], budget: number): List[] {
  const limit = Number.isNaN(budget) || budget < 0 ? 0 : Math.floor(budget);
  const files = [...lists].sort((x, y) => (x.file < y.file ? -1 : x.file > y.file ? 1 : 0)).map((l) => ({ file: l.file, ranked: rankTests(l.file, l.tests) as string[] }));
  const chosen = new Set<string>();
  const pr = new Set(prTests);
  for (const f of files) for (const t of f.ranked) if (pr.has(t)) chosen.add(t);
  for (const f of files) if (f.ranked.length) chosen.add(f.ranked[0]!);
  for (let more = true; more && chosen.size < limit; ) {
    more = false;
    for (const f of files) {
      if (chosen.size >= limit) break;
      const next = f.ranked.find((t) => !chosen.has(t));
      if (next !== undefined) { chosen.add(next); more = true; }
    }
  }
  return files.map((f) => ({ file: f.file, tests: f.ranked.filter((t) => chosen.has(t)) }));
}

test('budgetTests: the round-robin never takes a file\'s test further than NEAREST_PER_FILE into its ranked list', () => {
  const all = tests('engine', 1, 10);
  const r = budgetTests([{ file: 'engine/a.ts', tests: all }], [], 100);
  assert.deepEqual(chosenOf(r, 'engine/a.ts'), all.slice(0, 6));
});

test('budgetTests: the PR\'s tests in a list are all chosen, past every bound, and do not count toward the position', () => {
  const all = tests('engine', 1, 12);
  const pr = [all[8]!, all[11]!];
  const far = budgetTests([{ file: 'engine/a.ts', tests: all }], pr, 100);
  assert.deepEqual(chosenOf(far, 'engine/a.ts'), [...all.slice(0, 6), all[8]!, all[11]!]);
  const near = budgetTests([{ file: 'engine/a.ts', tests: all }], [all[1]!], 100);
  /* t02 is the PR's, so the first six that are not are t01 and t03 to t07 */
  assert.deepEqual(chosenOf(near, 'engine/a.ts'), all.slice(0, 7));
});

test('budgetTests: with a large budget each file gets its own nearest six, and the sum can be under the budget', () => {
  const lists = [
    { file: 'engine/a/a.ts', tests: tests('engine/a', 1, 8) },
    { file: 'engine/b/b.ts', tests: tests('engine/b', 1, 8) },
  ];
  const r = budgetTests(lists, [], 20);
  assert.deepEqual(chosenOf(r, 'engine/a/a.ts'), tests('engine/a', 1, 6));
  assert.deepEqual(chosenOf(r, 'engine/b/b.ts'), tests('engine/b', 1, 6));
});

test('budgetTests: a test chosen for one file is listed for every file whose nearest six hold it, and for no other', () => {
  /* a's list is t01..t08 (nearest six: t01..t06); b's is t03..t10 (nearest six: t03..t08) */
  const lists = [
    { file: 'engine/a.ts', tests: tests('engine', 1, 8) },
    { file: 'engine/b.ts', tests: tests('engine', 3, 10) },
  ];
  const r = budgetTests(lists, [], 100);
  assert.deepEqual(chosenOf(r, 'engine/a.ts'), tests('engine', 1, 6));
  assert.deepEqual(chosenOf(r, 'engine/b.ts'), tests('engine', 3, 8));
});

test('budgetTests: a first ranked test is chosen past the budget, but is not listed for a file whose nearest six lack it', () => {
  /* b's first ranked test is t07, which is the seventh of a's list */
  const lists = [
    { file: 'engine/a.ts', tests: tests('engine', 1, 8) },
    { file: 'engine/b.ts', tests: tests('engine', 7, 12) },
  ];
  const r = budgetTests(lists, [], 2);
  assert.deepEqual(chosenOf(r, 'engine/a.ts'), ['engine/t01.test.ts']);
  assert.deepEqual(chosenOf(r, 'engine/b.ts'), ['engine/t07.test.ts']);
});

test('[holds] budgetTests: a first ranked test that is the PR\'s is the only one chosen at no budget; the next test is not taken in its place', () => {
  const all = tests('engine', 1, 10);
  const r = budgetTests([{ file: 'engine/a.ts', tests: all }], [all[0]!], 0);
  assert.deepEqual(chosenOf(r, 'engine/a.ts'), [all[0]!]);
});

test('budgetTests: a first ranked test that is the PR\'s is chosen, and the nearest six that are not the PR\'s follow it', () => {
  const all = tests('engine', 1, 10);
  const r = budgetTests([{ file: 'engine/a.ts', tests: all }], [all[0]!], 100);
  assert.deepEqual(chosenOf(r, 'engine/a.ts'), all.slice(0, 7));
});

test('[holds] budgetTests: each file\'s first ranked test is chosen past the budget, and the PR\'s tests past every bound', () => {
  const lists = [
    { file: 'engine/a/a.ts', tests: tests('engine/a', 1, 3) },
    { file: 'engine/b/b.ts', tests: [...tests('engine/b', 1, 9)] },
  ];
  const pr = tests('engine/b', 2, 9);
  const r = budgetTests(lists, pr, 0);
  assert.deepEqual(chosenOf(r, 'engine/a/a.ts'), ['engine/a/t01.test.ts']);
  assert.deepEqual(chosenOf(r, 'engine/b/b.ts'), tests('engine/b', 1, 9));
});

test('[holds] budgetTests: the round-robin shares the budget file by file, in path order', () => {
  const lists = [
    { file: 'engine/b/b.ts', tests: tests('engine/b', 1, 6) },
    { file: 'engine/a/a.ts', tests: tests('engine/a', 1, 6) },
  ];
  const r = budgetTests(lists, [], 9);
  assert.deepEqual(r.map((x: List) => x.file), ['engine/a/a.ts', 'engine/b/b.ts']);
  assert.deepEqual(chosenOf(r, 'engine/a/a.ts'), tests('engine/a', 1, 5));
  assert.deepEqual(chosenOf(r, 'engine/b/b.ts'), tests('engine/b', 1, 4));
});

test('[holds] budgetTests: with every list at most NEAREST_PER_FILE tests long, the result is exactly what it was', () => {
  const shapes: { lists: List[]; pr: string[] }[] = [
    { lists: [{ file: 'engine/a.ts', tests: tests('engine', 1, 6) }, { file: 'engine/b.ts', tests: tests('engine', 4, 9) }], pr: [] },
    { lists: [{ file: 'engine/a.ts', tests: tests('engine', 1, 6) }, { file: 'engine/b.ts', tests: tests('engine', 4, 9) }], pr: ['engine/t05.test.ts', 'engine/t09.test.ts'] },
    { lists: [{ file: 'web/a.ts', tests: ['web/a.test.ts', 'web/x.test.ts', 'engine/y.test.ts'] }, { file: 'web/b.ts', tests: ['web/x.test.ts', 'web/b.test.ts'] }, { file: 'engine/c.ts', tests: [] }], pr: ['engine/y.test.ts'] },
    { lists: [{ file: 'engine/a/a.ts', tests: tests('engine/a', 1, 6) }, { file: 'engine/b/b.ts', tests: tests('engine/b', 1, 6) }, { file: 'engine/c/c.ts', tests: tests('engine/c', 1, 6) }], pr: [] },
  ];
  for (const { lists, pr } of shapes) {
    for (const budget of [0, 1, 2, 3, 5, 8, 20, 100, Number.NaN, -4, 3.7]) {
      assert.deepEqual(budgetTests(lists, pr, budget), today(lists, pr, budget), `budget ${budget}`);
    }
  }
});

/** A deterministic shuffle. */
const shuffled = <T>(xs: T[], seed: number): T[] => xs.map((x, i) => [x, (Math.sin(i * 12.9898 + seed) * 43758.5453) % 1] as const).sort((p, q) => p[1] - q[1]).map((p) => p[0]);

test('[holds] budgetTests: the result is independent of the order of the lists, of each list\'s tests and of prTests', () => {
  const lists: List[] = [
    { file: 'engine/a.ts', tests: tests('engine', 1, 9) },
    { file: 'engine/b.ts', tests: tests('engine', 4, 12) },
    { file: 'web/c.ts', tests: [...tests('web', 1, 3), ...tests('engine', 8, 9)] },
  ];
  const pr = ['engine/t02.test.ts', 'engine/t11.test.ts', 'web/t03.test.ts'];
  const want = budgetTests(lists, pr, 11);
  for (const seed of [1, 2, 3, 4]) {
    const mixed = shuffled(lists, seed).map((l, i) => ({ file: l.file, tests: shuffled(l.tests, seed + i) }));
    assert.deepEqual(budgetTests(mixed, shuffled(pr, seed), 11), want, `seed ${seed}`);
  }
  assert.ok(want.some((x: List) => x.tests.length > 0));
});

/* ---- sampleMutants ---- */

const lineText = (n: number) => `const value${n} = compute(${n}) + ${n};`;
/** A file of `n` lines, each its own text, so every candidate has occurrence 0. */
const SEED = 'a';
const body = (file: string, n: number) => Array.from({ length: n }, (_, i) => `${lineText(i + 1)} // ${SEED}${file}`).join('\n') + '\n';
const candidateAt = (file: string, line: number): Candidate => ({ file, line, column: 1, endLine: line, endColumn: 10, mutatorName: 'ArithmeticOperator', replacement: '-' });
const world = (counts: Record<string, number>) => {
  const files: Record<string, string> = {};
  const cands: Candidate[] = [];
  for (const [file, n] of Object.entries(counts)) {
    files[file] = body(file, n);
    for (let l = 1; l <= n; l++) cands.push(candidateAt(file, l));
  }
  return { files, cands, read: (f: string) => files[f] ?? null };
};
const rankOf = (files: Record<string, string>, c: Candidate) => sampleRank(c.file, (files[c.file]!.split('\n')[c.line - 1] ?? '').trim(), c.mutatorName, c.replacement, 0);
const byLocation = (a: Candidate, b: Candidate) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || a.column - b.column;

/** The dealt sample as the spec states it: the files in string order, each file's lines by ascending rank, a round at a time. */
function dealt(w: ReturnType<typeof world>, limit: number): Candidate[] {
  const keep = Number.isNaN(limit) ? 1 : Math.max(1, Math.floor(limit));
  const byFile = new Map<string, Candidate[]>();
  for (const c of w.cands) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c]);
  const order = [...byFile.keys()].sort();
  const queues = order.map((f) => byFile.get(f)!.map((c) => ({ c, r: rankOf(w.files, c) })).sort((a, b) => (a.r < b.r ? -1 : 1)).map((x) => x.c));
  const out: Candidate[] = [];
  for (let round = 0; out.length < keep; round++) {
    let any = false;
    for (const q of queues) {
      if (out.length >= keep) break;
      if (round < q.length) { out.push(q[round]!); any = true; }
    }
    if (!any) break;
  }
  return out.sort(byLocation);
}
/** Today's pick over all files together: the lowest ranks. */
const lowest = (w: ReturnType<typeof world>, limit: number): Candidate[] => [...w.cands].sort((a, b) => (rankOf(w.files, a) < rankOf(w.files, b) ? -1 : 1)).slice(0, limit).sort(byLocation);
const sameSet = (a: Candidate[], b: Candidate[]) => JSON.stringify(a) === JSON.stringify(b);

test('sampleMutants deals across files: each round takes the next line of each file, and the deal stops at the limit', () => {
  const w = world({ 'engine/f1.ts': 5, 'engine/f2.ts': 5, 'engine/f3.ts': 5, 'engine/f4.ts': 5, 'engine/f5.ts': 5, 'engine/f6.ts': 5 });
  assert.ok(!sameSet(dealt(w, 6), lowest(w, 6)), 'the scenario cannot tell dealing from the lowest ranks');
  assert.deepEqual(sampleMutants(w.cands, w.read, 6), dealt(w, 6));
  assert.equal(sampleMutants(w.cands, w.read, 6).length, 6);
  assert.deepEqual(sampleMutants(w.cands, w.read, 6).map((c: Candidate) => c.file), ['engine/f1.ts', 'engine/f2.ts', 'engine/f3.ts', 'engine/f4.ts', 'engine/f5.ts', 'engine/f6.ts']);
});

test('sampleMutants: a second round takes each file\'s second line, and a file with none left is passed', () => {
  const w = world({ 'engine/big.ts': 9, 'engine/one.ts': 1, 'engine/two.ts': 2 });
  for (const limit of [2, 3, 4, 5, 6, 7]) {
    assert.deepEqual(sampleMutants(w.cands, w.read, limit), dealt(w, limit), `limit ${limit}`);
  }
  assert.ok(!sameSet(dealt(w, 4), lowest(w, 4)) || !sameSet(dealt(w, 5), lowest(w, 5)) || !sameSet(dealt(w, 3), lowest(w, 3)), 'the scenario cannot tell dealing from the lowest ranks');
});

test('sampleMutants: files are dealt in JavaScript string order, not locale order', () => {
  /* 'engine/Z.ts' < 'engine/a.ts' as code units; a locale order puts them the other way round */
  const w = world({ 'engine/a.ts': 4, 'engine/Z.ts': 4, 'engine/b.ts': 4 });
  const got = sampleMutants(w.cands, w.read, 1);
  assert.deepEqual(got, dealt(w, 1));
  assert.deepEqual(got.map((c: Candidate) => c.file), ['engine/Z.ts']);
  assert.deepEqual(sampleMutants(w.cands, w.read, 2).map((c: Candidate) => c.file), ['engine/Z.ts', 'engine/a.ts']);
});

test('sampleMutants: a limit is floored, and under 1 or NaN is 1, dealt from the first file', () => {
  const w = world({ 'engine/f1.ts': 4, 'engine/f2.ts': 4, 'engine/f3.ts': 4 });
  assert.deepEqual(sampleMutants(w.cands, w.read, 2.9), dealt(w, 2));
  assert.deepEqual(sampleMutants(w.cands, w.read, 2.9).map((c: Candidate) => c.file), ['engine/f1.ts', 'engine/f2.ts']);
  for (const limit of [1, 0, -3, 0.5, Number.NaN]) {
    const got = sampleMutants(w.cands, w.read, limit);
    assert.equal(got.length, 1, `limit ${limit}`);
    assert.equal(got[0]!.file, 'engine/f1.ts', `limit ${limit}`);
    assert.deepEqual(got, dealt(w, 1), `limit ${limit}`);
  }
});

test('sampleMutants returns the kept picks sorted by file, line and column', () => {
  const w = world({ 'engine/f2.ts': 6, 'engine/f1.ts': 6 });
  const got = sampleMutants([...w.cands].reverse(), w.read, 5);
  assert.deepEqual(got, [...got].sort(byLocation));
  assert.deepEqual(got, dealt(w, 5));
  assert.ok(!sameSet(dealt(w, 5), lowest(w, 5)), 'the scenario cannot tell dealing from the lowest ranks');
});

test('[holds] sampleMutants: one file, or no more lines than the limit, gives the lowest ranks, as before', () => {
  const one = world({ 'engine/only.ts': 12 });
  for (const limit of [1, 4, 7, 12, 50]) assert.deepEqual(sampleMutants(one.cands, one.read, limit), lowest(one, limit), `limit ${limit}`);
  const few = world({ 'engine/f1.ts': 3, 'engine/f2.ts': 2, 'engine/f3.ts': 4 });
  assert.deepEqual(sampleMutants(few.cands, few.read, 9), lowest(few, 9));
  assert.deepEqual(sampleMutants(few.cands, few.read, 50), lowest(few, 50));
  assert.equal(sampleMutants(few.cands, few.read).length, 9);
  for (const limit of [0, -1, Number.NaN, 0.9]) assert.deepEqual(sampleMutants(one.cands, one.read, limit), lowest(one, 1));
});

test('[holds] sampleMutants: a line inserted above a file\'s changed lines moves no pick', () => {
  const counts = { 'engine/f1.ts': 5, 'engine/f2.ts': 5, 'engine/f3.ts': 5 };
  const w = world(counts);
  const shiftedFiles: Record<string, string> = {};
  for (const [f, text] of Object.entries(w.files)) shiftedFiles[f] = `// inserted above\n${text}`;
  const shifted = w.cands.map((c) => ({ ...c, line: c.line + 1, endLine: c.endLine + 1 }));
  const textsOf = (cs: Candidate[], files: Record<string, string>) => cs.map((c) => `${c.file}:${files[c.file]!.split('\n')[c.line - 1]}`);
  for (const limit of [3, 6, 11]) {
    const before = sampleMutants(w.cands, w.read, limit);
    const after = sampleMutants(shifted, (f: string) => shiftedFiles[f] ?? null, limit);
    assert.deepEqual(textsOf(after, shiftedFiles), textsOf(before, w.files), `limit ${limit}`);
  }
});
