/** take.mjs's parts that need no browser: endTake's floor and label, and the score's retiming across a stretch that was not filmed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planScore } from './score-plan.mjs';
import { endTake, retime } from './take.mjs';

/** A deck that records what a helper asked of it; `labeled` is whether the page holds a label that is in. */
function fakeDeck(labeled) {
  const asked = [];
  return { asked, run: async (s) => { asked.push(['run', s]); }, cam: { evaluate: async (js) => { asked.push(['evaluate', js]); return js.includes('unlabel') ? undefined : labeled; } } };
}

test('endTake refuses less than 0.9 s (the label\'s out of 0.39 s, then 0.5 s with it gone), and films nothing', async () => {
  for (const seconds of [0.5, 0.85, 0, undefined, Number.NaN]) {
    const deck = fakeDeck(true);
    await assert.rejects(endTake(deck, seconds), /at least 0\.9 s/);
    assert.deepEqual(deck.asked, []);
  }
});

test('endTake takes a label that is in out before it films', async () => {
  const deck = fakeDeck(true);
  await endTake(deck, 0.9);
  assert.deepEqual(deck.asked.map((a) => a[0]), ['evaluate', 'evaluate', 'run']);
  assert.match(deck.asked[1][1], /__kbDeck\.unlabel\(\)/);
  assert.deepEqual(deck.asked[2], ['run', 0.9]);
});

test('endTake with no label in only films', async () => {
  const deck = fakeDeck(false);
  await endTake(deck, 2);
  assert.deepEqual(deck.asked.map((a) => a[0]), ['evaluate', 'run']);
});

test('retime keeps every sound where the film shows it, when 2 s of page time were not filmed', () => {
  /* The film starts at page time 10; the hold runs from 13 to 15. */
  const gain = (t, args) => ({ t, op: 'param', node: 1, args });
  const score = {
    zero: 10, faults: [], buffers: {}, bytes: {}, media: {},
    events: [
      { t: 1, op: 'create', node: 1, args: ['gain'] },
      gain(11, ['gain', 'setValueAtTime', 0.5, 11.5]),
      gain(13, ['gain', 'setValueAtTime', 0.1, 13]),        // on the cut
      gain(14, ['gain', 'linearRampToValueAtTime', 1, 14.25]), // made inside the hold
      gain(16, ['gain', 'setValueAtTime', 0, 16]),
    ],
  };
  retime(score, 13, 15);
  const steps = planScore(score, { length: 10 }).filter((s) => s.op === 'param');
  const at = steps.map((s) => [Number(s.at.toFixed(6)), Number(s.args.at(-1).toFixed(6))]);
  assert.deepEqual(at, [[1, 1.5], [3, 3], [3, 3.25], [4, 4]]);
});

test('retime does nothing to a score whose film has not started', () => {
  const score = { zero: 0, events: [{ t: 3, op: 'create', node: 1, args: ['gain'] }] };
  retime(score, 2, 4);
  assert.deepEqual(score, { zero: 0, events: [{ t: 3, op: 'create', node: 1, args: ['gain'] }] });
});
