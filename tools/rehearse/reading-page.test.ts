// The trial's reading page, for after the picks (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): the score and the counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readingPage, scrubModels, type ReadingData } from './reading-page.ts';
import { countBySetup, type RunResult } from './trial-counts.ts';
import { SETUPS } from './trial.ts';
import { instance } from '../../instances/divided-world/index.ts';

const run = (setup: string, situation: string, repeat: number): RunResult => ({
  setup, situation, repeat, boss: 'ontopic', status: 'ok', error: null, shown: { moves: [], closing: `closing of ${setup} ${situation}` }, moves: ['renameBoard'], dropped: ['<heldBack>'], failedParts: [], said: [],
  cost: 1_000_000, ms: repeat ? 100_000 : 200_000,
});
const runs = SETUPS.flatMap((s) => ['one', 'two', 'three'].flatMap((sit) => [0, 1].map((r) => run(s.key, sit, r))));
const data = (over: Partial<ReadingData> = {}): ReadingData => ({
  scores: [{ setup: 'sonnet', wins: 5, ties: 1, losses: 2, replaces: true }], chosen: 'sonnet', unpicked: 3, pretend: false, deadlineMs: 130_000,
  counts: countBySetup(runs, { setups: SETUPS, deadlineMs: 130_000, leakWords: ['Portal'] }), ...over,
});

test('the page holds the score and the counts, escaped, each count by the meeting, and says how time was measured', () => {
  const page = readingPage(data(), instance);
  for (const words of ['The rule chooses sonnet.', 'sonnet</th><td>5</td><td>1</td><td>2</td><td>replaces', '&lt;heldBack&gt;: 1.00', 'renameBoard: 1.00', 'four meetings', '3 pairs were left unpicked', '<th></th><th>opus-old</th><th>opus</th><th>sonnet</th>']) assert.ok(page.includes(words), words);
  const cells = (title: string, value: string): void => assert.ok(page.includes(`<th>${title}</th><td>${value}</td><td>${value}</td><td>${value}</td>`), title);
  cells('Meetings counted', '6');
  cells('Closed ok', '100%');
  cells('Cost a meeting', '$1.000');
  cells('Time a meeting', '150.0 s');
  cells('Meetings over 130 s', '50%');
  assert.ok(!page.includes('<heldBack>'));
  assert.ok(!page.includes('<script'));
  assert.ok(!/pretend|talk/i.test(page));
  assert.ok(readingPage(data({ pretend: true }), instance).includes('pretend'));
  assert.ok(readingPage(data({ chosen: null }), instance).includes('yardstick stays'));
  assert.ok(readingPage(data({ unpicked: 1 }), instance).includes('1 pair was left unpicked'));
});

test('no model\'s id reaches the page: each is named by its tier', () => {
  const id = instance.settings.modelTiers.light;
  const failed = countBySetup([{ ...run('opus', 'one', 0), failedParts: [`staff: ${id} is down`, 'self: claude-zeta-9 is too'] }], { setups: SETUPS, deadlineMs: 130_000, leakWords: [] });
  const page = readingPage(data({ counts: failed }), instance);
  assert.ok(page.includes('staff: the light tier is down') && page.includes('self: a model is too'));
  for (const model of [...Object.values(instance.settings.modelTiers), 'claude-zeta-9']) assert.ok(!page.includes(model), 'a model id');
  assert.equal(scrubModels(`${id}`, instance), 'the light tier');
});

test('a setup nobody was asked about is not judged, which is not the same as failing to replace the yardstick', () => {
  const scores = [{ setup: 'opus-old', wins: 0, ties: 0, losses: 0, replaces: false }, { setup: 'sonnet', wins: 1, ties: 0, losses: 7, replaces: false }];
  const page = readingPage(data({ scores }), instance);
  assert.match(page, /opus-old<\/th><td>0<\/td><td>0<\/td><td>0<\/td><td>not judged/);
  assert.match(page, /sonnet<\/th><td>1<\/td><td>0<\/td><td>7<\/td><td>does not replace/);
});
