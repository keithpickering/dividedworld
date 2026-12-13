/**
 * Acceptance tests for the sample (Task 1): `enumerateMutants`, `sampleRank` and `sampleMutants`. The candidates of
 * `enumerateMutants` come from Stryker's real instrumenter. Boundary: tools/check-mutants.mjs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { SAMPLE_LIMIT, enumerateMutants, sampleMutants, sampleRank } from './check-mutants.mjs';

type Candidate = { file: string; line: number; column: number; endLine: number; endColumn: number; mutatorName: string; replacement: string };

const G_TS = [
  "export const NAME = 'kay';",
  'export const LOUD = `${NAME}!`;',
  'export function greet(age: number): string {',
  "  return age >= 18 ? 'hello' : 'hi';",
  '}',
  "export class Box { label = 'box'; }",
  '',
].join('\n');

/** `line:column-endLine:endColumn mutatorName replacement` */
const show = (c: Candidate) => `${c.line}:${c.column}-${c.endLine}:${c.endColumn} ${c.mutatorName} ${c.replacement}`;
const cand = (file: string, line: number, column: number, endLine: number, endColumn: number, mutatorName: string, replacement: string): Candidate => ({ file, line, column, endLine, endColumn, mutatorName, replacement });
const G_ALL = [
  cand('engine/g.ts', 3, 44, 5, 2, 'BlockStatement', '{}'),
  cand('engine/g.ts', 4, 10, 4, 19, 'ConditionalExpression', 'false'),
  cand('engine/g.ts', 4, 10, 4, 19, 'ConditionalExpression', 'true'),
  cand('engine/g.ts', 4, 10, 4, 19, 'EqualityOperator', 'age < 18'),
  cand('engine/g.ts', 4, 10, 4, 19, 'EqualityOperator', 'age > 18'),
  cand('engine/g.ts', 4, 22, 4, 29, 'StringLiteral', '""'),
  cand('engine/g.ts', 4, 32, 4, 36, 'StringLiteral', '""'),
  cand('engine/g.ts', 6, 28, 6, 33, 'StringLiteral', '""'),
];
const readG = (f: string) => (f === 'engine/g.ts' ? G_TS : null);

/** The rank as the spec defines it, written out here and not taken from the module under test. */
const rank = (file: string, lineText: string, mutatorName: string, replacement: string, occurrence: number) =>
  crypto.createHash('sha256').update(JSON.stringify([file, lineText.trim(), mutatorName, replacement, occurrence])).digest('hex');

const order = (a: Candidate, b: Candidate) =>
  (a.file < b.file ? -1 : a.file > b.file ? 1 : 0) || a.line - b.line || a.column - b.column
  || (a.mutatorName < b.mutatorName ? -1 : a.mutatorName > b.mutatorName ? 1 : 0)
  || (a.replacement < b.replacement ? -1 : a.replacement > b.replacement ? 1 : 0);

/** The spec's sample, independently: one candidate on each line (lowest rank), the `limit` lowest ranks, sorted. */
function expectedSample(candidates: Candidate[], read: (f: string) => string | null, limit: number): Candidate[] {
  const sorted = [...candidates].sort(order);
  const seen = new Map<string, number>();
  const ranked = sorted.map((c) => {
    const text = (read(c.file) ?? '').split('\n')[c.line - 1].trim();
    const k = JSON.stringify([c.file, text, c.mutatorName, c.replacement]);
    const occurrence = seen.get(k) ?? 0;
    seen.set(k, occurrence + 1);
    return { c, r: rank(c.file, text, c.mutatorName, c.replacement, occurrence) };
  });
  const byLine = new Map<string, { c: Candidate; r: string }>();
  for (const x of ranked) {
    const k = `${x.c.file}\0${x.c.line}`;
    const best = byLine.get(k);
    if (!best || x.r < best.r) byLine.set(k, x);
  }
  return [...byLine.values()].sort((a, b) => (a.r < b.r ? -1 : 1)).slice(0, limit).map((x) => x.c).sort(order);
}

/* ---- enumerateMutants ---- */

test('enumerateMutants: the whole of engine/g.ts gives the eight candidates, in the spec\'s order', async () => {
  const r = await enumerateMutants([{ file: 'engine/g.ts', ranges: [[1, 6]] }], readG);
  assert.ok('candidates' in r, JSON.stringify(r));
  assert.deepEqual(r.candidates.map(show), [
    '3:44-5:2 BlockStatement {}',
    '4:10-4:19 ConditionalExpression false',
    '4:10-4:19 ConditionalExpression true',
    '4:10-4:19 EqualityOperator age < 18',
    '4:10-4:19 EqualityOperator age > 18',
    '4:22-4:29 StringLiteral ""',
    '4:32-4:36 StringLiteral ""',
    '6:28-6:33 StringLiteral ""',
  ]);
  assert.ok(r.candidates.every((c: Candidate) => c.file === 'engine/g.ts'));
  assert.deepEqual(r.candidates, G_ALL);
});

test('enumerateMutants: line 4 alone gives the six on that line, since the block is not inside the range', async () => {
  const r = await enumerateMutants([{ file: 'engine/g.ts', ranges: [[4, 4]] }], readG);
  assert.ok('candidates' in r, JSON.stringify(r));
  assert.deepEqual(r.candidates.map(show), [
    '4:10-4:19 ConditionalExpression false',
    '4:10-4:19 ConditionalExpression true',
    '4:10-4:19 EqualityOperator age < 18',
    '4:10-4:19 EqualityOperator age > 18',
    '4:22-4:29 StringLiteral ""',
    '4:32-4:36 StringLiteral ""',
  ]);
});

test('enumerateMutants: lines 3 to 5 give the block and the six, and not the class field', async () => {
  const r = await enumerateMutants([{ file: 'engine/g.ts', ranges: [[3, 5]] }], readG);
  assert.ok('candidates' in r, JSON.stringify(r));
  assert.deepEqual(r.candidates.map(show), G_ALL.slice(0, 7).map(show));
});

test('enumerateMutants: the module-level strings of lines 1 and 2 are left out', async () => {
  const r = await enumerateMutants([{ file: 'engine/g.ts', ranges: [[1, 2]] }], readG);
  assert.deepEqual(r, { candidates: [] });
});

test('enumerateMutants: two files are sorted by path in JavaScript string order', async () => {
  const read = (f: string) => (f === 'engine/a.ts' || f === 'engine/B.ts' ? G_TS : null);
  const r = await enumerateMutants([{ file: 'engine/a.ts', ranges: [[6, 6]] }, { file: 'engine/B.ts', ranges: [[6, 6]] }], read);
  assert.ok('candidates' in r, JSON.stringify(r));
  assert.deepEqual(r.candidates.map((c: Candidate) => c.file), ['engine/B.ts', 'engine/a.ts']);
});

test('enumerateMutants: a file that cannot be read is a problem that holds its path', async () => {
  const r = await enumerateMutants([{ file: 'engine/missing.ts', ranges: [[1, 1]] }], () => null);
  assert.ok('problem' in r, JSON.stringify(r));
  assert.ok(r.problem.includes('engine/missing.ts'), r.problem);
});

test('enumerateMutants: a file that does not parse is a problem that holds its path', async () => {
  const r = await enumerateMutants([{ file: 'engine/bad.ts', ranges: [[1, 1]] }], () => 'export const = ;\n');
  assert.ok('problem' in r, JSON.stringify(r));
  assert.ok(r.problem.includes('engine/bad.ts'), r.problem);
});

test('enumerateMutants: no files give no candidates', async () => {
  assert.deepEqual(await enumerateMutants([], () => null), { candidates: [] });
});

/* ---- sampleRank ---- */

test('sampleRank: SHA-256 of the JSON of its arguments, with the line text trimmed, as lowercase hex', () => {
  const r = sampleRank('engine/g.ts', "  return age >= 18 ? 'hello' : 'hi';  ", 'ConditionalExpression', 'true', 0);
  assert.equal(r, 'ee45f33906bd46c37dca18d67c944f89e28f59066308da423899b565ebeb3d41');
  assert.equal(r, rank('engine/g.ts', "return age >= 18 ? 'hello' : 'hi';", 'ConditionalExpression', 'true', 0));
});

test('sampleRank: each argument changes the rank', () => {
  const base = sampleRank('f.ts', 'a', 'M', 'R', 0);
  for (const other of [sampleRank('g.ts', 'a', 'M', 'R', 0), sampleRank('f.ts', 'b', 'M', 'R', 0), sampleRank('f.ts', 'a', 'N', 'R', 0), sampleRank('f.ts', 'a', 'M', 'S', 0), sampleRank('f.ts', 'a', 'M', 'R', 1)]) assert.notEqual(other, base);
});

/* ---- sampleMutants ---- */

test('sampleMutants: the eight candidates give one pick on lines 3, 4 and 6, the lowest rank on line 4', () => {
  const picks = sampleMutants(G_ALL, readG);
  assert.deepEqual(picks.map((c: Candidate) => c.line), [3, 4, 6]);
  assert.deepEqual(picks, expectedSample(G_ALL, readG, 50));
  assert.equal(picks[0].mutatorName, 'BlockStatement');
  assert.equal(picks[2].column, 28);
});

test('sampleMutants: limit 2 keeps the two of the three whose ranks are lowest', () => {
  const picks = sampleMutants(G_ALL, readG, 2);
  assert.equal(picks.length, 2);
  assert.deepEqual(picks, expectedSample(G_ALL, readG, 2));
  const all = sampleMutants(G_ALL, readG);
  assert.ok(picks.every((p: Candidate) => all.includes(p) || all.some((a: Candidate) => show(a) === show(p))));
});

test('sampleMutants: a limit under 1 or NaN is 1, and a fractional limit is floored', () => {
  assert.deepEqual(sampleMutants(G_ALL, readG, 0), expectedSample(G_ALL, readG, 1));
  assert.deepEqual(sampleMutants(G_ALL, readG, 0.5), expectedSample(G_ALL, readG, 1));
  assert.deepEqual(sampleMutants(G_ALL, readG, Number.NaN), expectedSample(G_ALL, readG, 1));
  assert.deepEqual(sampleMutants(G_ALL, readG, -4), expectedSample(G_ALL, readG, 1));
  assert.deepEqual(sampleMutants(G_ALL, readG, 2.9), expectedSample(G_ALL, readG, 2));
});

test('sampleMutants: the result does not depend on the order of the candidates', () => {
  const forward = sampleMutants(G_ALL, readG);
  assert.deepEqual(sampleMutants([...G_ALL].reverse(), readG), forward);
  assert.deepEqual(sampleMutants([G_ALL[5], G_ALL[0], G_ALL[7], G_ALL[3], G_ALL[1], G_ALL[6], G_ALL[2], G_ALL[4]], readG), forward);
});

test('sampleMutants: a blank line at the top of the file gives the same picks one line lower', () => {
  const shifted = (f: string) => (f === 'engine/g.ts' ? `\n${G_TS}` : null);
  const moved = G_ALL.map((c) => ({ ...c, line: c.line + 1, endLine: c.endLine + 1 }));
  const before = sampleMutants(G_ALL, readG);
  const after = sampleMutants(moved, shifted);
  assert.equal(after.length, before.length);
  assert.deepEqual(after, before.map((c: Candidate) => ({ ...c, line: c.line + 1, endLine: c.endLine + 1 })));
});

test('sampleMutants: two lines with the same text each have a pick, and their occurrences are 0 and 1', () => {
  const text = 'if (a)\n  if (a)\n';
  const read = () => text;
  const two = (line: number): Candidate[] => [cand('f.ts', line, 1, line, 5, 'M', '""'), cand('f.ts', line, 1, line, 5, 'M', '{}')];
  const candidates = [...two(1), ...two(2)];
  const picks = sampleMutants(candidates, read);
  assert.deepEqual(picks.map((c: Candidate) => c.line), [1, 2]);
  /* the lowest rank on line 1 (occurrence 0) is '""', and on line 2 (occurrence 1) it is '{}' */
  assert.equal(rank('f.ts', 'if (a)', 'M', '""', 0) < rank('f.ts', 'if (a)', 'M', '{}', 0), true);
  assert.equal(rank('f.ts', 'if (a)', 'M', '{}', 1) < rank('f.ts', 'if (a)', 'M', '""', 1), true);
  assert.deepEqual(picks.map((c: Candidate) => c.replacement), ['""', '{}']);
});

test('sampleMutants: 60 lines with a candidate each, and no limit, give SAMPLE_LIMIT (50), the lowest ranks, in line order', () => {
  assert.equal(SAMPLE_LIMIT, 50);
  const lines = Array.from({ length: 60 }, (_, i) => `const v${i} = ${i};`);
  const text = `${lines.join('\n')}\n`;
  const candidates = lines.map((_, i) => cand('engine/many.ts', i + 1, 7, i + 1, 9, 'StringLiteral', '""'));
  const picks = sampleMutants(candidates, () => text);
  assert.equal(picks.length, 50);
  assert.deepEqual(picks, expectedSample(candidates, () => text, 50));
  assert.deepEqual(picks.map((c: Candidate) => c.line), [...picks.map((c: Candidate) => c.line)].sort((a, b) => a - b));
});

test('sampleMutants: a limit of 5 over 60 lines keeps the five lowest ranks', () => {
  const lines = Array.from({ length: 60 }, (_, i) => `const v${i} = ${i};`);
  const text = `${lines.join('\n')}\n`;
  const candidates = lines.map((_, i) => cand('engine/many.ts', i + 1, 7, i + 1, 9, 'StringLiteral', '""'));
  assert.deepEqual(sampleMutants(candidates, () => text, 5), expectedSample(candidates, () => text, 5));
});

test('sampleMutants: no candidates give no picks', () => {
  assert.deepEqual(sampleMutants([], readG), []);
});
