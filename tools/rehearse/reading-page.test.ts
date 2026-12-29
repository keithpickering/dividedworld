// The trial's reading page, for after the picks (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): the score, the counts, what each talk settled on and six whole talks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTalks, readingPage, scrubModels, type ReadingData } from './reading-page.ts';
import { countBySetup, type RunResult } from './trial-counts.ts';
import { SETUPS } from './trial.ts';
import { instance } from '../../instances/divided-world/index.ts';

const TALKING = ['haiku-talk-old', 'haiku-talk', 'haiku-talk-sonnet'];
const run = (setup: string, situation: string, repeat: number): RunResult => ({
  setup, situation, repeat, boss: 'ontopic', status: 'ok', error: null, shown: { moves: [], closing: `closing of ${setup} ${situation}` }, moves: ['renameBoard'], dropped: ['heldBack'], failedParts: [], said: [],
  talk: TALKING.includes(setup) ? { ended: 'settled', failed: [], turns: [{ staff: 'ontopic', body: `<post> of ${setup} ${situation} ${repeat}` }] } : null,
  settled: TALKING.includes(setup) ? [{ what: `rename <it> (${setup})`, done: false }] : null, cost: 1_000_000, talkMs: 1_000, restMs: 200_000,
});
const runs = SETUPS.flatMap((s) => ['one', 'two', 'three'].flatMap((sit) => [0, 1].map((r) => run(s.key, sit, r))));
const data = (over: Partial<ReadingData> = {}): ReadingData => ({
  scores: [{ setup: 'sonnet', wins: 5, ties: 1, losses: 2, replaces: true }], chosen: 'sonnet', unpicked: 3, seed: 7, pretend: false, deadlineMs: 130_000, talkStop: 12, repeats: 2,
  counts: countBySetup(runs, { setups: SETUPS, deadlineMs: 130_000, talkStop: 12, leakWords: ['Portal'], repeats: 2 }),
  runs, names: { ontopic: 'OnTopic' }, about: { one: 'A <quiet> day.', two: 'Two.', three: 'Three.' }, ...over,
});

test('six talks: two of each talking setup, in different situations, the same for the same seed', () => {
  const six = pickTalks(runs, 7);
  assert.equal(six.length, 6);
  for (const key of TALKING) {
    const mine = six.filter((r) => r.setup === key);
    assert.equal(mine.length, 2, key);
    assert.notEqual(mine[0]!.situation, mine[1]!.situation);
  }
  assert.deepEqual(pickTalks(runs, 7), six);
});

test('the page holds the score, the counts, the settled lists and whole talks, escaped, and says what may have hinted', () => {
  const page = readingPage(data(), instance);
  for (const words of ['sonnet', 'renameBoard', 'heldBack', 'rename &lt;it&gt; (haiku-talk)', 'OnTopic', '&lt;post&gt; of haiku-talk', 'as we discussed', 'Meetings counted', '100%', 'renameBoard: 1.00', 'first 2 meetings', 'four meetings', 'standing order', '3 pair']) assert.ok(page.includes(words), words);
  for (const t of pickTalks(runs, 7)) assert.ok(page.includes(data().about[t.situation]!.replace('<quiet>', '&lt;quiet&gt;')), t.situation);
  assert.ok(!page.includes('two pairs'));
  assert.ok(!page.includes('<post>'));
  assert.ok(!page.includes('<script'));
  assert.ok(!/pretend/i.test(page));
  assert.ok(readingPage(data({ pretend: true }), instance).includes('pretend'));
  assert.ok(readingPage(data({ chosen: null }), instance).includes('yardstick stays'));
});

test('no model\'s id reaches the page: each is named by its tier', () => {
  const id = instance.settings.modelTiers.light;
  const page = readingPage(data({ runs: [{ ...run('haiku-talk', 'one', 0), status: 'failed', error: `${id} is down`, shown: { moves: [], closing: `${id} said claude-zeta-9 hello` } }] }), instance);
  for (const model of Object.values(instance.settings.modelTiers)) assert.ok(!page.includes(model), 'a model id');
  assert.ok(!page.includes('claude-zeta-9'));
  assert.equal(scrubModels(`${id}`, instance), 'the light tier');
});

test('a setup nobody was asked about is not judged, which is not the same as failing to replace the yardstick', () => {
  const scores = [{ setup: 'opus-old', wins: 0, ties: 0, losses: 0, replaces: false }, { setup: 'haiku-talk', wins: 1, ties: 0, losses: 7, replaces: false }];
  const page = readingPage(data({ scores }), instance);
  assert.match(page, /opus-old<\/th><td>0<\/td><td>0<\/td><td>0<\/td><td>not judged/);
  assert.match(page, /haiku-talk<\/th><td>1<\/td><td>0<\/td><td>7<\/td><td>does not replace/);
});

test('in the second trial a talk where nobody spoke is shown as that, with no list said to be missing', () => {
  const silent: RunResult = { ...run('opus-talk', 'one', 0), talk: { ended: 'settled', failed: [{ staff: 'ontopic', error: 'down' }], turns: [] }, settled: null };
  const page = readingPage(data({ which: 'second', runs: [silent] }), instance);
  assert.ok(page.includes('Nobody spoke.'));
  assert.ok(!page.includes('The list could not be had.'));
  assert.ok(readingPage(data({ which: 'second', runs: [{ ...run('haiku-talk', 'one', 0), settled: null }] }), instance).includes('The list could not be had.'));
});

test('the second trial\'s talks are shown a situation\'s two together, with every word of them escaped', () => {
  const talk = (situation: string, repeat: number): RunResult => ({
    ...run('opus-talk', situation, repeat), shown: { moves: [`<move> ${situation}`], closing: '<closing>' }, settled: [{ what: '<agreed>', done: true }],
    talk: { ended: '<ended>', failed: [], turns: [{ staff: '<staff>', body: '<said>' }] },
  });
  const page = readingPage(data({ which: 'second', runs: [talk('one', 0), talk('two', 0), talk('two', 1), talk('one', 1)] }), instance);
  assert.deepEqual([...page.matchAll(/<h3>opus-talk, (\w+), meeting (\d)/g)].map((m) => `${m[1]} ${m[2]}`), ['one 1', 'one 2', 'two 1', 'two 2']);
  for (const word of ['move', 'closing', 'agreed', 'ended', 'staff', 'said']) {
    assert.ok(page.includes(`&lt;${word}&gt;`), word);
    assert.ok(!page.includes(`<${word}>`), word);
  }
});
