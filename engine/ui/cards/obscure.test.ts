/** The covers store (`createCovers`) and `pressCovered`: pure, so no DOM; the engine's press gate marks events here (press-gate.ts). */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCovers, markPressCovered, PAST_SLOT, pressCovered, UNLOADED_SLOT } from './obscure.ts';
import type { Obscured } from './types.ts';

const cover = (version = 0): Obscured => ({ at: () => true, version });

describe('createCovers', () => {
  test('a set then a set of null leaves no cover', () => {
    const covers = createCovers();
    covers.set('a', cover());
    assert.equal(covers.all().length, 1);
    covers.set('a', null);
    assert.deepEqual(covers.all(), []);
  });

  test('a card that only ever clears takes no place: order is by the first cover said', () => {
    const covers = createCovers();
    const a = cover(1);
    const b = cover(2);
    covers.set('a', null);
    covers.set('b', b);
    covers.set('a', a);
    assert.deepEqual(covers.all(), [b, a]);
  });

  test('a subscriber hears each change once, and nothing for a change that changes nothing', () => {
    const covers = createCovers();
    let heard = 0;
    const off = covers.subscribe(() => { heard += 1; });
    const one = cover();
    covers.set('a', one);
    assert.equal(heard, 1);
    covers.set('a', one);
    covers.set('b', null);
    assert.equal(heard, 1);
    covers.set('a', null);
    assert.equal(heard, 2);
    off();
    covers.set('a', cover());
    assert.equal(heard, 2);
  });

  test('all() keeps the card order, even for a card that clears and covers again', () => {
    const covers = createCovers();
    const [a, b, c] = [cover(1), cover(2), cover(3)];
    covers.set('a', a); covers.set('b', b); covers.set('c', c);
    assert.deepEqual(covers.all(), [a, b, c]);
    covers.set('a', null);
    const again = cover(4);
    covers.set('a', again);
    assert.deepEqual(covers.all(), [again, b, c]);
  });

  test('keyed() names the card of each cover: its own, a picture\'s, and the engine\'s over one that could not be drawn', () => {
    const covers = createCovers();
    for (const slot of ['', PAST_SLOT, UNLOADED_SLOT, `${UNLOADED_SLOT}${PAST_SLOT}`]) covers.set(`${slot}a`, cover());
    assert.deepEqual(covers.keyed().map(([card]) => card), ['a', 'a', 'a', 'a']);
    assert.equal(covers.all().length, 4);
  });
});

describe('pressCovered', () => {
  test('is false for an event it never saw, true for one the gate marked', () => {
    const event = new Event('click');
    assert.equal(pressCovered(event), false);
    markPressCovered(event);
    assert.equal(pressCovered(event), true);
    assert.equal(pressCovered(new Event('click')), false);
  });
});
