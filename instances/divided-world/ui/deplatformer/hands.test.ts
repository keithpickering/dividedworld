/** Deplatformer's keys and thumbs, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { hands, type KeyLike } from './hands.ts';

const near = (got: number, want: number) => assert.ok(Math.abs(got - want) < 1e-9, `${got} is not ${want}`);
const key = (code: string, held: Partial<KeyLike> = {}): KeyLike => ({ code, ctrlKey: false, altKey: false, metaKey: false, ...held });

describe('keys', () => {
  test('leans by the arrows and by WASD, right and away from the reader', () => {
    for (const [code, x, y] of [['ArrowLeft', -1, 0], ['KeyA', -1, 0], ['ArrowRight', 1, 0], ['KeyD', 1, 0], ['ArrowUp', 0, 1], ['KeyW', 0, 1], ['ArrowDown', 0, -1], ['KeyS', 0, -1]] as const) {
      const h = hands();
      assert.equal(h.down(key(code)), true);
      assert.deepEqual(h.lean, { x, y });
      assert.equal(h.up(key(code)), true);
      assert.deepEqual(h.lean, { x: 0, y: 0 });
    }
  });

  test('jumps by Space', () => {
    const h = hands();
    assert.equal(h.down(key('Space')), true);
    assert.equal(h.jump, true);
    h.up(key('Space'));
    assert.equal(h.jump, false);
  });

  test('is no faster on the diagonal', () => {
    const h = hands();
    h.down(key('ArrowUp'));
    h.down(key('ArrowRight'));
    near(Math.hypot(h.lean.x, h.lean.y), 1);
    near(h.lean.x, h.lean.y);
  });

  test('has no use for any other key', () => {
    const h = hands();
    assert.equal(h.down(key('KeyQ')), false);
    assert.equal(h.down(key('Escape')), false);
    assert.equal(h.up(key('Tab')), false);
  });

  test('leaves a key with Control, Alt or Meta alone', () => {
    const h = hands();
    for (const with_ of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      assert.equal(h.down(key('KeyD', with_)), false);
      assert.equal(h.down(key('Space', with_)), false);
    }
    assert.deepEqual(h.lean, { x: 0, y: 0 });
    assert.equal(h.jump, false);
  });

  test('lets go of a held key whatever modifier has gone down since', () => {
    const h = hands();
    h.down(key('KeyD'));
    h.down(key('Space'));
    assert.equal(h.up(key('KeyD', { ctrlKey: true })), true);
    h.up(key('Space', { metaKey: true }));
    assert.deepEqual(h.lean, { x: 0, y: 0 });
    assert.equal(h.jump, false);
    // One it never held, with a modifier, is the browser's.
    assert.equal(h.up(key('KeyD', { ctrlKey: true })), false);
  });
});

describe('thumbs', () => {
  test('stands the stick where the thumb lands, and leans by how far it goes', () => {
    const h = hands();
    assert.equal(h.stick, null);
    assert.equal(h.stickDown(1, 100, 200), true);
    assert.deepEqual(h.stick, { x: 100, y: 200, dx: 0, dy: 0 });
    h.stickMove(1, 106, 200);
    assert.deepEqual(h.lean, { x: 0, y: 0 });
    h.stickMove(1, 120, 200);
    assert.deepEqual(h.lean, { x: 0.5, y: 0 });
    h.stickMove(1, 100, 160);
    assert.deepEqual(h.lean, { x: 0, y: 1 });
    h.stickMove(1, 100, 300);
    assert.deepEqual(h.lean, { x: 0, y: -1 });
    assert.deepEqual(h.stick, { x: 100, y: 200, dx: 0, dy: 46 });
  });

  test('ignores a second pointer on a held stick', () => {
    const h = hands();
    h.stickDown(1, 100, 200);
    assert.equal(h.stickDown(2, 0, 0), false);
    h.stickMove(2, 500, 500);
    assert.deepEqual(h.stick, { x: 100, y: 200, dx: 0, dy: 0 });
    h.lift(2);
    assert.notEqual(h.stick, null);
    h.lift(1);
    assert.equal(h.stick, null);
    assert.deepEqual(h.lean, { x: 0, y: 0 });
    assert.equal(h.stickDown(2, 5, 5), true);
  });

  test('runs and jumps with two thumbs at once', () => {
    const h = hands();
    h.stickDown(1, 0, 0);
    h.stickMove(1, 40, 0);
    h.jumpDown(2);
    assert.deepEqual(h.lean, { x: 1, y: 0 });
    assert.equal(h.jump, true);
    h.lift(2);
    assert.equal(h.jump, false);
    assert.deepEqual(h.lean, { x: 1, y: 0 });
  });

  test('holds a jump until the key and the thumb are both up', () => {
    const h = hands();
    h.down(key('Space'));
    h.jumpDown(3);
    h.up(key('Space'));
    assert.equal(h.jump, true);
    h.down(key('Space'));
    h.lift(3);
    assert.equal(h.jump, true);
    h.up(key('Space'));
    assert.equal(h.jump, false);
  });

  test('is no faster with a key and the stick together', () => {
    const h = hands();
    h.down(key('ArrowUp'));
    h.stickDown(1, 0, 0);
    h.stickMove(1, 40, 0);
    near(Math.hypot(h.lean.x, h.lean.y), 1);
  });

  test('lets everything go on a drop', () => {
    const h = hands();
    h.down(key('KeyW'));
    h.down(key('Space'));
    h.stickDown(1, 0, 0);
    h.stickMove(1, 40, 0);
    h.jumpDown(2);
    h.drop();
    assert.deepEqual(h.lean, { x: 0, y: 0 });
    assert.equal(h.jump, false);
    assert.equal(h.stick, null);
  });
});

describe('what is wanted', () => {
  test('turns with the camera about the column', () => {
    const h = hands();
    h.down(key('ArrowUp'));
    // At angle 0 the camera is out along x, so away from the reader is toward the column.
    near(h.want(0).x, -1);
    near(h.want(0).z, 0);
    near(h.want(Math.PI / 2).z, -1);
    h.up(key('ArrowUp'));
    h.down(key('ArrowRight'));
    h.down(key('Space'));
    near(h.want(0).x, 0);
    near(h.want(0).z, -1);
    assert.equal(h.want(0).jump, true);
  });
});
