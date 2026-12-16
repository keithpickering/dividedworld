/**
 * Acceptance (the title ram plan, Task 1): a title entrant's beat plays the `ram` move; its timing, every other
 * entrant's beat and every fill are as before. Run under node's own runner:
 * `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { entrance, type EntranceMove, type Entrant } from './entrance.ts';

const RAM = 'ram' as EntranceMove;
const headTitle: Entrant = { role: 'title', within: -1, head: true };
const bodyTitle: Entrant = { role: 'title', within: -1 };

describe('a title entrant', () => {
  test('rams at 160 for 600 in a full head entrance', () => {
    const e = entrance([headTitle]);
    assert.deepEqual(e.beats, [{ entrant: 0, at: 160, ms: 600, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 760);
  });
  test('halves at pace 0.5', () => {
    const e = entrance([headTitle], { pace: 0.5 });
    assert.deepEqual(e.beats, [{ entrant: 0, at: 80, ms: 300, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 380);
  });
  test('doubles at pace 2', () => {
    const e = entrance([headTitle], { pace: 2 });
    assert.deepEqual(e.beats, [{ entrant: 0, at: 320, ms: 1200, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 1520);
  });
  test('rams after a slab in a head entrance', () => {
    const e = entrance([{ role: 'slab', within: -1, head: true }, headTitle]);
    assert.deepEqual(e.beats.filter((b) => b.entrant === 1), [{ entrant: 1, at: 160, ms: 600, move: RAM }]);
    assert.deepEqual(e.fills, []);
  });
  test('[holds] leaves the slab wiping at 60 for 480', () => {
    const e = entrance([{ role: 'slab', within: -1, head: true }, headTitle]);
    assert.deepEqual(e.beats.filter((b) => b.entrant === 0), [{ entrant: 0, at: 60, ms: 480, move: 'wipe' }]);
  });
  test('rams at 60 in the body', () => {
    const e = entrance([bodyTitle]);
    assert.deepEqual(e.beats, [{ entrant: 0, at: 60, ms: 600, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 660);
  });
  test('rams at 0 for 300 in a brief head entrance', () => {
    const e = entrance([headTitle], { kind: 'brief' });
    assert.deepEqual(e.beats, [{ entrant: 0, at: 0, ms: 300, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 300);
  });
  test('rams for 600 in a brief head entrance at pace 2', () => {
    const e = entrance([headTitle], { kind: 'brief', pace: 2 });
    assert.deepEqual(e.beats, [{ entrant: 0, at: 0, ms: 600, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 600);
  });
  test('rams at 0 for 300 in a brief body entrance', () => {
    const e = entrance([bodyTitle], { kind: 'brief' });
    assert.deepEqual(e.beats, [{ entrant: 0, at: 0, ms: 300, move: RAM }]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 300);
  });
});

describe('a heading entrant', () => {
  test('[holds] still rises', () => {
    const e = entrance([{ role: 'heading', within: -1, head: true }]);
    assert.deepEqual(e.beats, [{ entrant: 0, at: 360, ms: 420, move: 'rise' }]);
  });
});
