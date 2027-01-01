/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 9): what else the post wears. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { CardPlay } from '../../../../engine/ui/cards/types.ts';
import { wornBy, type Worn } from './worn.ts';

const LANDED = Date.parse('2026-12-20T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
let plays = 0;
const play = (card: string, config: Record<string, unknown> = {}, over: Partial<CardPlay> = {}): CardPlay =>
  ({ id: `play-${++plays}`, card, layer: 1, caster: 'c1', message: '', config, playedAt: new Date(LANDED).toISOString(), post: 'post-1', ...over });
const worn = (wearing: CardPlay[], released: string[] = [], now = LANDED): Worn => wornBy(wearing, new Set(released), now);
const NOTHING: Worn = { fog: null, fab: 0, glam: 0, chairs: 0, tape: false, goop: false, glitter: false, heads: false, ads: false, laughs: [], points: [] };
const cues = (...phrases: string[]) => ({ cues: phrases.map((phrase) => ({ phrase, sound: 'laugh' })) });

describe('wornBy', () => {
  test('is nothing for a post that wears nothing', () => {
    assert.deepEqual(worn([]), NOTHING);
  });
  test('knows each card by its key', () => {
    for (const [card, said] of [['autocorrect', 'tape'], ['whoops', 'goop'], ['glitter-bomb', 'glitter'], ['heads-will-roll', 'heads'], ['adflock', 'ads']] as const) {
      assert.deepEqual(worn([play(card)]), { ...NOTHING, [said]: true }, card);
    }
  });
  test('counts the plays of Feelin\' Fab, Feelin\' Glam and Steel Chair, to 3 at most', () => {
    for (const [card, said] of [['feelin-fab', 'fab'], ['feelin-glam', 'glam'], ['steel-chair', 'chairs']] as const) {
      for (const [count, shown] of [[1, 1], [2, 2], [3, 3], [5, 3]] as const) {
        assert.deepEqual(worn(Array.from({ length: count }, () => play(card))), { ...NOTHING, [said]: shown }, `${count} of ${card}`);
      }
    }
  });
  test('is nothing for any other card', () => {
    assert.deepEqual(worn([play('its-curtains'), play('stick-around', { color: '#fff', phrase: 'a phrase' })]), NOTHING);
  });
  test('thins Hot Box\'s fog evenly from 1 as it lands to 0.45 three days on, and no further', () => {
    const box = play('hot-box', { color: '#ff69b4' });
    for (const [days, thick] of [[0, 1], [1, 1 - 0.55 / 3], [1.5, 0.725], [3, 0.45], [9, 0.45]] as const) {
      const { fog } = worn([box], [], LANDED + days * DAY);
      assert.equal(fog?.color, '#ff69b4');
      assert.ok(Math.abs(fog.thick - thick) < 1e-9, `${days} days on: ${fog.thick}`);
    }
  });
  test('takes the fog from the latest Hot Box by when it was played', () => {
    const later = play('hot-box', { color: 'orange' }, { playedAt: new Date(LANDED + DAY).toISOString() });
    const earlier = play('hot-box', { color: '#32cd32' });
    for (const order of [[later, earlier], [earlier, later]]) {
      assert.deepEqual(worn(order, [], LANDED + DAY).fog, { color: 'orange', thick: 1 });
    }
  });
  test('gives Laugh Track\'s phrases in the order its caster gave them', () => {
    assert.deepEqual(worn([play('laugh-track', { ...cues('zebra crossing', 'apple pie', 'mango tree'), seed: 7 })]).laughs, ['zebra crossing', 'apple pie', 'mango tree']);
  });
  test('gives the phrases of two Laugh Tracks in the order the plays were made', () => {
    const later = play('laugh-track', cues('last words'), { playedAt: new Date(LANDED + DAY).toISOString() });
    const earlier = play('laugh-track', cues('opening line', 'middle part'));
    assert.deepEqual(worn([later, earlier], [], LANDED + DAY).laughs, ['opening line', 'middle part', 'last words']);
  });
  test('gives THIS\'s phrases and words in the order they were played', () => {
    const later = play('this', { phrase: 'the second', words: 'so true' }, { playedAt: new Date(LANDED + DAY).toISOString() });
    const earlier = play('this', { phrase: 'the first' });
    assert.deepEqual(worn([later, earlier], [], LANDED + DAY).points, [{ phrase: 'the first', words: '' }, { phrase: 'the second', words: 'so true' }]);
  });
  test('counts a released play for nothing', () => {
    const wearing = [play('whoops'), play('steel-chair'), play('steel-chair'), play('hot-box', { color: 'orange' }), play('this', { phrase: 'gone' })];
    const [goop, chair, , box, pointed] = wearing;
    assert.deepEqual(worn(wearing, [goop!.id, chair!.id, box!.id, pointed!.id]), { ...NOTHING, chairs: 1 });
  });
  test('counts a play with a reach as any other', () => {
    assert.deepEqual(worn([play('glitter-bomb', {}, { reach: 'character', on: 'c9' }), play('whoops')]), { ...NOTHING, glitter: true, goop: true });
  });
  test('leaves no play it is handed out for being reversed, caught or face down', () => {
    const wearing = [play('whoops', {}, { reversed: true }), play('glitter-bomb', {}, { caught: 'set-1' }), play('steel-chair', {}, { faceDown: true })];
    assert.deepEqual(worn(wearing), { ...NOTHING, goop: true, glitter: true, chairs: 1 });
  });
  test('gives the fog of an earlier Hot Box where the latest has no color', () => {
    const later = play('hot-box', {}, { playedAt: new Date(LANDED + DAY).toISOString() });
    const earlier = play('hot-box', { color: 'orange' });
    const { fog } = worn([later, earlier], [], LANDED + 3 * DAY);
    assert.equal(fog?.color, 'orange');
    assert.ok(Math.abs(fog.thick - 0.45) < 1e-9, `thick ${fog.thick}`);
    assert.ok(Math.abs(worn([later, earlier], [], LANDED + 1.5 * DAY).fog!.thick - 0.725) < 1e-9);
  });
  test('leaves out a cue with no phrase', () => {
    assert.deepEqual(worn([play('laugh-track', { cues: [{ sound: 'boo' }, { phrase: 'kept', sound: 'laugh' }] })]).laughs, ['kept']);
  });
  test('leaves out a play whose configuration is not what its card writes, and never throws', () => {
    assert.deepEqual(worn([play('hot-box', {})]), NOTHING);
    assert.deepEqual(worn([play('laugh-track', { cues: 'boo' })]), NOTHING);
    assert.deepEqual(worn([play('laugh-track', {})]), NOTHING);
    assert.deepEqual(worn([play('this', {}), play('this', { words: 'no phrase' }), play('this', { phrase: 'kept' })]).points, [{ phrase: 'kept', words: '' }]);
    assert.doesNotThrow(() => worn([play('laugh-track', { cues: [null, 3, {}] })]));
  });
});
