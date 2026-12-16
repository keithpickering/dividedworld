/**
 * Acceptance (the title ram plan, Task 1): the `ram` move, a page title driven in from the left, and the move list
 * that holds it. Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MOVE_NAMES, move, type MoveName } from './moves.ts';

const feel = { ease: 'cubic-bezier(0.2, 0, 0, 1)' };
const RAM = 'ram' as MoveName;

describe('MOVE_NAMES', () => {
  test('[holds] lists the fifteen names on main in their order first', () => {
    assert.deepEqual([...MOVE_NAMES].slice(0, 15), [
      'open', 'wipe', 'rise', 'slam', 'punch', 'glint', 'drain', 'part', 'cross', 'sweep', 'fade', 'flare', 'drift', 'unroll', 'pop',
    ]);
  });
  test('lists sixteen names, ending in ram', () => {
    assert.equal(MOVE_NAMES.length, 16);
    assert.equal([...MOVE_NAMES].at(15), 'ram');
  });
});

describe('move ram', () => {
  test('has exactly the three keyframes, in order', () => {
    assert.deepEqual(move(RAM, 600, feel).keyframes, [
      { translate: 'calc(-100% - var(--kb-move-reach, 0px)) 0', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
      { translate: '12px 0', offset: 0.72 },
      { translate: '0 0' },
    ]);
  });
  test('[holds] has the duration, the feel easing and a backwards fill', () => {
    assert.deepEqual(move(RAM, 600, feel).options, { duration: 600, easing: feel.ease, fill: 'backwards' });
    assert.deepEqual(move(RAM, 300, { ease: 'linear' }).options, { duration: 300, easing: 'linear', fill: 'backwards' });
  });
  test('names no transform, opacity, clipPath or filter in any frame', () => {
    const frames = move(RAM, 600, feel).keyframes;
    assert.ok(Array.isArray(frames) && frames.length > 0);
    for (const frame of frames) {
      for (const key of ['transform', 'opacity', 'clipPath', 'filter']) assert.ok(!(key in frame), `a frame names ${key}`);
    }
  });
});

describe('move rise', () => {
  test('[holds] is as on main', () => {
    assert.deepEqual([...move('rise', 420, feel).keyframes], [{ translate: '0 110%' }, { translate: '0 0' }]);
  });
});
