/**
 * Acceptance (docs/plans/2026-12-17-covered-landings-plan.md, Task 1): the look a play lands with behind a shut cover. Run under node's own runner:
 * `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { landingLook } from './landing-beats.ts';

describe('landingLook behind a shut cover', () => {
  test('a face-up play of a card that draws taps with its face and its alignment, not a cover', () => {
    assert.deepEqual({ ...landingLook({}, { alignment: 'salty', draws: true, behind: true }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
  });
  test('[holds] a face-up play of a card that does not draw taps the same way', () => {
    assert.deepEqual({ ...landingLook({}, { alignment: 'sweet', draws: false, behind: true }) }, { kind: 'tap', face: 'card', flavor: 'sweet' });
  });
  test('keeps the flavor of each alignment', () => {
    for (const alignment of ['sweet', 'salty', 'pepperoni'] as const) {
      assert.deepEqual({ ...landingLook({}, { alignment, draws: true, behind: true }) }, { kind: 'tap', face: 'card', flavor: alignment });
    }
  });
  test('[holds] a caught or an untaken play behind a cover still taps with its face', () => {
    assert.deepEqual({ ...landingLook({ caught: 'trap' }, { alignment: 'salty', draws: true, behind: true }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
    assert.deepEqual({ ...landingLook({ untaken: true }, { alignment: 'pepperoni', draws: true, behind: true }) }, { kind: 'tap', face: 'card', flavor: 'pepperoni' });
  });
  test('[holds] a face-down play behind a cover still gives the back and nothing away', () => {
    assert.deepEqual({ ...landingLook({ faceDown: true }, { alignment: 'salty', draws: true, behind: true }) }, { kind: 'tap', face: 'back', flavor: null });
    assert.deepEqual({ ...landingLook({ faceDown: true }, { alignment: 'sweet', draws: false, behind: true }) }, { kind: 'tap', face: 'back', flavor: null });
  });
});

describe('landingLook with no cover shut', () => {
  test('[holds] a card that draws covers when behind is absent', () => {
    assert.deepEqual({ ...landingLook({}, { alignment: 'salty', draws: true }) }, { kind: 'cover', face: 'card', flavor: 'salty' });
  });
  test('[holds] a card that draws covers when behind is false', () => {
    assert.deepEqual({ ...landingLook({}, { alignment: 'sweet', draws: true, behind: false }) }, { kind: 'cover', face: 'card', flavor: 'sweet' });
  });
  test('[holds] a card that does not draw taps when behind is absent or false', () => {
    assert.deepEqual({ ...landingLook({}, { alignment: 'salty', draws: false }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
    assert.deepEqual({ ...landingLook({}, { alignment: 'salty', draws: false, behind: false }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
  });
  test('[holds] a face-down play, a caught play and a card this machine lacks look as before', () => {
    assert.deepEqual({ ...landingLook({ faceDown: true }, { alignment: 'salty', draws: true, behind: false }) }, { kind: 'tap', face: 'back', flavor: null });
    assert.deepEqual({ ...landingLook({ caught: 'trap' }, { alignment: 'salty', draws: true, behind: false }) }, { kind: 'tap', face: 'card', flavor: 'salty' });
    assert.deepEqual({ ...landingLook({}, undefined) }, { kind: 'tap', face: 'back', flavor: null });
  });
});
